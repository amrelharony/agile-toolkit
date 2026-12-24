/**
 * One answer to "what will the next sprint finish?" and "what is our
 * velocity?", whichever page, card, suggestion, agent or prompt gives it.
 * The Velocity page took the team's holidays out of the next sprint (9
 * points) while the card on Home and the one above Velocity's own chart
 * said 31. A field on one sprint's settings is about that sprint.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/velocity";
import { buildWorkspaceContext } from "@/lib/ai-prompts/cross-tool-context";
import { workspaceInsights } from "@/lib/analytics/insights";
import { bootstrapPredictions } from "@/lib/predictions/bootstrap";
import { lookupPredictor } from "@/lib/predictions/registry";
import { cadenceOf } from "@/lib/sprints/cadence";
import { defaultComparedIds, isFinishedSprint, sprintScores } from "@/lib/sprints/compare";
import { velocity } from "@/lib/sprints/metrics";
import { comingSprint, forecastNextSprint } from "@/lib/sprints/next-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID, type Sprint, type Workspace } from "@/lib/stores/workspace-types";

const day = (n: number) =>
  new Date(Date.UTC(2026, 11, 21) + n * 86_400_000).toISOString().slice(0, 10);
/** Finished two-week sprints, the last one ending on Sunday 20 December. */
const finished = (points: number[]): Sprint[] =>
  points.map((p, i) => {
    const start = (i - points.length) * 14;
    return {
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: day(start),
      endDate: day(start + 13),
      pointsPlanned: 30,
      pointsCompleted: p,
      status: "completed",
    } as Sprint;
  });
const HOLIDAYS = [
  "2026-12-24",
  "2026-12-25",
  "2026-12-28",
  "2026-12-29",
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
];
const workspace = (sprints: Sprint[], holidays: string[] = []) =>
  ({
    teamMembers: [],
    sprints,
    stories: [],
    impediments: [],
    risks: [],
    okrs: [],
    decisions: [],
    techDebt: [],
    ceremonyCadences: [{ id: CEREMONY_CADENCE_ID, sprintLengthDays: 14, holidays }],
  }) as unknown as Workspace;

const planned = (id: string, name: string, start: number, days: number): Sprint =>
  ({
    id,
    name,
    startDate: day(start),
    endDate: day(start + days - 1),
    pointsPlanned: 0,
    status: "planned",
  }) as Sprint;

/** What a points field offers, on `sprint`'s own settings when it is given. */
const suggested = (w: Workspace, tool: string, field: string, sprint?: Sprint) =>
  lookupPredictor(tool, field)?.({ workspace: w, history: [], sprint }).value;

/** The next sprint's points from everything that gives them without a sprint picked. */
async function everyAnswer(w: Workspace) {
  useWorkspaceStore.setState({
    sprints: w.sprints,
    ceremonyCadences: w.ceremonyCadences,
    capacityPlans: [],
  });
  const card = workspaceInsights(w).find((i) => i.id === "forecast-velocity");
  const agent = (await registry
    .get("tool.velocity.compute")!
    .handler({} as never, {} as never)) as { forecastNext: { yHat: number } | null };
  return {
    page: Math.round(forecastNextSprint(w.sprints, cadenceOf(w))!.points),
    card: Number(/: (\d+) pts$/.exec(card?.title ?? "")?.[1]),
    suggestion: suggested(w, "velocity", "nextSprintPlan"),
    agent: Math.round(agent.forecastNext!.yHat),
  };
}

beforeAll(() => bootstrapPredictions());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 20, 12));
});
afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.setState({ sprints: [], ceremonyCadences: [], capacityPlans: [] });
});

describe("the next sprint", () => {
  it("is one number everywhere, with the team's holidays taken out", async () => {
    // 21 December to 3 January has three working days left.
    const out = await everyAnswer(workspace(finished([28, 32, 30, 30]), HOLIDAYS));
    expect(out).toEqual({ page: 9, card: 9, suggestion: 9, agent: 9 });
  });

  it("is the plain average, as before, when nothing about it differs", async () => {
    const out = await everyAnswer(workspace(finished([28, 32, 30, 30])));
    expect(out).toEqual({ page: 31, card: 31, suggestion: 31, agent: 31 });
  });

  it("is about the first sprint planned, once there is one, and the card names it", async () => {
    // The Christmas sprint exists already; the app would create a full one after it.
    const christmas = planned("xmas", "Sprint 5", 0, 14);
    const w = workspace([...finished([28, 32, 30, 30]), christmas], HOLIDAYS);
    expect(await everyAnswer(w)).toEqual({ page: 9, card: 9, suggestion: 9, agent: 9 });
    expect(workspaceInsights(w).find((i) => i.id === "forecast-velocity")!.body).toMatch(
      /^For Sprint 5\. 3\.07 points a working day/
    );
    expect(comingSprint(w.sprints, cadenceOf(w))).toMatchObject({
      startDate: "2026-12-21",
      sprint: { id: "xmas" },
    });
  });

  it("is about the sprint on the page where a field belongs to one", () => {
    // A full sprint is running, and the one after it is the Christmas one.
    const running = {
      ...planned("run", "Sprint 5", -14, 14),
      status: "active",
    } as Sprint;
    const past = finished([28, 32, 30, 30]).map((s, i) => ({
      ...s,
      startDate: day((i - 5) * 14),
      endDate: day((i - 5) * 14 + 13),
    }));
    const w = workspace([...past, running], HOLIDAYS);
    expect(suggested(w, "velocity", "nextSprintPlan", running)).toBe(31);
    expect(suggested(w, "velocity", "nextSprintPlan")).toBe(9);
    // The capacity plan takes holidays out itself: a usual sprint, or they come off twice.
    expect(suggested(w, "capacity-planner", "pointsCommitted")).toBe(31);
  });

  it("offers the capacity plan a sprint of the length the team picked", () => {
    // Two sprints of two weeks, then two of one: 3 points a working day. The
    // general plan offered 30, for two weeks, beside 15 on every other page.
    const team = [30, 30, 15, 15].map((pointsCompleted, i) => ({
      ...finished([0])[0],
      id: `m${i}`,
      name: `Sprint ${i + 1}`,
      startDate: day(i < 2 ? i * 14 - 42 : i * 7 - 28),
      endDate: day((i < 2 ? i * 14 - 42 : i * 7 - 28) + (i < 2 ? 13 : 6)),
      pointsCompleted,
    }));
    const w = workspace(team, HOLIDAYS);
    const cadence = { ...w.ceremonyCadences![0], sprintLengthDays: 7, sprintLengthSet: true };
    const weekly = { ...w, ceremonyCadences: [cadence] } as Workspace;
    expect(suggested(weekly, "capacity-planner", "pointsCommitted")).toBe(15);
  });

  describe("for the capacity plan of no sprint in particular", () => {
    /** Sprints back to back up to 20 December, each `weeks` long and `days` from first to last. */
    const team = (...rows: [weeks: number, points: number, days?: number][]): Sprint[] => {
      let at = -7 * rows.reduce((n, [weeks]) => n + weeks, 0);
      return rows.map(([weeks, points, days = 7 * weeks - 1], i) => {
        const start = at;
        at += 7 * weeks;
        return {
          ...finished([0])[0],
          id: `m${i}`,
          name: `Sprint ${i + 1}`,
          startDate: day(start),
          endDate: day(start + days),
          pointsCompleted: points,
        } as Sprint;
      });
    };
    const offered = (sprints: Sprint[], cadence: object = {}) => {
      const w = workspace(sprints);
      const doc = { ...w.ceremonyCadences![0], ...cadence };
      return suggested(
        { ...w, ceremonyCadences: [doc] } as Workspace,
        "capacity-planner",
        "pointsCommitted"
      );
    };
    const next = (sprints: Sprint[]) =>
      Math.round(forecastNextSprint(sprints, cadenceOf(workspace(sprints)))!.points);

    it("follows a team that started running shorter or longer sprints", () => {
      // No length picked. It offered 30, for two weeks, beside 15 on every other page.
      const shorter = team([2, 30], [2, 31], [2, 29], [2, 30], [1, 15], [1, 14]);
      expect([offered(shorter), next(shorter)]).toEqual([15, 15]);
      // And 15 beside 30.
      const longer = team([1, 15], [1, 15], [1, 15], [1, 15], [2, 30], [2, 30]);
      expect([offered(longer), next(longer)]).toEqual([30, 30]);
      // One short sprint is an exception, here too.
      const once = team([2, 30], [2, 30], [2, 30], [2, 30], [1, 15]);
      expect([offered(once), next(once)]).toEqual([30, 30]);
    });

    it("counts the days this team has in a week, not its calendar's", () => {
      // Monday to Thursday, one week picked: 15 points a sprint. It was 19, for five days.
      const thursdays = team([1, 15, 3], [1, 15, 3], [1, 15, 3], [1, 15, 3]);
      const week = { sprintLengthDays: 7, sprintLengthSet: true };
      expect(offered(thursdays, week)).toBe(15);
      expect(offered(thursdays)).toBe(15);
      // Twice as long, twice the points: 8 days.
      expect(offered(thursdays, { sprintLengthDays: 14, sprintLengthSet: true })).toBe(30);
      // A sprint that stopped early doesn't change a Friday team's week.
      const fridays = team([1, 15, 4], [1, 15, 4], [1, 15, 4], [1, 9, 2]);
      expect(offered(fridays, week)).toBe(15);
    });
  });

  it("says in the card why it is lower", () => {
    const w = workspace(finished([28, 32, 30, 30]), HOLIDAYS);
    expect(workspaceInsights(w).find((i) => i.id === "forecast-velocity")!.body).toMatch(
      /^3\.07 points a working day over sprints of 10 working days, times the next one's 3\./
    );
  });
});

describe("a sprint with nothing planned and nothing done", () => {
  const empty = (i: number, over: Partial<Sprint> = {}) =>
    ({ ...finished([30, 30, 30, 0])[3], id: `e${i}`, pointsPlanned: 0, ...over }) as Sprint;

  it("says nothing about pace, so it isn't a 0", async () => {
    const team = [...finished([30, 30, 30, 0]).slice(0, 3), empty(1)];
    // Before: a velocity of 20, and the Dashboard alone said 30.
    expect(velocity(team)).toMatchObject({ average: 30, count: 3 });
    // 20 planned and 0 done is a real 0.
    const failed = [...finished([30, 30, 30, 0]).slice(0, 3), empty(1, { pointsPlanned: 20 })];
    expect(velocity(failed).average).toBe(20);
    // Points nobody planned were still done.
    const unplanned = [empty(1, { pointsCompleted: 12 })];
    expect(velocity(unplanned).average).toBe(12);
  });

  it("isn't compared with: the sprint after it 'improved most on Velocity'", () => {
    const team = [...finished([30, 30, 30, 0, 12])];
    team[3] = { ...team[3], pointsPlanned: 0 };
    expect(defaultComparedIds([...team].reverse(), isFinishedSprint)).toEqual([
      "s5",
      "s3",
      "s2",
      "s1",
    ]);
    const scores = sprintScores({ sprint: team[3], sprints: team, stories: [] });
    expect(scores.Velocity).toMatchObject({
      value: null,
      basis: "Closed with no points planned or done.",
    });
  });

  it("gives a team without estimates no forecast instead of one of 0 points", () => {
    const team = finished([0, 0, 0, 0]).map((s) => ({ ...s, pointsPlanned: 0 }));
    const w = workspace(team);
    expect(velocity(team).average).toBeNull();
    expect(workspaceInsights(w).some((i) => i.id === "forecast-velocity")).toBe(false);
    expect(buildWorkspaceContext(w)).not.toContain("Velocity");
    expect(lookupPredictor("velocity", "nextSprintPlan")!({ workspace: w, history: [] })).toEqual({
      value: 0,
      confidence: "none",
    });
  });
});

describe("the velocity an AI prompt quotes", () => {
  it("is the one every page shows, not a mean over every sprint", () => {
    const sprints = finished([10, 10, 10, 10, 10, 10, 30, 30, 30, 30, 30, 30]);
    const context = buildWorkspaceContext(workspace(sprints));
    expect(velocity(sprints).average).toBe(30);
    // Before: "Avg velocity: 20 pts (last 12 sprints)".
    expect(context).toContain("- Velocity: 30 pts (average of the last 3 finished sprints)");
    expect(context).not.toMatch(/20 pts/);
  });

  it("counts the sprints it has, and says nothing without one", () => {
    expect(buildWorkspaceContext(workspace(finished([12, 20])))).toContain(
      "- Velocity: 16 pts (average of the last 2 finished sprints)"
    );
    expect(buildWorkspaceContext(workspace(finished([12])))).toContain(
      "- Velocity: 12 pts (average of the last finished sprint)"
    );
    const none = [{ ...finished([12])[0], pointsCompleted: undefined }] as Sprint[];
    expect(buildWorkspaceContext(workspace(none))).not.toContain("Velocity");
  });
});
