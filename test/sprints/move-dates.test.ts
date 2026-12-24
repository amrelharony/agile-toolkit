/**
 * Moving a sprint's first day keeps every reading of its daily log on the
 * date it was typed for. The log is numbered from the first day, and the
 * numbers used to stay while the days moved: today's reading showed on
 * tomorrow, and the burndown's forecast went wrong with it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

// The MCP path talks to the server store: an in-memory row per kind + id.
const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async (_u: string, kind: string, id: string) => {
      return rows.get(`${kind}/${id}`) ?? null;
    }),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});
const undo = vi.hoisted(() => ({
  last: null as null | { label: string; description?: string; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; description?: string; apply: () => void; revert: () => void }) => {
    a.apply();
    undo.last = a;
  },
}));

import { makeContext } from "@/lib/actions/context";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";
import { burnSeries } from "@/lib/sprints/burn";
import { moveSprintDates } from "@/lib/sprints/move-dates";
import { dayDate, withDay, withStartMoved } from "@/lib/sprints/series";
import { updateSeries, updateSprint } from "@/lib/sprints/store";
import { clearLog, restoreLog, setSprintStart } from "@/app/(tools)/burndown/series-writes";
import "@/lib/actions/workspace";

const SPRINT: Sprint = {
  id: "s1",
  name: "Sprint 1",
  startDate: "2026-12-21",
  endDate: "2027-01-01",
  pointsPlanned: 30,
  status: "active",
};
/** Typed on Mon 21, Thu 24 and Mon 28 December. */
const LOG: SprintSeries = {
  id: "s1",
  days: [
    { day: 0, remaining: 30 },
    { day: 3, remaining: 24, note: "Thu 24" },
    { day: 7, remaining: 20 },
  ],
};
const at = (startDate: string, endDate = SPRINT.endDate): Sprint => ({
  ...SPRINT,
  startDate,
  endDate,
});
const ws = () => useWorkspaceStore.getState();
const sprint = () => ws().sprints[0];
const series = () => ws().sprintSeries![0];
/** Each reading with the date it shows on. */
const dated = (s: SprintSeries = series(), on: Sprint = sprint()) =>
  (s.days ?? []).map((d) => [dayDate(on, d.day), d.remaining]);

beforeEach(() => {
  rows.clear();
  undo.last = null;
  useWorkspaceStore.setState({ sprints: [SPRINT], sprintSeries: [LOG], stories: [] });
});

describe("withStartMoved", () => {
  it("renumbers the readings so each keeps its date, notes included", () => {
    const to = at("2026-12-22");
    const moved = withStartMoved(LOG, SPRINT, to);
    expect(moved.days).toEqual([
      { day: 2, remaining: 24, note: "Thu 24" },
      { day: 6, remaining: 20 },
    ]);
    expect(dated(moved, to)).toEqual([
      ["2026-12-24", 24],
      ["2026-12-28", 20],
    ]);
    // The one from before the new first day is set aside, not lost…
    expect(moved.earlierDays).toEqual([{ day: -1, remaining: 30 }]);
    // …and moving the day back brings the whole log back.
    expect(withStartMoved(moved, to, SPRINT)).toEqual({ ...LOG, updatedAt: expect.any(String) });
  });

  it("moves with an earlier start too", () => {
    const to = at("2026-12-18");
    expect(dated(withStartMoved(LOG, SPRINT, to), to)).toEqual([
      ["2026-12-21", 30],
      ["2026-12-24", 24],
      ["2026-12-28", 20],
    ]);
  });

  it("leaves the log alone when no real first day moves", () => {
    // A new last day.
    expect(withStartMoved(LOG, SPRINT, at("2026-12-21", "2027-01-08"))).toBe(LOG);
    // The old Velocity tool's placeholder dates: its log only had day numbers.
    const placeholder = at("2020-01-03", "2020-01-04");
    expect(withStartMoved(LOG, placeholder, SPRINT)).toBe(LOG);
    expect(withStartMoved(LOG, at("", ""), SPRINT)).toBe(LOG);
    expect(withStartMoved({ id: "s1", ratings: { Quality: 6 } }, SPRINT, at("2026-12-22"))).toEqual(
      { id: "s1", ratings: { Quality: 6 } }
    );
  });
});

describe("whoever moves the first day", () => {
  it("the store keeps the readings on their dates", () => {
    updateSprint("s1", { startDate: "2026-12-22" });
    expect(dated()).toEqual([
      ["2026-12-24", 24],
      ["2026-12-28", 20],
    ]);
  });

  it("a page says so, and Undo puts the dates and the log back, with what was logged since", () => {
    moveSprintDates("s1", "2026-12-22", SPRINT.endDate);
    expect(undo.last).toMatchObject({
      label: "Moved Sprint 1 to 22 Dec 2026 – 1 Jan 2027",
      description:
        "The daily log keeps its dates. 1 reading from before the first day is set aside until you move it back.",
    });
    updateSeries("s1", (s) => withDay(s, 7, { remaining: 18 })); // Tue 29 Dec
    undo.last!.revert();
    expect(sprint()).toEqual(SPRINT);
    expect(series().earlierDays).toBeUndefined();
    expect(dated()).toEqual([
      ["2026-12-21", 30],
      ["2026-12-24", 24],
      ["2026-12-28", 20],
      ["2026-12-29", 18],
    ]);
  });

  it("Undo takes back the move alone: a last day changed since stays", () => {
    moveSprintDates("s1", "2026-12-22", SPRINT.endDate);
    updateSprint("s1", { endDate: "2027-01-08" });
    undo.last!.revert();
    expect(sprint()).toEqual({ ...SPRINT, endDate: "2027-01-08" });
    // Never a last day before the first one.
    moveSprintDates("s1", "2026-12-14", "2026-12-20");
    updateSprint("s1", { endDate: "2026-12-18" });
    undo.last!.revert();
    expect(sprint()).toEqual({ ...SPRINT, endDate: "2027-01-08" });
  });

  it("Undo of an earlier move leaves a first day moved again since", () => {
    moveSprintDates("s1", "2026-12-22", SPRINT.endDate);
    const first = undo.last!;
    moveSprintDates("s1", "2026-12-23", SPRINT.endDate);
    first.revert();
    expect(sprint()).toEqual({ ...SPRINT, startDate: "2026-12-23" });
    // Both days moved, then the first one again: only the last day goes back.
    moveSprintDates("s1", "2026-12-24", "2027-01-08");
    const both = undo.last!;
    moveSprintDates("s1", "2026-12-25", "2027-01-08");
    both.revert();
    expect(sprint()).toEqual({ ...SPRINT, startDate: "2026-12-25" });
    // Unless that would end the sprint before it starts.
    moveSprintDates("s1", "2027-01-04", "2027-01-15");
    const later = undo.last!;
    moveSprintDates("s1", "2027-01-05", "2027-01-15");
    later.revert();
    expect(sprint()).toMatchObject({ startDate: "2027-01-05", endDate: "2027-01-15" });
  });

  it("keeps the points done when the first day moves past a scope change", () => {
    const log: SprintSeries = {
      id: "s1",
      days: [
        { day: 0, remaining: 30 },
        { day: 1, remaining: 35, scopeChange: true, scope: 35 },
        { day: 3, remaining: 24 },
      ],
    };
    useWorkspaceStore.setState({ sprintSeries: [log] });
    const burn = () => {
      const { done, remaining, scopeNow } = burnSeries({
        sprint: sprint(),
        series: series(),
        stories: [],
        today: "2026-12-24",
      });
      return { done, remaining, scopeNow };
    };
    expect(burn()).toEqual({ done: 11, remaining: 24, scopeNow: 35 });
    updateSprint("s1", { startDate: "2026-12-23" });
    // 6 of 30 before: the 5 points added on the 22nd were forgotten.
    expect(burn()).toEqual({ done: 11, remaining: 24, scopeNow: 35 });
  });

  it("says nothing when there is no reading to keep in place", () => {
    useWorkspaceStore.setState({ sprintSeries: [] });
    expect(moveSprintDates("s1", "2026-12-22", SPRINT.endDate)?.startDate).toBe("2026-12-22");
    expect(undo.last).toBeNull();
    expect(moveSprintDates("nope", "2026-12-22", SPRINT.endDate)).toBeNull();
  });

  it("Burndown's and Burnup's First day field does the same, keeping the length", () => {
    expect(setSprintStart("s1", "2026-12-20")).toMatchObject({
      startDate: "2026-12-20",
      endDate: "2026-12-31",
    });
    expect(dated()[0]).toEqual(["2026-12-21", 30]);
    expect(undo.last?.description).toBe("The daily log keeps its dates.");
  });

  it("clearing the log clears the readings set aside too, and Undo restores both", () => {
    updateSprint("s1", { startDate: "2026-12-22" });
    const before = series();
    const previous = clearLog("s1");
    expect(series()).toMatchObject({ days: [] });
    expect(series()).not.toHaveProperty("earlierDays");
    restoreLog("s1", previous);
    expect(series()).toMatchObject({ days: before.days, earlierDays: before.earlierDays });
  });

  it("an agent's update does the same in the tab and over MCP", async () => {
    const update = registry.get("workspace.sprint.update")!;
    const params = { id: "s1", patch: { startDate: "2026-12-22" } };
    await update.handler(params, makeContext("u", "agent"));
    const expected = [
      ["2026-12-24", 24],
      ["2026-12-28", 20],
    ];
    expect(dated()).toEqual(expected);

    rows.set("workspace:sprint/s1", SPRINT);
    rows.set("workspace:sprintSeries/s1", LOG);
    await update.mcpHandler!(params, makeContext("u", "mcp"));
    const saved = rows.get("workspace:sprintSeries/s1") as SprintSeries;
    expect(dated(saved, rows.get("workspace:sprint/s1") as Sprint)).toEqual(expected);
    expect(saved.earlierDays).toEqual([{ day: -1, remaining: 30 }]);
    // Any other update leaves the log's row alone.
    rows.set("workspace:sprintSeries/s1", LOG);
    await update.mcpHandler!({ id: "s1", patch: { pointsPlanned: 25 } }, makeContext("u", "mcp"));
    expect(rows.get("workspace:sprintSeries/s1")).toBe(LOG);
  });
});
