/**
 * tool.release_planner.forecast when the caller leaves the team's numbers
 * out: it reads them as the page does, in the browser and on the server, says
 * what it read, and says why when there is nothing to forecast from. The
 * answers themselves are held against the page's in
 * test/tools/release-planner-one-answer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, { id: string }[]>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async (_u: string, kind: string) => rows.get(kind) ?? []),
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) =>
        (rows.get(kind) ?? []).find((r) => r.id === id) ?? null
    ),
  };
});

import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/release-planner";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { addDaysIso } from "@/lib/sprints/release-forecast";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, emptyWorkspace } from "@/lib/stores/workspace-types";
import type { Sprint, Story } from "@/lib/stores/workspace-types";

const sprints = (points: number[], from = "2026-10-12"): Sprint[] =>
  points.map((p, i) => ({
    id: `s${i + 1}`,
    name: `Sprint ${i + 1}`,
    startDate: addDaysIso(from, i * 14),
    endDate: addDaysIso(from, i * 14 + 11),
    pointsPlanned: p,
    pointsCompleted: p,
    status: "completed",
  }));
const story = (id: string, points?: number, extra: Partial<Story> = {}): Story => ({
  id,
  title: id,
  status: "backlog",
  ...(points === undefined ? {} : { points }),
  ...extra,
});
const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const action = () => registry.get("tool.release_planner.forecast")!;
const has = (workspace: object) =>
  useWorkspaceStore.setState({ ...emptyWorkspace, ...workspace } as never);
const ask = async (params: object = {}) => {
  expect(action().paramsSchema.safeParse(params).success).toBe(true);
  return (await action().handler(params as never, ctx)) as Record<string, never> & {
    sprints: Record<string, number | null>;
    target: { sprints: number; chance: number | null; deliverable: object | null } | null;
    finishDates: Record<string, string> | null;
    note: string | null;
    team: Record<string, unknown> | null;
  };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 4, 9)); // Monday 4 January 2027, a sprint's first day
  rows.clear();
});
afterEach(() => vi.useRealTimers());

describe("the team's own numbers", () => {
  const TEAM = {
    sprints: sprints([20, 22, 18, 24, 21, 23]),
    stories: [
      story("a", 40),
      story("b", 21),
      story("c"),
      story("d", 8, { status: "done" }),
      story("e", 5, { sprintId: "s6" }), // left behind in a sprint that is over
    ],
  };

  it("are read, and said", async () => {
    vi.setSystemTime(new Date(2027, 0, 2, 9)); // the Saturday before
    has(TEAM);
    const r = await ask({ targetDate: "2027-03-12" });
    expect(r.team).toEqual({
      backlog: { points: 61, stories: 3, unestimated: 1, inOpenSprints: 0, skipped: 0 },
      velocities: {
        points: [20, 22, 18, 24, 21, 23],
        sprints: TEAM.sprints.map((s) => s.name),
        finishedSprints: 6,
        atWorkingDays: null,
      },
      change: null,
      startDate: "2027-01-04",
      starts: "when the next sprint would start",
      startDatePassed: null,
      sprintLengthDays: 14,
    });
    expect(r.sprints).toMatchObject({ p50: 3, p85: 4 });
    expect(r.finishDates).toMatchObject({ p85: "2027-02-26" });
    expect(r.target).toMatchObject({ sprints: 5, chance: 1 });
  });

  it("are the same on the server", async () => {
    const cadence = { id: CEREMONY_CADENCE_ID, ...DEFAULT_CADENCE, holidays: ["2027-01-18"] };
    has({ ...TEAM, ceremonyCadences: [cadence] });
    rows.set("workspace:sprint", TEAM.sprints);
    rows.set("workspace:story", TEAM.stories);
    rows.set("workspace:ceremonyCadence", [cadence]);
    const params = { targetDate: "2027-02-26" };
    const here = await ask(params);
    expect(here.daysOff).toMatchObject({ days: 1 });
    expect(await action().mcpHandler!(params as never, ctx as never)).toEqual(here);
  });

  it("fill in only what is left out", async () => {
    has(TEAM);
    const own = await ask({ velocities: [30, 30, 30, 30] });
    expect(own.team).toMatchObject({ backlog: { points: 61 }, velocities: null });
    expect(own.sprints.p85).toBe(3);
    const scope = await ask({ backlogPoints: 100 });
    expect(scope.team).toMatchObject({ backlog: null, velocities: { finishedSprints: 6 } });
    expect(scope.effectiveBacklog).toBe(100);
    // Both given: the caller's numbers, dates and all, and nothing of the team's.
    expect((await ask({ backlogPoints: 100, velocities: [30, 30, 30, 30] })).team).toBeNull();
  });

  it("say when the pace changed, and can start from there", async () => {
    has({ ...TEAM, sprints: sprints([30, 29, 31, 30, 28, 32, 15, 14, 16, 15], "2026-08-17") });
    const all = await ask();
    expect(all.team).toMatchObject({
      change: { direction: "down", sprint: "Sprint 7", sprintsSince: 4 },
    });
    const since = await ask({ sprintsToReplay: "change" });
    expect(since.team).toMatchObject({ velocities: { points: [15, 14, 16, 15] } });
    expect(since.sprints.p85!).toBeGreaterThan(all.sprints.p50!);
    expect(action().paramsSchema.safeParse({ sprintsToReplay: 7 }).success).toBe(false);
  });

  it("let go of a start that has passed", async () => {
    has(TEAM);
    expect((await ask({ startDate: "2026-12-07" })).team).toMatchObject({
      startDate: "2027-01-04",
      startDatePassed: "2026-12-07",
    });
    expect((await ask({ startDate: "2027-02-01" })).team).toMatchObject({
      startDate: "2027-02-01",
      starts: "on the date given",
      startDatePassed: null,
    });
  });
});

describe("too little to go by", () => {
  it("is said, with no forecast, as on the page", async () => {
    has({ sprints: sprints([20, 22]), stories: [story("a", 40)] });
    const few = await ask({ targetDate: "2027-03-12" });
    expect(few.note).toMatch(/^The team has 2 finished sprints with points and a forecast takes 4/);
    expect(few).toMatchObject({
      sprints: { p50: null, p85: null },
      minSprints: null,
      finishDates: null,
      target: null,
    });
    has({});
    expect((await ask()).note).toMatch(/^No open story has points: pass backlogPoints/);
  });

  it("still says what fits before a date when only the scope is missing", async () => {
    has({ sprints: sprints([20, 22, 18, 24]), stories: [story("a")] });
    const r = await ask({ targetDate: "2027-01-29" });
    expect(r.note).toMatch(/^No open story has points/);
    // Nothing to deliver isn't "done by then".
    expect(r.target).toMatchObject({ sprints: 2, chance: null });
    expect(r.target!.deliverable).toMatchObject({ p50: expect.any(Number) });
  });
});
