import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isExampleId } from "@/components/tool-frame/example-data";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  CEREMONY_CADENCE_ID,
  KANBAN_BOARD_ID,
  type KanbanCard,
  type Sprint,
  type Story,
  type StoryStatusChange,
} from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import { createRng } from "@/lib/utils/random";
import { addDays } from "@/lib/flow";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import type { WorkingCalendar } from "@/lib/sprints/calendar";
import { todayIso } from "@/lib/sprints/series";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { STORY_STATUS_HISTORY_CAP } from "@/lib/sprints/story-status";
import "@/lib/actions/tools/cumulative-flow";

/**
 * Cumulative Flow, upgraded: generated from the Sprint board's status
 * history or the Flow board's card history (live, through lib/flow), typed
 * snapshots as the fallback with draft-then-save, backdating and one
 * snapshot per date, throughput per elapsed day and a Little's Law lead
 * time from enough days, the control chart and trend test behind Advanced
 * analysis from their sample floors, resets with a confirm and Undo, a new
 * column before Done, an in-memory example, a verdict, a Markdown export,
 * and the agent reading the same numbers.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
// Recharts has nothing to measure in jsdom; the charts' text is tested directly.
vi.mock("@/app/(tools)/cumulative-flow/charts", () => ({
  CumulativeFlowAreaChart: () => null,
  WipControlLineChart: () => null,
}));

import { CFDClient } from "@/app/(tools)/cumulative-flow/cfd-client";
import { migrateCfdState, useCFDStore } from "@/app/(tools)/cumulative-flow/use-cfd-store";
import { DEFAULT_COLUMNS } from "@/app/(tools)/cumulative-flow/constants";
import {
  autoSource,
  boardWipLimit,
  cfdMetrics,
  flowView,
  littlesLawWorking,
  sprintRange,
  sprintView,
  typedView,
  typedWorkflow,
} from "@/app/(tools)/cumulative-flow/view";
import { cfdVerdict } from "@/app/(tools)/cumulative-flow/verdict";
import { cfdToMarkdown } from "@/app/(tools)/cumulative-flow/markdown";
import { buildExample } from "@/app/(tools)/cumulative-flow/example";
import { analyseWip, countsToCome } from "@/app/(tools)/cumulative-flow/analysis";
import { readingGap } from "@/lib/flow/weekly-readings";
import { emptySnapshot, validateSnapshot, wipLimitError } from "@/app/(tools)/cumulative-flow/form";
import { stageColors } from "@/app/(tools)/cumulative-flow/stage-colors";

const TODAY = todayIso();
const day = (n: number) => addDays(TODAY, -n) as string;
const at = (n: number) => new Date(`${day(n)}T12:00:00`).toISOString();

const SPRINT: Sprint = {
  id: "s-1",
  name: "Sprint 7",
  startDate: day(5),
  endDate: day(-8),
  pointsPlanned: 20,
  status: "active",
};

/** A sprint story planned in at the start, with moves as [status, days ago]. */
function story(id: string, moves: [Story["status"], number][], extra: Partial<Story> = {}): Story {
  const history: StoryStatusChange[] = [{ status: "todo", from: "backlog", at: at(5) }];
  let prev: Story["status"] = "todo";
  for (const [status, n] of moves) {
    history.push({ status, from: prev, at: at(n) });
    prev = status;
  }
  const started = moves[0];
  const done = moves.find(([s]) => s === "done");
  return {
    id,
    title: id,
    status: prev,
    sprintId: SPRINT.id,
    statusHistory: history,
    ...(started ? { startedAt: at(started[1]) } : {}),
    ...(done ? { doneAt: at(done[1]) } : {}),
    ...extra,
  };
}

const entry = (id: string, date: string, c: [number, number, number, number]) => ({
  id,
  date,
  counts: { "col-1": c[0], "col-2": c[1], "col-3": c[2], "col-4": c[3] },
});

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <CFDClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const undoLast = () => {
  const opts = toastSpy.mock.calls[toastSpy.mock.calls.length - 1][1];
  act(() => opts.action.onClick());
};

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  resetSelectedSprint();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/");
  useWorkspaceStore.setState({ stories: [], sprints: [], kanbanBoards: [] });
  useCFDStore.setState({ columns: DEFAULT_COLUMNS, entries: [], wipLimit: null, source: null });
});

/* ── Generated from the boards ──────────────────────────────────────── */

describe("from the Sprint board's status history", () => {
  it("charts the sprint day by day from its start to today", () => {
    const v = sprintView(
      [
        story("a", [
          ["in_progress", 4],
          ["review", 2],
          ["done", 1],
        ]),
        story("b", [["in_progress", 3]]),
        story("c", []),
      ],
      SPRINT,
      TODAY
    );
    expect(v.days.map((d) => d.date)).toEqual([day(5), day(4), day(3), day(2), day(1), day(0)]);
    expect(v.days[0].counts).toEqual({ todo: 3, in_progress: 0, review: 0, done: 0 });
    expect(v.days[3].counts).toEqual({ todo: 1, in_progress: 1, review: 1, done: 0 });
    expect(v.days[5].counts).toEqual({ todo: 1, in_progress: 1, review: 0, done: 1 });
    expect(v.approximate).toBe(0);
  });

  it("puts a story on the chart when it was planned in, not before", () => {
    const late = story("late", []);
    // Planned in two days after the start (Sprint Planning's backlog → todo move).
    late.statusHistory = [{ status: "todo", from: "backlog", at: at(3) }];
    const v = sprintView([late], SPRINT, TODAY);
    expect(v.days[0].counts.todo).toBe(0);
    expect(v.days[2].counts.todo).toBe(1);
  });

  it("reads a story still marked backlog as To do, and places a story with no history from its stamps", () => {
    const planned: Story = { id: "p", title: "p", status: "backlog", sprintId: SPRINT.id };
    const stamped: Story = {
      id: "s",
      title: "s",
      status: "done",
      sprintId: SPRINT.id,
      startedAt: at(4),
      doneAt: at(2),
    };
    const v = sprintView([planned, stamped], SPRINT, TODAY);
    const last = v.days[v.days.length - 1].counts;
    expect(last.todo).toBe(1);
    expect(last.done).toBe(1);
    expect(v.days[2].counts.in_progress).toBe(1); // day(3): started, not done yet
    expect(v.approximate).toBe(1);
  });

  it("marks a story whose history hit the cap as approximate", () => {
    const changes: StoryStatusChange[] = [];
    for (let i = 0; i < STORY_STATUS_HISTORY_CAP; i++) {
      // The first kept entry has a `from`: the creation entry was dropped.
      changes.push({
        status: i % 2 ? "review" : "in_progress",
        from: i % 2 ? "in_progress" : "review",
        at: at(5),
      });
    }
    const capped = story("capped", [], {
      status: "in_progress",
      statusHistory: changes,
      startedAt: at(5),
    });
    const v = sprintView([capped], SPRINT, TODAY);
    expect(v.approximate).toBe(1);
  });

  it("charts nothing before the sprint starts, and stops at its end", () => {
    expect(sprintRange({ startDate: day(-2), endDate: day(-15) }, TODAY)).toBeNull();
    expect(sprintRange({ startDate: day(20), endDate: day(7) }, TODAY)).toEqual({
      from: day(20),
      to: day(7),
    });
    expect(sprintView([], SPRINT, TODAY).days).toEqual([]);
  });

  it("leaves example stories out of a real sprint", () => {
    const v = sprintView([story("example-x", [["in_progress", 2]])], SPRINT, TODAY);
    expect(v.itemCount).toBe(0);
  });
});

describe("from the Flow board", () => {
  const board = (cards: KanbanCard[]) => ({ cards });

  it("follows each card's recorded history through Ready and Review", () => {
    const card: KanbanCard = {
      id: "k",
      title: "k",
      column: "done",
      class: "standard",
      createdAt: at(6),
      startedAt: at(4),
      completedAt: at(1),
      history: [
        { column: "ready", from: "backlog", at: at(5) },
        { column: "in_progress", from: "ready", at: at(4) },
        { column: "review", from: "in_progress", at: at(2) },
        { column: "done", from: "review", at: at(1) },
      ],
    };
    const v = flowView(board([card]), TODAY, 30);
    // Clamped to the first card's arrival: no month of zeros.
    expect(v.days[0].date).toBe(day(6));
    const stageOn = (n: number) =>
      Object.entries(v.days.find((d) => d.date === day(n))!.counts).find(([, c]) => c === 1)?.[0];
    expect([6, 5, 4, 2, 1].map(stageOn)).toEqual([
      "backlog",
      "ready",
      "in_progress",
      "review",
      "done",
    ]);
    expect(v.approximate).toBe(0);
  });

  it("rebuilds a card with no history from its stamps, and says so", () => {
    const card: KanbanCard = {
      id: "k",
      title: "k",
      column: "in_progress",
      class: "standard",
      createdAt: at(5),
      startedAt: at(2),
    };
    const v = flowView(board([card]), TODAY, 14);
    expect(v.days[0].counts.backlog).toBe(1);
    expect(v.days[v.days.length - 1].counts.in_progress).toBe(1);
    expect(v.approximate).toBe(1);
  });

  it("limits the range to the days asked for", () => {
    const card: KanbanCard = {
      id: "k",
      title: "k",
      column: "backlog",
      class: "standard",
      createdAt: at(100),
    };
    expect(flowView(board([card]), TODAY, 14).days).toHaveLength(14);
    expect(flowView(board([]), TODAY, 14).days).toEqual([]);
  });

  it("sums the board's In progress and Review limits only when both are set", () => {
    expect(
      boardWipLimit({ wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 } })
    ).toBe(5);
    expect(
      boardWipLimit({ wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 0, done: 0 } })
    ).toBeNull();
    expect(boardWipLimit(undefined)).toBeNull();
  });
});

/* ── The numbers ────────────────────────────────────────────────────── */

describe("throughput and Little's Law", () => {
  it("divides by the elapsed days between uneven typed snapshots", () => {
    const v = typedView(DEFAULT_COLUMNS, [
      entry("a", "2026-10-01", [10, 3, 0, 0]),
      entry("b", "2026-10-02", [9, 3, 0, 1]),
      entry("c", "2026-10-30", [0, 3, 0, 29]),
    ]);
    const m = cfdMetrics(v);
    // 29 finished over 29 elapsed days, not 2 snapshots.
    expect(m.throughputPerDay).toBe(1);
    expect(m.littles?.avgWip).toBe(3);
    // 3 ÷ 1, plus the day end-of-day WIP misses (a same-day item is 1 day).
    expect(m.littles?.leadTimeDays).toBe(4);
    // Audit V3 T017: the figure shows what it is made of, the added day too.
    const working =
      "3 in progress on average ÷ (29 finished in 29 days), + 1 day: a same-day item counts as 1";
    expect(littlesLawWorking(m.littles!)).toBe(working);
    expect(cfdToMarkdown(v, m, { today: "2026-10-30", wipLimit: null })).toContain(
      `- Lead time (Little's Law): ≈ 4 days (${working})`
    );
  });

  it("gives working that adds up to the figure when few items finish", () => {
    // Review of T017: a rate rounded to 0.03 a day read 3 ÷ 0.03 + 1 = 101
    // beside a figure of 88.
    const v = typedView(DEFAULT_COLUMNS, [
      entry("a", "2026-10-01", [5, 3, 0, 0]),
      entry("b", "2026-10-15", [5, 3, 0, 0]),
      entry("c", "2026-10-30", [4, 3, 0, 1]),
    ]);
    const m = cfdMetrics(v);
    expect(m.littles?.leadTimeDays).toBe(88);
    const working =
      "3 in progress on average ÷ (1 finished in 29 days), + 1 day: a same-day item counts as 1";
    expect(littlesLawWorking(m.littles!)).toBe(working);
    expect(cfdToMarkdown(v, m, { today: "2026-10-30", wipLimit: null })).toContain(
      `- Lead time (Little's Law): ≈ 88 days (${working})`
    );
  });

  it("reads Little's Law on the cycle-time day rule: same-day work is ≈ 1 day", async () => {
    // One story started and finished each day, nothing left in progress overnight.
    const stories = [4, 3, 2, 1, 0].map((n) =>
      story(`s${n}`, [
        ["in_progress", n],
        ["done", n],
      ])
    );
    const m = cfdMetrics(sprintView(stories, SPRINT, TODAY));
    expect(m.littles?.avgWip).toBe(0);
    expect(m.littles?.leadTimeDays).toBe(1);
    // The measured cycle time beside it agrees.
    expect(m.measured?.average).toBe(1);
    useWorkspaceStore.setState({ sprints: [SPRINT], stories });
    const agent = (await registry.get("tool.cumulative_flow.list_state")!.handler({}, ctx)) as {
      littlesLawDays: number | null;
      measuredCycleTime: { averageDays: number | null };
    };
    expect(agent.littlesLawDays).toBe(1);
    expect(agent.measuredCycleTime.averageDays).toBe(1);
    // The tile shows the working beside the measured cycle time.
    renderPage();
    const tile = screen.getByText("Lead time (Little's Law)").parentElement!;
    expect(tile).toHaveTextContent(littlesLawWorking(m.littles!));
    // One day reads "1 day" on the tile, beside it and in the export.
    expect(tile).toHaveTextContent(/≈ 1\s?day(?!s)/);
    expect(tile).toHaveTextContent(/Measured: 1 day over 5 finished/);
    const md = cfdToMarkdown(sprintView(stories, SPRINT, TODAY), m, {
      today: TODAY,
      wipLimit: null,
    });
    expect(md).toContain("- Lead time (Little's Law): ≈ 1 day (");
    expect(md).toContain("- Measured cycle time of the 5 finished: 1 day on average");
    expect(md).not.toMatch(/\b1 days\b/);
  });

  it("quotes nothing below MIN_SAMPLE.average points, and no lead time without throughput", () => {
    const two = cfdMetrics(
      typedView(DEFAULT_COLUMNS, [
        entry("a", "2026-10-01", [1, 1, 0, 0]),
        entry("b", "2026-10-02", [1, 1, 0, 1]),
      ])
    );
    expect(two.enough).toBe(false);
    expect(two.throughputPerDay).toBeNull();
    expect(two.littles).toBeNull();
    const flat = cfdMetrics(
      typedView(DEFAULT_COLUMNS, [
        entry("a", "2026-10-01", [1, 2, 0, 3]),
        entry("b", "2026-10-02", [1, 2, 0, 3]),
        entry("c", "2026-10-03", [1, 2, 0, 3]),
      ])
    );
    expect(flat.throughputPerDay).toBe(0);
    expect(flat.littles).toBeNull();
  });

  it("flags a Done count that goes down", () => {
    const m = cfdMetrics(
      typedView(DEFAULT_COLUMNS, [
        entry("a", "2026-10-04", [1, 1, 0, 14]),
        entry("b", "2026-10-05", [1, 1, 0, 12]),
      ])
    );
    expect(m.doneDrops).toEqual([{ date: "2026-10-05", from: 14, to: 12 }]);
  });

  it("reads WIP as — without a middle column", () => {
    const two = [DEFAULT_COLUMNS[0], DEFAULT_COLUMNS[3]];
    const m = cfdMetrics(typedView(two, [entry("a", "2026-10-01", [1, 0, 0, 2])]));
    expect(m.latest?.wip).toBeNull();
    expect(m.wipSeries).toEqual([]);
  });

  it("measures the board's finished items as a cross-check", () => {
    const stories = [
      story("a", [
        ["in_progress", 5],
        ["done", 4],
      ]),
      story("b", [
        ["in_progress", 5],
        ["done", 3],
      ]),
      story("c", [
        ["in_progress", 4],
        ["done", 2],
      ]),
    ];
    const m = cfdMetrics(sprintView(stories, SPRINT, TODAY));
    expect(m.measured?.count).toBe(3);
    // 2, 3 and 3 days, start and finish both counted.
    expect(m.measured?.average).toBeCloseTo(8 / 3);
  });

  it("gates the control chart and the trend by weekly counts", () => {
    const series = (weeks: number) =>
      Array.from({ length: weeks }, (_, i) => ({ date: day(7 * (weeks - i)), value: 4 + (i % 2) }));
    expect(analyseWip(series(7)).limits).toBeNull();
    expect(analyseWip(series(5)).trend).toBeNull();
    expect(analyseWip(series(6)).trend).not.toBeNull();
    expect(analyseWip(series(8)).limits).not.toBeNull();
  });

  it("reads one count a week from a daily series, the last one included", () => {
    const daily = Array.from({ length: 30 }, (_, i) => ({ date: day(30 - i), value: i }));
    const a = analyseWip(daily);
    expect(a.readings.map((r) => r.value)).toEqual([1, 8, 15, 22, 29]);
    // Thirty daily counts are five weeks of evidence: too few for a trend.
    expect(a.trend).toBeNull();
    expect(a.signals).toEqual([]);
  });
});

describe("counts that don't hold the same items twice", () => {
  it("leaves about twice the time an item stays between two of them, in whole weeks", () => {
    expect([null, 0, 1, 5, 6, 8.4, 14, 17].map(readingGap)).toEqual([7, 7, 7, 7, 14, 14, 28, 35]);
    const weekly = Array.from({ length: 16 }, (_, i) => ({ date: day(7 * (15 - i)), value: i }));
    const a = analyseWip(weekly, 8.4);
    expect(a.weeksApart).toBe(2);
    expect(a.readings.map((r) => r.value)).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(analyseWip(weekly).readings).toHaveLength(16);
  });

  it("rarely says an even board changed when items stay eight days", () => {
    const rng = createRng("even-boards");
    const poisson = () => {
      let k = 0;
      for (let p = rng(); p > Math.exp(-1); p *= rng()) k++;
      return k;
    };
    /** Half a year of days: about one item starts a day and stays 8 days, give or take. */
    const board = () => {
      const wip = Array<number>(240).fill(0);
      for (let d = 0; d < wip.length; d++)
        for (let k = poisson(); k > 0; k--) {
          const stay = Math.max(1, Math.round(16 * rng()));
          for (let e = d; e < Math.min(wip.length, d + stay); e++) wip[e]++;
        }
      return wip.slice(58).map((value, i) => ({ date: day(181 - i), value }));
    };
    const boards = Array.from({ length: 120 }, board);
    const changed = (stays?: number) =>
      boards.filter((b) => analyseWip(b, stays).shifts.length > 0).length / boards.length;
    expect(changed()).toBeGreaterThan(0.15);
    expect(changed(8.4)).toBeLessThan(0.1);
  });
});

describe("the counts a statistic still misses", () => {
  const what = "the limits";
  const need = "changePoint" as const;
  const typed = { source: "typed" as const, need, what, have: 3, weeksApart: 1, days: 0 };
  const flow = { ...typed, source: "flow" as const };

  it("are logged by hand on a typed board", () => {
    expect(countsToCome(typed)).toEqual({ have: 3, action: "Log" });
  });

  it("never come in a sprint too short for them", () => {
    const sprint = { ...typed, source: "sprint" as const, have: 2 };
    // Two weeks hold two weekly counts: "Wait 6 more" was for a sprint long over.
    expect(countsToCome({ ...sprint, days: 14 })).toEqual({
      have: 2,
      instead: "This sprint is too short to see the limits: that takes 8 weekly counts.",
    });
    // 50 days are the first to hold eight.
    expect(countsToCome({ ...sprint, days: 49 }).instead).toBeDefined();
    expect(countsToCome({ ...sprint, days: 50 })).toEqual({ have: 2, action: "Wait for" });
  });

  it("are behind a longer range when the board is old enough", () => {
    expect(countsToCome({ ...flow, have: 5, days: 60 })).toEqual({
      have: 5,
      instead: "Pick 90 days above to see the limits: that takes 8 weekly counts.",
    });
    // Two weeks apart they span 99 days, past the longest range there was.
    const apart = { ...flow, have: 7, weeksApart: 2 };
    expect(countsToCome({ ...apart, days: 200 }).instead).toBe(
      "Pick 180 days above to see the limits: that takes 8 counts 2 weeks apart."
    );
    expect(countsToCome({ ...apart, weeksApart: 4, days: 400 }).instead).toBe(
      "Pick 1 year above to see the limits: that takes 8 counts 4 weeks apart."
    );
    expect(countsToCome({ ...apart, weeksApart: 8, days: 600 }).instead).toBe(
      "Items stay too long here to see the limits: that takes 8 counts 8 weeks apart, more than a year."
    );
    // The trend takes six.
    expect(countsToCome({ ...apart, need: "trend", days: 200 }).instead).toMatch(
      /^Pick 90 days above .* 6 counts 2 weeks apart\.$/
    );
  });

  it("come with time on a younger board, counted over all its days", () => {
    // 80 days hold six counts two weeks apart, whatever range is on screen.
    expect(countsToCome({ ...flow, have: 3, weeksApart: 2, days: 80 })).toEqual({
      have: 6,
      action: "Wait for",
    });
    expect(countsToCome({ ...flow, have: 0, days: 0 })).toEqual({ have: 0, action: "Wait for" });
  });

  it("show on the page once the range it names is picked", () => {
    // A card a day for 200 days, each a week in progress.
    const cards = Array.from({ length: 200 }, (_, i): KanbanCard => {
      const ago = 200 - i;
      const over = ago > 7;
      return {
        id: `k${i}`,
        title: `k${i}`,
        column: over ? "done" : "in_progress",
        class: "standard",
        createdAt: at(ago),
        startedAt: at(ago),
        ...(over ? { completedAt: at(ago - 7) } : {}),
      };
    });
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          cards,
          wipLimits: { backlog: 0, ready: 5, in_progress: 12, review: 2, done: 0 },
        },
      ],
    });
    renderPage();
    const advanced = within(
      screen.getByText(/Advanced analysis: WIP control chart and trend/).closest("details")!
    );
    expect(
      within(screen.getByRole("group", { name: "Last" }))
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual(["14 days", "30 days", "90 days", "180 days", "1 year"]);
    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    // It said "Wait 1 more", day after day.
    expect(
      advanced.getByText(
        "Pick 180 days above to see WIP control limits and lasting changes: that takes 8 counts 2 weeks apart."
      )
    ).toBeInTheDocument();
    expect(advanced.getByText(/^No clear trend in WIP/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "180 days" }));
    expect(advanced.queryByText(/to see WIP control limits/)).toBeNull();
    expect(advanced.getByText(/these read one count every 2 weeks/)).toBeInTheDocument();
  });
});

describe("the verdict", () => {
  it("names a widening band first", () => {
    const { sprint, stories } = buildExample(TODAY);
    const v = sprintView(stories, sprint, TODAY, { includeExamples: true });
    expect(cfdVerdict(v, cfdMetrics(v))).toBe(
      "Review grew from 1 to 4 stories over 8 days while 4 were finished: finish reviews before starting more."
    );
  });

  /** Snapshots of To Do, In Progress, Review and Done, a day apart. */
  const typed = (...rows: [number, number, number, number][]) =>
    typedView(
      DEFAULT_COLUMNS,
      rows.map((c, i) => entry(`d${i}`, `2026-10-${String(i + 1).padStart(2, "0")}`, c))
    );
  const says = (v: ReturnType<typeof typedView>) => cfdVerdict(v, cfdMetrics(v));

  it("doesn't call the start of a sprint a pile-up", () => {
    // Four items pulled into an empty stage. It used to read "In Progress grew
    // from 0 to 4 items over 4 snapshots ... finish what's in progress before
    // starting more", every morning of the first week.
    const start = typed([20, 0, 0, 0], [18, 2, 0, 0], [16, 4, 0, 0], [15, 4, 0, 1]);
    expect(says(start)).toMatch(/^About 0\.33 items finished a day/);
  });

  it("still names a stage that keeps filling after the start", () => {
    // Weekly counts: 12 items started, 2 finished. Any climb from nothing was let off.
    expect(says(typed([20, 0, 0, 0], [12, 7, 0, 1], [6, 12, 0, 2]))).toBe(
      "In Progress grew from 7 to 12 items over 2 snapshots while 1 was finished: finish what's in progress before starting more."
    );
  });

  it("names a band that outgrows where it stood, by half as much again and 3 items", () => {
    const grew = (from: number, to: number) =>
      says(typed([20, 5, from, 0], [19, 5, from, 1], [18, 5, to, 2], [17, 5, to, 3]));
    expect(grew(2, 6)).toBe(
      "In Review grew from 2 to 6 items over 4 snapshots while 3 were finished: finish reviews before starting more."
    );
    expect(grew(2, 5)).toMatch(/^In Review grew from 2 to 5/);
    expect(grew(8, 12)).toMatch(/^In Review grew from 8 to 12/);
    // A review or two more than last week is how a small team works.
    expect(grew(1, 3)).toMatch(/^About 1 items finished a day/);
    expect(grew(8, 11)).toMatch(/^About 1 items finished a day/);
    // Reviews that queue up from none are a pile-up too, from the fourth.
    expect(grew(0, 4)).toMatch(/^In Review grew from 0 to 4/);
    expect(grew(0, 3)).toMatch(/^About 1 items finished a day/);
  });

  describe("on a board, a stall is counted in the team's working days", () => {
    // Monday 5 October 2026 to Monday the 19th.
    const sprint: Sprint = { ...SPRINT, startDate: "2026-10-05", endDate: "2026-10-19" };
    const on = (date: string) => new Date(`${date}T12:00:00`).toISOString();
    const moved = (id: string, started: string, done?: string): Story => ({
      id,
      title: id,
      status: done ? "done" : "in_progress",
      sprintId: sprint.id,
      statusHistory: [
        { status: "todo", from: "backlog", at: on("2026-10-05") },
        { status: "in_progress", from: "todo", at: on(started) },
        ...(done ? [{ status: "done" as const, from: "in_progress" as const, at: on(done) }] : []),
      ],
      startedAt: on(started),
      ...(done ? { doneAt: on(done) } : {}),
    });
    const read = (stories: Story[], today: string, calendar?: WorkingCalendar) => {
      const v = sprintView(stories, sprint, today);
      return cfdVerdict(v, cfdMetrics(v), { today, calendar });
    };
    it("reads the start of a sprint from its first two working days", () => {
      const started = (...days: string[]) => days.map((d, i) => moved(`s${i}`, d));
      const mon = "2026-10-05";
      const tue = "2026-10-06";
      // One person starts on Monday, the other three on Tuesday, a story each. It read
      // "In progress grew from 1 to 4 stories … finish what's in progress before starting more".
      expect(read(started(mon, tue, tue, tue), "2026-10-07")).not.toMatch(/grew/);
      expect(read(started(tue, tue, tue, tue), "2026-10-07")).not.toMatch(/grew/);
      // Nobody before Wednesday: the same.
      const wed = started("2026-10-07", "2026-10-07", "2026-10-07", "2026-10-07");
      expect(read(wed, "2026-10-08")).not.toMatch(/grew/);
      // Six on Tuesday and four more on Wednesday is a pile-up, and said that evening.
      const pile = [...Array<string>(6).fill(tue), ...Array<string>(4).fill("2026-10-07")];
      expect(read(started(...pile), "2026-10-07")).toBe(
        "In progress grew from 6 to 10 stories over 2 days while 0 were finished: finish what's in progress before starting more."
      );
      // A holiday isn't one of the two days: Tuesday off, the rest start on Wednesday.
      const off = { workingDays: [1, 2, 3, 4, 5], holidays: [tue] };
      const late = started(mon, "2026-10-07", "2026-10-07", "2026-10-07");
      expect(read(late, "2026-10-08", off)).not.toMatch(/grew/);
      expect(read(late, "2026-10-08")).toMatch(/^In progress grew from 1 to 4/);
    });

    // One story finished each day, Tuesday to Friday, and two in progress.
    const steady = [
      moved("a", "2026-10-05", "2026-10-06"),
      moved("b", "2026-10-05", "2026-10-07"),
      moved("c", "2026-10-06", "2026-10-08"),
      moved("d", "2026-10-07", "2026-10-09"),
      moved("e", "2026-10-08"),
      moved("f", "2026-10-09"),
    ];

    it("doesn't call the weekend a stall on Monday", () => {
      // It read "Nothing was finished in the last 3 days while 2 stories are in progress".
      expect(read(steady, "2026-10-12")).toMatch(/^About 0\.57 stories finished a day/);
    });

    it("leaves today out until it ends, and says how long it has been", () => {
      // Nothing finished on Monday, Tuesday or Wednesday.
      expect(read(steady, "2026-10-14")).not.toMatch(/Nothing was finished/);
      expect(read(steady, "2026-10-15")).toBe(
        "Nothing was finished in the last 3 working days while 2 stories are in progress: swarm on the oldest before starting more."
      );
      expect(read(steady, "2026-10-16")).toMatch(
        /^Nothing was finished in the last 4 working days/
      );
      // One finished today ends it.
      const finished = steady.map((s) =>
        s.id === "e" ? moved("e", "2026-10-08", "2026-10-15") : s
      );
      expect(read(finished, "2026-10-15")).not.toMatch(/Nothing was finished/);
    });

    it("is read by the page and its export in the team's own week, up to yesterday", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        // Wednesday morning: Monday and Tuesday are over, today isn't.
        vi.setSystemTime(new Date("2026-10-14T09:00:00"));
        useWorkspaceStore.setState({ sprints: [sprint], stories: steady, ceremonyCadences: [] });
        const { unmount } = renderPage();
        expect(screen.queryByText(/Nothing was finished/)).not.toBeInTheDocument();
        expect(screen.getByTestId("export-markdown")).not.toHaveTextContent(/Nothing was finished/);
        unmount();
        // Sunday to Thursday, Sunday is one of them.
        useWorkspaceStore.setState({
          ceremonyCadences: [
            { id: CEREMONY_CADENCE_ID, ...DEFAULT_CADENCE, workingDays: [0, 1, 2, 3, 4] },
          ],
        });
        renderPage();
        const stall = /Nothing was finished in the last 3 working days while 2 stories/;
        expect(screen.getByText(stall, { selector: "p" })).toBeInTheDocument();
        expect(screen.getByTestId("export-markdown")).toHaveTextContent(stall);
      } finally {
        vi.useRealTimers();
        useWorkspaceStore.setState({ ceremonyCadences: [] });
      }
    });

    it("goes by the team's own week and holidays", () => {
      const sundayToThursday = { workingDays: [0, 1, 2, 3, 4], holidays: [] };
      // Sunday, Monday and Tuesday are behind them on Wednesday.
      expect(read(steady, "2026-10-14", sundayToThursday)).toMatch(
        /^Nothing was finished in the last 3 working days/
      );
      const holiday = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-10-13"] };
      expect(read(steady, "2026-10-15", holiday)).not.toMatch(/Nothing was finished/);
    });
  });

  it("calls a stall, steady flow, and too few days", () => {
    const stall = typedView(DEFAULT_COLUMNS, [
      entry("a", "2026-10-01", [5, 3, 0, 2]),
      entry("b", "2026-10-02", [5, 3, 0, 2]),
      entry("c", "2026-10-03", [5, 3, 0, 2]),
      entry("d", "2026-10-04", [5, 3, 0, 2]),
    ]);
    expect(cfdVerdict(stall, cfdMetrics(stall))).toBe(
      "Nothing was finished in the last 3 snapshots while 3 items are in progress: swarm on the oldest before starting more."
    );
    const steady = typedView(DEFAULT_COLUMNS, [
      entry("a", "2026-10-01", [5, 2, 0, 0]),
      entry("b", "2026-10-02", [5, 2, 0, 1]),
      entry("c", "2026-10-03", [5, 2, 0, 2]),
    ]);
    expect(cfdVerdict(steady, cfdMetrics(steady))).toBe(
      "About 1 items finished a day; at that pace an item takes ≈ 3 days from start to done (Little's Law)."
    );
    const short = typedView(DEFAULT_COLUMNS, [entry("a", "2026-10-01", [5, 2, 0, 0])]);
    expect(cfdVerdict(short, cfdMetrics(short))).toBe(
      "Only 1 snapshot so far: throughput and lead time show from 3 snapshots."
    );
    const none = sprintView([], SPRINT, TODAY);
    expect(cfdVerdict(none, cfdMetrics(none))).toBe("No stories on this sprint's board yet.");
  });
});

/* ── Typed snapshots ────────────────────────────────────────────────── */

describe("typed snapshots", () => {
  it("validates a snapshot: a date, not in the future, not taken, and every count typed", () => {
    const entries = [entry("a", "2026-10-01", [1, 1, 1, 1])];
    const blank = validateSnapshot(emptySnapshot(), DEFAULT_COLUMNS, entries, TODAY);
    expect(blank.ok).toBe(false);
    if (!blank.ok) expect(Object.keys(blank.errors)).toHaveLength(5);
    const taken = validateSnapshot(
      {
        date: "2026-10-01",
        counts: { "col-1": "1", "col-2": "0", "col-3": "0", "col-4": "2" },
        note: "",
      },
      DEFAULT_COLUMNS,
      entries,
      TODAY
    );
    expect(!taken.ok && taken.errors.date).toMatch(/already exists/);
    const future = validateSnapshot({ ...emptySnapshot(day(-1)) }, DEFAULT_COLUMNS, [], TODAY);
    expect(!future.ok && future.errors.date).toMatch(/hasn't happened/);
    const fraction = validateSnapshot(
      {
        date: day(3),
        counts: { "col-1": "1.5", "col-2": "0", "col-3": "0", "col-4": "2" },
        note: "",
      },
      DEFAULT_COLUMNS,
      [],
      TODAY
    );
    expect(!fraction.ok && fraction.errors["count:col-1"]).toMatch(/whole number/);
    // Backdated, zero is a count, and a note is kept.
    const ok = validateSnapshot(
      {
        date: day(3),
        counts: { "col-1": "4", "col-2": "0", "col-3": "1", "col-4": "2" },
        note: " standup ",
      },
      DEFAULT_COLUMNS,
      [],
      TODAY
    );
    expect(ok).toEqual({
      ok: true,
      values: {
        date: day(3),
        counts: { "col-1": 4, "col-2": 0, "col-3": 1, "col-4": 2 },
        description: "standup",
      },
    });
  });

  it("adds a snapshot from the form only once it's valid, backdated", () => {
    useCFDStore.setState({ source: "typed" });
    renderPage();
    const form = screen.getByRole("button", { name: "Add snapshot" }).closest("form")!;
    fireEvent.click(screen.getByRole("button", { name: "Add snapshot" }));
    expect(useCFDStore.getState().entries).toEqual([]);
    expect(within(form).getByText("Enter a count for Done.")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText(/^Date/), { target: { value: day(2) } });
    for (const [label, v] of [
      ["To Do", "5"],
      ["In Progress", "2"],
      ["In Review", "1"],
      ["Done", "3"],
    ]) {
      fireEvent.change(within(form).getByLabelText(new RegExp(`^${label}`)), {
        target: { value: v },
      });
    }
    fireEvent.click(screen.getByRole("button", { name: "Add snapshot" }));
    expect(useCFDStore.getState().entries).toEqual([
      expect.objectContaining({
        date: day(2),
        counts: { "col-1": 5, "col-2": 2, "col-3": 1, "col-4": 3 },
      }),
    ]);
    expect(logs.map((l) => l.action)).toContain("snapshot_logged");
  });

  it("refuses a second snapshot for one date, on add and on a date edit", () => {
    const s = useCFDStore.getState();
    expect(s.addEntry({ date: "2026-10-01", counts: { "col-1": 1 } })).toBe(true);
    expect(useCFDStore.getState().addEntry({ date: "2026-10-01", counts: {} })).toBe(false);
    useCFDStore.getState().addEntry({ date: "2026-10-02", counts: {} });
    const second = useCFDStore.getState().entries[1];
    expect(useCFDStore.getState().updateEntry(second.id, { date: "2026-10-01" })).toBe(false);
    expect(useCFDStore.getState().entries[1].date).toBe("2026-10-02");
  });

  it("never writes 0 for a cleared count, and refuses a taken date inline", () => {
    useCFDStore.setState({
      source: "typed",
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
    });
    renderPage();
    const count = screen.getAllByLabelText("Done on 2026-10-02")[0];
    fireEvent.change(count, { target: { value: "" } });
    fireEvent.blur(count);
    expect(useCFDStore.getState().entries[1].counts["col-4"]).toBe(4);
    expect(screen.getAllByText("Enter a count for Done.").length).toBeGreaterThan(0);
    const date = screen.getAllByLabelText("Date of the snapshot from 2026-10-02")[0];
    fireEvent.change(date, { target: { value: "2026-10-01" } });
    fireEvent.blur(date);
    expect(useCFDStore.getState().entries[1].date).toBe("2026-10-02");
    expect(screen.getAllByText(/A snapshot for this date already exists/).length).toBeGreaterThan(
      0
    );
  });

  it("deletes a snapshot with Undo", () => {
    useCFDStore.setState({ source: "typed", entries: [entry("a", "2026-10-01", [5, 2, 1, 3])] });
    renderPage();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete the snapshot from 2026-10-01" })[0]
    );
    expect(useCFDStore.getState().entries).toEqual([]);
    undoLast();
    expect(useCFDStore.getState().entries.map((e) => e.id)).toEqual(["a"]);
  });

  it("won't Undo a delete into a date that has had a snapshot since", () => {
    useCFDStore.setState({
      source: "typed",
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
    });
    renderPage();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete the snapshot from 2026-10-01" })[0]
    );
    const undo = toastSpy.mock.calls[toastSpy.mock.calls.length - 1][1];
    act(() => {
      useCFDStore.getState().addEntry({ date: "2026-10-01", counts: { "col-4": 9 } });
    });
    act(() => undo.action.onClick());
    const dates = useCFDStore.getState().entries.map((e) => e.date);
    expect(dates.filter((d) => d === "2026-10-01")).toHaveLength(1);
    expect(useCFDStore.getState().entries.find((e) => e.id === "a")).toBeUndefined();
    expect(toastSpy).toHaveBeenLastCalledWith(
      "Kept the snapshot typed for 2026-10-01 since: one date has one snapshot.",
      { kind: "warning" }
    );
    // Without a clash it goes back in its place, and a second restore is a no-op.
    const z = entry("z", "2026-10-09", [1, 1, 1, 1]);
    act(() => {
      expect(useCFDStore.getState().restoreEntry(z, 0)).toBe(true);
      expect(useCFDStore.getState().restoreEntry(z, 0)).toBe(true);
    });
    expect(useCFDStore.getState().entries.filter((e) => e.id === "z")).toHaveLength(1);
    expect(useCFDStore.getState().entries[0].id).toBe("z");
  });

  it("keeps a row in place while its date is edited, with a Re-sort chip", () => {
    useCFDStore.setState({
      source: "typed",
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
    });
    renderPage();
    const date = screen.getAllByLabelText("Date of the snapshot from 2026-10-01")[0];
    fireEvent.change(date, { target: { value: "2026-10-03" } });
    fireEvent.blur(date);
    expect(useCFDStore.getState().entries.find((e) => e.id === "a")?.date).toBe("2026-10-03");
    // Still the first row, so Tab goes on into its own counts.
    const firstRow = () =>
      screen.getAllByLabelText(/^Date of the snapshot from/)[0].getAttribute("aria-label");
    expect(firstRow()).toBe("Date of the snapshot from 2026-10-03");
    expect(screen.getByText(/Dates changed since the last sort/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-sort" }));
    expect(firstRow()).toBe("Date of the snapshot from 2026-10-02");
  });

  it("moves focus to the next snapshot after a delete, then to the form", async () => {
    useCFDStore.setState({
      source: "typed",
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
    });
    renderPage();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete the snapshot from 2026-10-01" })[0]
    );
    await waitFor(() =>
      expect(
        screen.getAllByRole("button", { name: "Delete the snapshot from 2026-10-02" })[0]
      ).toHaveFocus()
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Delete the snapshot from 2026-10-02" })[0]
    );
    const form = screen.getByRole("button", { name: "Add snapshot" }).closest("form")!;
    await waitFor(() => expect(within(form).getByLabelText(/^Date/)).toHaveFocus());
  });

  it("asks for a middle column only when there's none to count WIP in", () => {
    useCFDStore.setState({ source: "typed" });
    const { unmount } = renderPage();
    const tile = () => screen.getByText("Work in progress").parentElement!;
    // The default columns have two in progress: nothing typed yet is all that's missing.
    expect(tile()).not.toHaveTextContent("add a middle column");
    unmount();
    useCFDStore.setState({
      source: "typed",
      columns: [DEFAULT_COLUMNS[0], DEFAULT_COLUMNS[3]],
      entries: [entry("a", "2026-10-01", [1, 0, 0, 2])],
    });
    renderPage();
    expect(tile()).toHaveTextContent("add a middle column");
  });

  it("clears the snapshots after a confirm, keeps the columns, and undoes", () => {
    const renamed = DEFAULT_COLUMNS.map((c, i) => (i === 0 ? { ...c, name: "Queue" } : c));
    useCFDStore.setState({
      source: "typed",
      columns: renamed,
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3])],
      wipLimit: 4,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear snapshots" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Clear snapshots" })
    );
    expect(useCFDStore.getState().entries).toEqual([]);
    expect(useCFDStore.getState().wipLimit).toBeNull();
    expect(useCFDStore.getState().columns[0].name).toBe("Queue");
    expect(logs.map((l) => l.action)).toContain("cfd_reset");
    undoLast();
    expect(useCFDStore.getState().entries).toHaveLength(1);
    expect(useCFDStore.getState().wipLimit).toBe(4);
  });

  it("refuses a WIP limit the store would drop, instead of saying it is set", () => {
    // The store keeps a limit up to 100,000: past it the page said "set" and showed none.
    expect(wipLimitError("100000")).toBeNull();
    expect(wipLimitError("100001")).toBe("The limit can't be more than 100,000.");
    expect(wipLimitError("0")).toMatch(/whole number from 1/);
    expect(wipLimitError("2.5")).toMatch(/whole number from 1/);
    expect(wipLimitError("")).toMatch(/whole number from 1/);
  });

  it("words one snapshot and a limit of 1 as one", () => {
    useCFDStore.setState({
      source: "typed",
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3])],
      wipLimit: 1,
    });
    renderPage();
    expect(screen.getByText(/^WIP limit set at 1 item —/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear snapshots" }));
    expect(
      within(screen.getByRole("dialog")).getByText(/^The one snapshot and the WIP limit go;/)
    ).toBeInTheDocument();
  });

  it("keeps a snapshot and a column name typed since when the clear is undone", () => {
    useCFDStore.setState({
      source: "typed",
      columns: DEFAULT_COLUMNS,
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
      wipLimit: 4,
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear snapshots" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Clear snapshots" })
    );
    act(() => {
      useCFDStore.getState().renameColumn(DEFAULT_COLUMNS[0].id, "Queue");
      useCFDStore.setState({ entries: [entry("c", "2026-10-02", [1, 1, 1, 1])] });
    });
    undoLast();
    expect(useCFDStore.getState().columns[0].name).toBe("Queue");
    // One date has one snapshot: the one typed since stays.
    expect(useCFDStore.getState().entries.map((e) => e.id)).toEqual(["a", "c"]);
    expect(useCFDStore.getState().wipLimit).toBe(4);
  });

  it("says which dates kept the snapshot typed since when the clear is undone", () => {
    const clearThen = (since: Partial<ReturnType<typeof useCFDStore.getState>>) => {
      useCFDStore.setState({
        source: "typed",
        columns: DEFAULT_COLUMNS,
        entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
        wipLimit: 4,
      });
      const { unmount } = renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Clear snapshots" }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Clear snapshots" })
      );
      const undo = toastSpy.mock.calls.at(-1)![1].action.onClick as () => void;
      act(() => useCFDStore.setState(since));
      toastSpy.mockClear();
      act(() => undo());
      unmount();
      return toastSpy.mock.calls.map((c) => c[0]);
    };
    expect(clearThen({ entries: [entry("c", "2026-10-02", [1, 1, 1, 1])] })).toEqual([
      "Kept the snapshot typed for 2026-10-02 since: one date has one snapshot.",
    ]);
    expect(useCFDStore.getState().entries.map((e) => e.id)).toEqual(["a", "c"]);
    expect(
      clearThen({
        entries: [entry("c", "2026-10-01", [1, 1, 1, 1]), entry("d", "2026-10-02", [1, 1, 1, 1])],
      })
    ).toEqual(["Kept the snapshots typed for 2 dates since: one date has one snapshot."]);
    expect(clearThen({ entries: [], wipLimit: 6 })).toEqual(["Kept the WIP limit set since."]);
    expect(useCFDStore.getState().wipLimit).toBe(6);
    // Nothing in the way: everything is back, and there is nothing to say.
    expect(
      clearThen({ entries: [entry("e", "2026-10-03", [1, 1, 1, 1])], wipLimit: null })
    ).toEqual([]);
    expect(useCFDStore.getState().entries).toHaveLength(3);
  });

  it("brings each clear's own snapshots back when they were cleared twice", () => {
    useCFDStore.setState({
      source: "typed",
      columns: DEFAULT_COLUMNS,
      entries: [entry("a", "2026-10-01", [5, 2, 1, 3]), entry("b", "2026-10-02", [4, 2, 1, 4])],
    });
    renderPage();
    const clear = () => {
      fireEvent.click(screen.getByRole("button", { name: "Clear snapshots" }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Clear snapshots" })
      );
      const toast = toastSpy.mock.calls[toastSpy.mock.calls.length - 1];
      return (toast[1] as { action: { onClick: () => void } }).action.onClick;
    };
    const undoFirst = clear();
    act(() => useCFDStore.setState({ entries: [entry("c", "2026-10-03", [1, 1, 1, 1])] }));
    const undoSecond = clear();
    act(() => undoFirst());
    expect(useCFDStore.getState().entries.map((e) => e.id)).toEqual(["a", "b"]);
    act(() => undoSecond());
    expect(
      useCFDStore
        .getState()
        .entries.map((e) => e.id)
        .sort()
    ).toEqual(["a", "b", "c"]);
  });

  it("adds a column before Done, and a removed column comes back with its counts", async () => {
    useCFDStore.setState({ source: "typed", entries: [entry("a", "2026-10-01", [5, 2, 1, 3])] });
    renderPage();
    fireEvent.change(screen.getByLabelText(/^New column/), { target: { value: "Blocked" } });
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    const names = () => useCFDStore.getState().columns.map((c) => c.name);
    expect(names()).toEqual(["To Do", "In Progress", "In Review", "Blocked", "Done"]);
    // Done is still the done stage.
    expect(typedWorkflow(useCFDStore.getState().columns).stages.at(-1)).toMatchObject({
      label: "Done",
      kind: "done",
    });
    // A duplicate name is refused inline.
    fireEvent.change(screen.getByLabelText(/^New column/), { target: { value: "done" } });
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    expect(screen.getByText("A column named “done” already exists.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove column In Review" }));
    expect(names()).not.toContain("In Review");
    expect(useCFDStore.getState().entries[0].counts["col-3"]).toBeUndefined();
    // Focus moves on to the next column's Remove, not to <body>.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove column Blocked" })).toHaveFocus()
    );
    undoLast();
    expect(names()).toEqual(["To Do", "In Progress", "In Review", "Blocked", "Done"]);
    expect(useCFDStore.getState().entries[0].counts["col-3"]).toBe(1);
  });

  it("loads data saved before this version, twice over without change", () => {
    const old = {
      columns: [
        { id: "col-1", name: "To Do", color: "#64748b" },
        { id: "col-2", name: "Doing", color: "#00f0ff" },
        { id: "col-4", name: "Done", color: "#00ff88" },
      ],
      entries: [
        { id: "e1", date: "2026-10-01", counts: { "col-1": 0, "col-2": 0, "col-4": 0 } },
        { id: "e2", date: "2026-10-02", counts: { "col-1": 3, "col-2": 2.5, "col-4": "x" } },
      ],
      wipLimit: 6,
    };
    const once = migrateCfdState(old);
    expect(once.columns).toHaveLength(3);
    expect(once.entries[0].counts).toEqual({ "col-1": 0, "col-2": 0, "col-4": 0 });
    expect(once.entries[1].counts).toEqual({ "col-1": 3, "col-2": 2.5 });
    expect(once.wipLimit).toBe(6);
    expect(once.source).toBeNull();
    expect(migrateCfdState(once)).toEqual(once);
    expect(migrateCfdState(null).columns).toEqual(DEFAULT_COLUMNS);
    expect(migrateCfdState({ columns: "nope", entries: 3 }).entries).toEqual([]);
  });

  it("colours stages from theme tokens, never a stored hex", () => {
    const colors = stageColors(
      typedWorkflow([...DEFAULT_COLUMNS.map((c) => ({ ...c, color: "#ff0000" }))]).stages
    );
    expect(colors.every((c) => c.startsWith("var("))).toBe(true);
    expect(colors[3]).toContain("--chart-3");
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

describe("Cumulative Flow page", () => {
  it("starts empty, offers the example and typed snapshots", () => {
    renderPage();
    expect(screen.getByText(/Nothing to chart yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Type snapshots instead" }));
    expect(useCFDStore.getState().source).toBe("typed");
    expect(screen.getByRole("button", { name: "Add snapshot" })).toBeInTheDocument();
  });

  it("leaves the user's own board limits out of the example", () => {
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          cards: [],
          wipLimits: { backlog: 0, ready: 5, in_progress: 1, review: 1, done: 0 },
        },
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.queryByText(/from the board/)).not.toBeInTheDocument();
    const tile = screen.getByText("Work in progress").parentElement!;
    expect(tile).not.toHaveTextContent("allowed");
    expect(screen.queryByText(/over the limit/)).not.toBeInTheDocument();
  });

  it("shows the example in memory and clears it", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      screen.getByText(/Review grew from 1 to 4 stories/, { selector: "p" })
    ).toBeInTheDocument();
    expect(useWorkspaceStore.getState().stories).toEqual([]);
    expect(useWorkspaceStore.getState().sprints).toEqual([]);
    expect(buildExample(TODAY).stories.every((s) => isExampleId(s.id))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(screen.getByText(/Nothing to chart yet/)).toBeInTheDocument();
  });

  it("opens on the Sprint board when the sprint has stories, and logs a switch", () => {
    useWorkspaceStore.setState({
      sprints: [SPRINT],
      stories: [
        story("a", [
          ["in_progress", 4],
          ["done", 2],
        ]),
        story("b", [["in_progress", 3]]),
      ],
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          cards: [{ id: "k", title: "k", column: "backlog", class: "standard", createdAt: at(3) }],
          wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 },
        },
      ],
    });
    renderPage();
    expect(screen.getByRole("button", { name: "Sprint board" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(
      screen.getByText(/WIP limit 5 \(In progress and Review together\), from the board/)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Flow board" }));
    expect(useCFDStore.getState().source).toBe("flow");
    expect(logs).toContainEqual({ action: "source_switched", payload: { source: "flow" } });
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    expect(autoSource({ sprint: false, flow: false, typed: true })).toBe("typed");
    expect(autoSource({ sprint: false, flow: false, typed: false })).toBeNull();
  });

  it("keeps the control chart and trend behind Advanced analysis until there are enough weeks", () => {
    useWorkspaceStore.setState({ sprints: [SPRINT], stories: [story("a", [["in_progress", 4]])] });
    renderPage();
    const advanced = screen
      .getByText(/Advanced analysis: WIP control chart and trend/)
      .closest("details")!;
    expect(advanced).not.toHaveAttribute("open");
    // Two weeks hold two weekly counts; the trend takes 6 of them, the chart 8.
    expect(
      within(advanced).getByText(
        "This sprint is too short to see WIP control limits and lasting changes: that takes 8 weekly counts."
      )
    ).toBeInTheDocument();
    expect(
      within(advanced).getByText(
        "This sprint is too short to see whether WIP is trending: that takes 6 weekly counts."
      )
    ).toBeInTheDocument();
  });

  it("exports the source, the numbers and the days as Markdown", () => {
    const { sprint, stories } = buildExample(TODAY);
    const v = sprintView(stories, sprint, TODAY, { includeExamples: true });
    const md = cfdToMarkdown(v, cfdMetrics(v), {
      today: TODAY,
      sprintName: sprint.name,
      wipLimit: 5,
    });
    expect(md).toContain(`# Cumulative flow — ${TODAY}`);
    expect(md).toContain(
      `From the Sprint board's stories (Sprint 12), ${sprint.startDate} to ${TODAY}.`
    );
    expect(md).toContain("**Review grew from 1 to 4 stories");
    expect(md).toContain("- Work in progress: 6 (limit 5)");
    expect(md).toContain("- Throughput: 0.44 a day");
    expect(md).toContain("| Date | To do | In progress | Review | Done |");
    expect(md.split("\n").filter((l) => /^\| \d{4}-/.test(l))).toHaveLength(10);
  });

  it("reads the same numbers as tool.cumulative_flow.list_state", async () => {
    const stories = [
      story("a", [
        ["in_progress", 5],
        ["done", 3],
      ]),
      story("b", [
        ["in_progress", 4],
        ["review", 2],
        ["done", 1],
      ]),
      story("c", [["in_progress", 2]]),
      story("d", []),
    ];
    useWorkspaceStore.setState({ sprints: [SPRINT], stories });
    const page = cfdMetrics(sprintView(stories, SPRINT, TODAY));
    const agent = (await registry.get("tool.cumulative_flow.list_state")!.handler({}, ctx)) as {
      throughputPerDay: number | null;
      littlesLawDays: number | null;
      avgWip: number | null;
      days: { date: string; counts: Record<string, number> }[];
    };
    const r2 = (n: number) => Math.round(n * 100) / 100;
    expect(agent.throughputPerDay).toBe(r2(page.throughputPerDay!));
    expect(agent.littlesLawDays).toBe(r2(page.littles!.leadTimeDays));
    expect(agent.avgWip).toBe(r2(page.littles!.avgWip));
    expect(agent.days).toEqual(
      sprintView(stories, SPRINT, TODAY).days.map((d) => ({
        date: d.date,
        counts: { ...d.counts },
      }))
    );
  });
});
