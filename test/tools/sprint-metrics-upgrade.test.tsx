import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { isExampleId } from "@/components/tool-frame/example-data";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, SprintSeries, Story, StorySprintChange } from "@/lib/stores/workspace-types";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import {
  DEFAULT_TREND_WINDOW,
  sprintCarryOver,
  sprintScope,
  sprintTrends,
  trendTests,
} from "@/lib/sprints/trends";

/**
 * Sprint Metrics, upgraded into the cross-sprint trend view: say/do,
 * carry-over and scope churn over the last N finished sprints (velocity's
 * order), each number with its source, statistics behind their minimum
 * samples, a window remembered per browser, and an example in memory.
 */

const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/app/(tools)/sprint-metrics/charts", () => ({
  SayDoChart: () => null,
  ChurnChart: () => null,
}));

import { SprintMetricsClient } from "@/app/(tools)/sprint-metrics/sprint-metrics-client";
import { buildExample } from "@/app/(tools)/sprint-metrics/example";
import { trendVerdict } from "@/app/(tools)/sprint-metrics/verdict";
import { toMarkdown } from "@/app/(tools)/sprint-metrics/markdown";
import {
  WINDOW_KEY,
  carryOverText,
  churnChartText,
  churnPoints,
  normalizeWindow,
  sayDoChartText,
  scopeText,
  sourcesText,
} from "@/app/(tools)/sprint-metrics/view";

/* ── Fixtures ───────────────────────────────────────────────────────── */

/** Sprint n runs two weeks from 5 Jan + 14(n−1) days. */
const sprint = (n: number, over: Partial<Sprint> = {}): Sprint => {
  const start = new Date(Date.UTC(2026, 0, 5 + 14 * (n - 1))).toISOString().slice(0, 10);
  const end = new Date(Date.UTC(2026, 0, 18 + 14 * (n - 1))).toISOString().slice(0, 10);
  return {
    id: `s${n}`,
    name: `Sprint ${n}`,
    startDate: start,
    endDate: end,
    pointsPlanned: 30,
    pointsCompleted: 30,
    status: "completed",
    ...over,
  };
};
/** Noon on day `d` of sprint n, local. */
const on = (n: number, d: number) => {
  const t = new Date(2026, 0, 5 + 14 * (n - 1) + d, 12, 0, 0);
  return t.toISOString();
};
const move = (over: Partial<StorySprintChange> & { at: string }): StorySprintChange => over;
const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: id,
  points: 3,
  status: "done",
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 22, 9, 0, 0));
  logs.length = 0;
  window.localStorage.clear();
  resetSelectedSprint();
  useSprintMigrationStore.setState({ status: "idle" });
});
afterEach(() => {
  vi.useRealTimers();
  useWorkspaceStore.setState({ sprints: [], sprintSeries: [], stories: [] });
});

/* ── The window ─────────────────────────────────────────────────────── */

describe("the window", () => {
  const run = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => sprint(n));

  it("takes the latest N finished sprints by end date, oldest first, however stored", () => {
    const stored = [...run].reverse();
    const t = sprintTrends({ sprints: stored, stories: [], window: 3 });
    expect(t.rows.map((r) => r.sprint.id)).toEqual(["s6", "s7", "s8"]);
    expect(t).toMatchObject({ window: 3, finishedCount: 8 });
    expect(sprintTrends({ sprints: stored, stories: [], window: null }).rows).toHaveLength(8);
    expect(
      sprintTrends({ sprints: stored, stories: [], window: Number.POSITIVE_INFINITY }).window
    ).toBeNull();
    // The default is six (MIN_SAMPLE.trend); a bad window falls back to it.
    expect(DEFAULT_TREND_WINDOW).toBe(6);
    expect(sprintTrends({ sprints: stored, stories: [], window: 0 }).rows).toHaveLength(6);
    expect(sprintTrends({ sprints: stored, stories: [] }).rows).toHaveLength(6);
  });

  it("counts only finished sprints, and leaves the preview examples out", () => {
    const t = sprintTrends({
      sprints: [
        sprint(1),
        sprint(2, { status: "active", pointsCompleted: 20 }),
        sprint(3, { pointsCompleted: undefined }),
        sprint(4, { id: "example-preview-sprint-1" }),
      ],
      stories: [],
    });
    expect(t.rows.map((r) => r.sprint.id)).toEqual(["s1"]);
    expect(t.finishedCount).toBe(1);
  });

  it("keeps the sprints of a team that doesn't estimate, and what they carried over", () => {
    // Closed at 0 of 0, six stories done and two left in each: every row was
    // gone, with "No finished sprints yet" in their place.
    const sprints = [1, 2, 3, 4].map((n) => sprint(n, { pointsPlanned: 0, pointsCompleted: 0 }));
    const stories = sprints.flatMap((s) =>
      Array.from(
        { length: 8 },
        (_, i): Story => ({
          id: `${s.id}-${i}`,
          title: `Story ${i}`,
          status: i < 6 ? "done" : "todo",
          sprintId: s.id,
        })
      )
    );
    const t = sprintTrends({ sprints, stories });
    expect(t.finishedCount).toBe(4);
    expect(t.rows.map(carryOverText)).toEqual(["2 stories", "2 stories", "2 stories", "2 stories"]);
    // Two stories nobody sized aren't "0 points a sprint": they are two stories.
    expect(t.carryOver).toEqual({ meanPoints: null, meanStories: 2, count: 4 });
    expect(trendVerdict(t)).toBe(
      "Over the last 4 sprints the team carried over 2 stories a sprint. No sprint had a commitment to compare with."
    );
  });

  it("is remembered per browser as one of the options", () => {
    expect(normalizeWindow(12)).toBe(12);
    expect(normalizeWindow("all")).toBe("all");
    expect(normalizeWindow(7)).toBe(6);
    expect(normalizeWindow("{oops")).toBe(6);
    expect(normalizeWindow(undefined)).toBe(6);
  });
});

/* ── Say/do ─────────────────────────────────────────────────────────── */

describe("say/do", () => {
  it("grades each sprint and counts the grades over the window", () => {
    const t = sprintTrends({
      sprints: [
        sprint(1, { pointsCompleted: 33 }), // 110%: met
        sprint(2, { pointsCompleted: 34 }), // 113%: over
        sprint(3, { pointsCompleted: 21 }), // 70%: close
        sprint(4, { pointsCompleted: 20 }), // 67%: missed
        sprint(5, { pointsPlanned: 0, pointsCompleted: 8 }), // nothing committed
      ],
      stories: [],
    });
    expect(t.rows.map((r) => r.sayDo?.grade ?? null)).toEqual([
      "met",
      "over",
      "close",
      "missed",
      null,
    ]);
    expect(t.sayDo).toEqual({ considered: 4, met: 1, close: 1, missed: 1, over: 1, meanPct: 90 });
  });

  it("quotes no mean below MIN_SAMPLE.average", () => {
    const t = sprintTrends({ sprints: [sprint(1), sprint(2)], stories: [] });
    expect(t.sayDo).toMatchObject({ considered: 2, met: 2, meanPct: null });
    expect(t.carryOver.meanPoints).toBeNull();
    expect(t.churn.meanPct).toBeNull();
  });
});

/* ── Carry-over ─────────────────────────────────────────────────────── */

describe("carry-over", () => {
  const s1 = sprint(1);

  it("reads the stories' moves: carried at the close, moved out after the end, still open", () => {
    const stories = [
      // Carried by the close dialog (at the close, on the last day).
      story("a", {
        points: 5,
        status: "in_progress",
        sprintId: "s2",
        sprintHistory: [
          move({ sprintId: "s1", at: on(1, 0), points: 5 }),
          move({ from: "s1", sprintId: "s2", at: on(1, 13), points: 5, carriedOver: true }),
        ],
      }),
      // Left with the sprint, then planned into the next one later.
      story("b", {
        points: 3,
        status: "todo",
        sprintId: "s2",
        sprintHistory: [
          move({ sprintId: "s1", at: on(1, 0), points: 3 }),
          move({ from: "s1", sprintId: "s2", at: on(1, 15), points: 3 }),
        ],
      }),
      // Still open in the closed sprint.
      story("c", { points: 2, status: "review", sprintId: "s1" }),
      // Done in it: not carried.
      story("d", { points: 8, status: "done", sprintId: "s1" }),
    ];
    expect(sprintCarryOver(s1, stories)).toEqual({
      count: 3,
      points: 10,
      pct: 33,
      source: "history",
    });
  });

  it("weighs a move by its recorded points, else the story's points now", () => {
    const stories = [
      story("a", {
        points: 8,
        sprintId: "s2",
        sprintHistory: [move({ from: "s1", sprintId: "s2", at: on(1, 13), carriedOver: true })],
      }),
      story("b", {
        points: 8,
        sprintId: "s2",
        sprintHistory: [
          move({ from: "s1", sprintId: "s2", at: on(1, 13), carriedOver: true, points: 2 }),
        ],
      }),
    ];
    expect(sprintCarryOver(s1, stories).points).toBe(10);
  });

  it("falls back to the stories left in it, then the numbers, then nothing", () => {
    const left = [story("o", { points: 4, status: "todo", sprintId: "s1" })];
    expect(sprintCarryOver(s1, left)).toMatchObject({ count: 1, points: 4, source: "stories" });
    expect(sprintCarryOver({ ...s1, pointsCompleted: 26 }, [])).toEqual({
      count: null,
      points: 4,
      pct: 13,
      source: "numbers",
    });
    // Over-delivered: nothing left over by the numbers.
    expect(sprintCarryOver({ ...s1, pointsCompleted: 34 }, []).points).toBe(0);
    expect(sprintCarryOver({ ...s1, pointsPlanned: 0 }, [])).toEqual({
      count: null,
      points: null,
      pct: null,
      source: "none",
    });
  });

  it("reads a sprint the cockpit closed before moves were recorded from its numbers", () => {
    // Committed 34, done 25; the 9 unfinished points moved out with no
    // record, so only the done stories keep the sprint's id.
    const closed = sprint(1, { pointsPlanned: 34, pointsCompleted: 25 });
    const done = [
      story("d1", { points: 13, sprintId: "s1" }),
      story("d2", { points: 12, sprintId: "s1" }),
    ];
    expect(sprintCarryOver(closed, done)).toEqual({
      count: null,
      points: 9,
      pct: 26,
      source: "numbers",
    });
    // All of it done: nothing carried, and the stories say so.
    expect(sprintCarryOver(sprint(1, { pointsCompleted: 30 }), done)).toMatchObject({
      count: 0,
      points: 0,
      source: "stories",
    });
    // A story still open in it says more than the numbers.
    const left = [...done, story("o", { points: 5, status: "todo", sprintId: "s1" })];
    expect(sprintCarryOver(closed, left)).toMatchObject({
      count: 1,
      points: 5,
      source: "stories",
    });
    // The trend's averages and verdict read the same.
    const three = [1, 2, 3].map((n) => sprint(n, { pointsPlanned: 34, pointsCompleted: 25 }));
    const doneIn = three.map((s) => story(`d-${s.id}`, { points: 25, sprintId: s.id }));
    const t = sprintTrends({ sprints: three, stories: doneIn });
    expect(t.carryOver).toEqual({ meanPoints: 9, count: 3 });
    expect(trendVerdict(t)).toContain("carried over 9 points a sprint");
  });

  /** Sprints closed at 0 of 0, with the points of each story they carried on. */
  const without = (...carried: (number | undefined)[][]) => {
    const sprints = carried.map((_, i) => sprint(i + 1, { pointsPlanned: 0, pointsCompleted: 0 }));
    const stories = carried.flatMap((points, i) => [
      story(`done-${i}`, { points: undefined, sprintId: `s${i + 1}` }),
      ...points.map((p, j) =>
        story(`c-${i}-${j}`, {
          points: p,
          sprintId: `s${i + 2}`,
          sprintHistory: [
            move({ sprintId: `s${i + 1}`, at: on(i + 1, 0) }),
            move({
              from: `s${i + 1}`,
              sprintId: `s${i + 2}`,
              at: on(i + 1, 13),
              carriedOver: true,
            }),
          ],
        })
      ),
    ]);
    return { sprints, stories, t: sprintTrends({ sprints, stories }) };
  };
  const two = [undefined, undefined];

  it("averages stories nobody estimated as stories, on the page, in the chart and the export", () => {
    // Two carried over from each of three: "0 sprints say what they carried
    // over" and "Not enough sprints say yet", beside "2 stories" in each row.
    const { sprints, stories, t } = without(two, two, two);
    expect(t.rows.map(carryOverText)).toEqual(["2 stories", "2 stories", "2 stories"]);
    expect(t.carryOver).toEqual({ meanPoints: null, meanStories: 2, count: 3 });
    expect(churnChartText(t).summary).toMatch(
      /^Carry-over averaged 2 stories a sprint over 3 sprints;/
    );
    // The bars are in points: two unsized stories have none, not one of 0.
    expect(churnPoints(t).map((p) => p.carried)).toEqual([null, null, null]);
    useWorkspaceStore.setState({ sprints, stories, sprintSeries: [] });
    render(<SprintMetricsClient />);
    const average = screen.getByText("Carry-over", { selector: "dt" }).nextElementSibling;
    expect(average).toHaveTextContent(/^2 stories a sprint$/);
    expect(screen.getByTestId("export-markdown").textContent).toContain(
      "- **Carry-over:** 2 stories a sprint"
    );
  });

  it("isn't 0 points when three sprints carried nothing and others carried unsized stories", () => {
    expect(without([], [], [], two, [undefined]).t.carryOver).toEqual({
      meanPoints: null,
      meanStories: 0.6,
      count: 5,
    });
    expect(trendVerdict(without([undefined], [undefined], [undefined]).t)).toContain(
      "carried over 1 story a sprint"
    );
    // Nothing carried over at all is 0 points, as before.
    expect(without([], [], []).t.carryOver).toEqual({ meanPoints: 0, count: 3 });
  });

  it("stays in points while three sprints say so, and says how many do when too few", () => {
    // The unsized one is left out of a mean in points.
    expect(without([5], [3], [4], two).t.carryOver).toEqual({ meanPoints: 4, count: 3 });
    // Two in points and two in stories: only the stories cover them all.
    expect(without([5], [3], two, two).t.carryOver).toEqual({
      meanPoints: null,
      meanStories: 1.5,
      count: 4,
    });
    const few = without(two, two).t;
    expect(few.carryOver).toEqual({ meanPoints: null, count: 2 });
    expect(churnChartText(few).summary).toMatch(/^2 sprints say what they carried over;/);
    expect(without([5], [3]).t.carryOver).toEqual({ meanPoints: null, count: 2 });
  });
});

/* ── Scope churn ────────────────────────────────────────────────────── */

describe("scope churn", () => {
  const s1 = sprint(1);

  it("counts what joined or left after day 0, never the plan or the close", () => {
    const stories = [
      // Planned on the first day: the plan.
      story("plan", {
        points: 5,
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", at: on(1, 0), points: 5 })],
      }),
      // Planned before the start: the plan too.
      story("early", {
        points: 2,
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", at: on(1, -3), points: 2 })],
      }),
      // Joined on day 4: added.
      story("added", {
        points: 3,
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", at: on(1, 4), points: 3 })],
      }),
      // Created in the sprint on day 6: added.
      story("new", {
        points: 1,
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", at: on(1, 6) })],
      }),
      // Carried in from an earlier sprint mid-way: part of the plan, not added.
      story("carried-in", {
        points: 4,
        sprintId: "s1",
        sprintHistory: [
          move({ sprintId: "s1", from: "s0", at: on(1, 2), points: 4, carriedOver: true }),
        ],
      }),
      // Dropped on day 5: removed.
      story("dropped", {
        points: 2,
        status: "backlog",
        sprintHistory: [
          move({ sprintId: "s1", at: on(1, 0), points: 2 }),
          move({ from: "s1", at: on(1, 5), points: 2 }),
        ],
      }),
      // Carried out at the close: carry-over, not a removal.
      story("carried-out", {
        points: 6,
        sprintId: "s2",
        sprintHistory: [
          move({ sprintId: "s1", at: on(1, 0), points: 6 }),
          move({ from: "s1", sprintId: "s2", at: on(1, 13), points: 6, carriedOver: true }),
        ],
      }),
    ];
    expect(sprintScope(s1, stories, undefined)).toEqual({
      added: 4,
      removed: 2,
      net: 2,
      churnPct: 20,
      source: "history",
    });
  });

  it("falls back to the daily log's scope readings, then says it isn't recorded", () => {
    const series: SprintSeries = {
      id: "s1",
      days: [
        { day: 3, scope: 36 },
        { day: 6, scope: 33 },
        { day: 7, remaining: 20 },
      ],
    };
    // +6, then −3, against 30 committed.
    expect(sprintScope(s1, [], series)).toEqual({
      added: 6,
      removed: 3,
      net: 3,
      churnPct: 30,
      source: "log",
    });
    // Burndown's flagged scope change, from the rise in remaining.
    const burndown: SprintSeries = {
      id: "s1",
      days: [
        { day: 0, remaining: 30 },
        { day: 2, remaining: 34, scopeChange: true },
      ],
    };
    expect(sprintScope(s1, [], burndown)).toMatchObject({ added: 4, source: "log" });
    expect(sprintScope(s1, [], undefined)).toEqual({
      added: 0,
      removed: 0,
      net: 0,
      churnPct: null,
      source: "none",
    });
  });

  it("doesn't take carry-overs alone as a record of the scope: the log answers", () => {
    const carriedIn = [
      story("in", {
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", from: "s0", at: on(1, 0), carriedOver: true })],
      }),
    ];
    const series: SprintSeries = { id: "s1", days: [{ day: 3, scope: 33 }] };
    expect(sprintScope(s1, carriedIn, series)).toMatchObject({ added: 3, source: "log" });
    expect(sprintScope(s1, carriedIn, undefined).source).toBe("none");
    // The carry-over is still read from the moves.
    expect(sprintCarryOver(s1, carriedIn).source).toBe("history");
  });

  it("doesn't take a move made after the sprint ended as its scope record: the log answers", () => {
    // A leftover Sprint Planning took into the next sprint, after s1's last day.
    const leftover = [
      story("left", {
        points: 6,
        status: "todo",
        sprintId: "s2",
        sprintHistory: [move({ from: "s1", sprintId: "s2", at: on(1, 16), points: 6 })],
      }),
    ];
    const series: SprintSeries = { id: "s1", days: [{ day: 5, scope: 36 }] };
    expect(sprintScope(s1, leftover, series)).toEqual({
      added: 6,
      removed: 0,
      net: 6,
      churnPct: 20,
      source: "log",
    });
    expect(sprintScope(s1, leftover, undefined).source).toBe("none");
    // A move during the sprint is a record, whatever the log says.
    const mid = [
      story("mid", {
        sprintId: "s1",
        sprintHistory: [move({ sprintId: "s1", at: on(1, 4), points: 3 })],
      }),
    ];
    expect(sprintScope(s1, mid, series)).toMatchObject({ added: 3, source: "history" });
  });

  it("can't place moves for a sprint without real dates: only its log says", () => {
    const undated = { ...s1, startDate: "2020-01-02", endDate: "" };
    const stories = [
      story("x", { sprintId: "s1", sprintHistory: [move({ sprintId: "s1", at: on(1, 4) })] }),
    ];
    expect(sprintScope(undated, stories, undefined).source).toBe("none");
  });

  it("has no churn % without a commitment", () => {
    const series: SprintSeries = { id: "s1", days: [{ day: 3, scope: 5 }] };
    expect(sprintScope({ ...s1, pointsPlanned: 0 }, [], series)).toMatchObject({
      added: 5,
      churnPct: null,
      source: "log",
    });
  });
});

/* ── Statistics and words ───────────────────────────────────────────── */

describe("statistics stay behind their minimum samples", () => {
  it("runs the drift tests only from MIN_SAMPLE.trend sprints", () => {
    const five = [1, 2, 3, 4, 5].map((n) => sprint(n, { pointsCompleted: 20 + n }));
    expect(trendTests(sprintTrends({ sprints: five, stories: [] }))).toEqual({
      sayDo: null,
      churn: null,
    });
    const six = [...five, sprint(6, { pointsCompleted: 26 })];
    const t = trendTests(sprintTrends({ sprints: six, stories: [] }));
    expect(t.sayDo).toMatchObject({ trend: "up", significant: true });
    // No sprint has a scope record: nothing to test.
    expect(t.churn).toBeNull();
  });

  it("has no verdict below MIN_SAMPLE.average sprints", () => {
    expect(trendVerdict(sprintTrends({ sprints: [sprint(1), sprint(2)], stories: [] }))).toBeNull();
    const three = [1, 2, 3].map((n) => sprint(n, { pointsCompleted: n === 2 ? 20 : 30 }));
    // No stories: the carry-over is from the numbers; no scope record, no churn.
    expect(trendVerdict(sprintTrends({ sprints: three, stories: [] }))).toBe(
      "Over the last 3 sprints the team met its commitment twice and carried over 3.3 points a sprint."
    );
  });

  it("counts doing more than committed as that, not as a commitment never met", () => {
    const say = (completed: number[], over: Partial<Sprint> = {}) => {
      const run = completed.map((p, i) => sprint(i + 1, { pointsCompleted: p }));
      run[run.length - 1] = { ...run[run.length - 1], ...over };
      return trendVerdict(sprintTrends({ sprints: run, stories: [] }));
    };
    expect(say([36, 40, 36])).toBe(
      "Over the last 3 sprints the team did more than it committed 3 times and carried over 0 points a sprint. There may be room to plan more."
    );
    expect(say([30, 40, 41])).toBe(
      "Over the last 3 sprints the team met its commitment once, did more than it committed twice and carried over 0 points a sprint."
    );
    expect(say([10, 12, 40])).toMatch(
      /^Over the last 3 sprints the team did more than it committed once, fell short twice and carried over /
    );
    // Neither met nor beaten: the only time it says never.
    expect(say([10, 12, 14])).toMatch(
      /^Over the last 3 sprints the team never met its commitment /
    );
    expect(say([36, 40, 36], { pointsPlanned: 0 })).toBe(
      "Over the last 3 sprints the team did more than it committed twice (of 2 with one)."
    );
  });

  it("describes each row and its sources", () => {
    const t = sprintTrends({
      sprints: [sprint(1, { pointsCompleted: 26 })],
      stories: [],
      series: [{ id: "s1", days: [{ day: 4, scope: 33 }] }],
    });
    const [row] = t.rows;
    expect(carryOverText(row)).toBe("4 points (13%)");
    expect(scopeText(row)).toBe("+3 / −0 (10%)");
    expect(sourcesText(row)).toBe(
      "Carry-over from the numbers (committed − done); scope from the daily log's scope"
    );
    expect(sayDoChartText(t).table.rows[0]).toEqual([
      "Sprint 1",
      "30",
      "26",
      "87%",
      "Close to the commitment",
    ]);
    expect(churnChartText(t).table.columns).toEqual([
      "Sprint",
      "Carried over",
      "Scope added",
      "Scope removed",
      "Churn",
      "Source",
    ]);
    // Removed scope draws downwards.
    expect(
      churnPoints(
        sprintTrends({
          sprints: [sprint(1)],
          stories: [],
          series: [{ id: "s1", days: [{ day: 4, scope: 27 }] }],
        })
      )[0]
    ).toMatchObject({ added: 0, removed: -3 });
  });

  it("exports the verdict, the averages and every row as Markdown", () => {
    const ex = buildExample("2026-10-22");
    const t = sprintTrends({ ...ex, includeExamples: true });
    const md = toMarkdown(t, { verdict: trendVerdict(t), now: new Date(2026, 9, 22) });
    expect(md).toMatch(/^# Sprint trends — 22 Oct 2026\n/);
    expect(md).toMatch(
      /The last 6 of 6 finished sprints, oldest first by end date \(\d+ \w+ – \d+ \w+ 2026\)\./
    );
    expect(md).toMatch(
      /\| Sprint 3 \| \d+ \w+ – \d+ \w+ 2026 \| 36 \| 23 \| 64% \(Missed the commitment\) \| 2 stories, 13 points \(36%\) \|/
    );
    expect(md).toContain("Both from the stories' moves");
    expect(toMarkdown(sprintTrends({ sprints: [], stories: [] }))).toContain(
      "No finished sprints yet"
    );
  });
});

describe("one point, and the dates", () => {
  // Audit V3 T048: a one-point carry-over read "1 points", and the export had no dates.
  // Carried over 1, 0 and 2 points from the numbers: 1 a sprint.
  const three = [1, 2, 3].map((n) => sprint(n, { pointsCompleted: [29, 30, 28][n - 1] }));

  it("says 1 point in the verdict, the chart's text and the export", () => {
    const t = sprintTrends({ sprints: three, stories: [] });
    expect(t.carryOver.meanPoints).toBe(1);
    expect(trendVerdict(t)).toBe(
      "Over the last 3 sprints the team met its commitment 3 times and carried over 1 point a sprint."
    );
    expect(churnChartText(t).summary).toMatch(
      /^Carry-over averaged 1 point a sprint over 3 sprints;/
    );
    const md = toMarkdown(t, { now: new Date(2026, 9, 22) });
    expect(md).toContain("- **Carry-over:** 1 point a sprint");
    expect(md).not.toMatch(/\b1 points\b/);
  });

  it("dates the export's window and each sprint", () => {
    const md = toMarkdown(sprintTrends({ sprints: three, stories: [] }), {
      now: new Date(2026, 9, 22),
    });
    expect(md).toContain(
      "The last 3 of 3 finished sprints, oldest first by end date (5 Jan – 15 Feb 2026)."
    );
    expect(md).toContain(
      "| Sprint | Dates | Committed | Completed | Say/do | Carried over | Scope +/− | Source |"
    );
    expect(md).toContain("| Sprint 1 | 5 Jan – 18 Jan 2026 | 30 | 29 |");
  });

  it("says 1 point on the page", () => {
    useWorkspaceStore.setState({ sprints: three });
    render(<SprintMetricsClient />);
    expect(screen.getByText("1 point a sprint")).toBeInTheDocument();
  });
});

/* ── The example ────────────────────────────────────────────────────── */

describe("the example", () => {
  it("is six closed sprints whose stories carry their moves, all with example ids", () => {
    const ex = buildExample("2026-10-22");
    expect(ex.sprints.filter((s) => s.status === "completed")).toHaveLength(6);
    expect([...ex.sprints, ...ex.stories].every((x) => isExampleId(x.id))).toBe(true);
    expect(ex.stories.every((s) => (s.sprintHistory ?? []).length > 0)).toBe(true);
    expect(ex.stories.every((s) => (s.statusHistory ?? []).length > 0)).toBe(true);
    const t = sprintTrends({ ...ex, includeExamples: true });
    expect(t.rows.every((r) => r.carryOver.source === "history")).toBe(true);
    expect(trendVerdict(t)).toBe(
      "Over the last 6 sprints the team met its commitment 4 times, carried over 3.5 points a sprint and changed 7% of its scope mid-sprint."
    );
    // Its stories never count towards the team's own numbers.
    expect(sprintTrends({ ...ex }).rows.every((r) => r.carryOver.source !== "history")).toBe(true);
  });

  it("previews without writing anything", () => {
    render(<SprintMetricsClient />);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    // A read-only preview's notice doesn't invite editing.
    expect(screen.getByText("Example data.").parentElement).not.toHaveTextContent(/\bedit\b/i);
    expect(screen.getAllByText(/Sprint 3/).length).toBeGreaterThan(0);
    expect(useWorkspaceStore.getState().sprints).toEqual([]);
    expect(useWorkspaceStore.getState().stories).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("doesn't link the example's sprints to the cockpit, where they don't exist", () => {
    render(<SprintMetricsClient />);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.queryAllByRole("link", { name: /open in the cockpit/ })).toEqual([]);
    expect(screen.queryByText(/Each opens in the cockpit/)).toBeNull();
    expect(screen.getAllByText("Sprint 3").length).toBeGreaterThan(0);
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

describe("the page", () => {
  const run = [1, 2, 3, 4, 5, 6, 7].map((n) => sprint(n, { pointsCompleted: 24 + n }));

  it("says how many more sprints to close before there's a trend", () => {
    useWorkspaceStore.setState({ sprints: run.slice(0, 2) });
    render(<SprintMetricsClient />);
    expect(
      screen.getByText("Close 1 more sprint with its points to see the trend.")
    ).toBeInTheDocument();
  });

  it("switches the window and remembers it", () => {
    useWorkspaceStore.setState({ sprints: run });
    render(<SprintMetricsClient />);
    expect(screen.getByRole("button", { name: "Last 6 sprints" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // On the page and in the export.
    expect(screen.getAllByText(/The last 6 of 7 finished sprints/).length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "All sprints" }));
    expect(screen.getAllByText(/All 7 finished sprints/).length).toBe(2);
    expect(window.localStorage.getItem(WINDOW_KEY)).toBe('"all"');
  });

  it("links every row to the cockpit", () => {
    useWorkspaceStore.setState({ sprints: run.slice(0, 3) });
    render(<SprintMetricsClient />);
    const links = screen.getAllByRole("link", { name: /Sprint 2 \(open in the cockpit\)/ });
    expect(links[0]).toHaveAttribute("href", "/sprint?sprint=s2");
    expect(screen.getByText(/Each opens in the cockpit/)).toBeInTheDocument();
  });

  it("describes Sprint Comparison as it works now", () => {
    useWorkspaceStore.setState({ sprints: run.slice(0, 3) });
    render(<SprintMetricsClient />);
    expect(
      screen.getByText("Six scores per sprint, read from your data, side by side")
    ).toBeInTheDocument();
  });
});

describe("worth checking", () => {
  const migrated = (n: number): SprintSeries => ({ id: `s${n}`, migratedFrom: ["velocity"] });

  it("moves focus to the next check once one is fixed, then to the heading", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint(1), sprint(2)],
      sprintSeries: [migrated(1), migrated(2)],
    });
    render(<SprintMetricsClient />);
    const first = screen.getByRole("button", { name: "Sprint 1 looks right" });
    first.focus();
    fireEvent.click(first);
    expect(screen.queryByRole("button", { name: "Sprint 1 looks right" })).toBeNull();
    // The next check's first control, not the page body.
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Check the details of Sprint 2" })).toHaveFocus()
    );

    const second = screen.getByRole("button", { name: "Sprint 2 looks right" });
    second.focus();
    fireEvent.click(second);
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Worth checking" })).toHaveFocus()
    );
    expect(screen.getByText("Nothing left to check.")).toBeInTheDocument();
  });

  it("doesn't take focus from where the user moved it", async () => {
    useWorkspaceStore.setState({
      sprints: [sprint(1), sprint(2)],
      sprintSeries: [migrated(1), migrated(2)],
    });
    render(<SprintMetricsClient />);
    const window6 = screen.getByRole("button", { name: "Last 6 sprints" });
    window6.focus();
    fireEvent.click(screen.getByRole("button", { name: "Sprint 1 looks right" }));
    await new Promise((r) => setTimeout(r, 10));
    expect(window6).toHaveFocus();
  });

  it("says whether all the checks are shown", () => {
    const six = [1, 2, 3, 4, 5, 6].map((n) => sprint(n));
    useWorkspaceStore.setState({ sprints: six, sprintSeries: six.map((_, i) => migrated(i + 1)) });
    render(<SprintMetricsClient />);
    const toggle = screen.getByRole("button", { name: "Show all 6 sprints to check" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const list = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(list?.tagName).toBe("UL");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });
});

describe("contract", () => {
  const dir = path.resolve(__dirname, "../../src/app/(tools)/sprint-metrics");
  const files = (d: string): string[] =>
    readdirSync(d).flatMap((n) => {
      const p = path.join(d, n);
      return statSync(p).isDirectory() ? files(p) : [p];
    });

  it("reads no raw localStorage and uses no hex colours", () => {
    for (const file of files(dir)) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/\blocalStorage\s*\./);
      expect(src, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?![-\w])/);
      expect(src, file).not.toMatch(/rgba?\(/);
    }
  });
});
