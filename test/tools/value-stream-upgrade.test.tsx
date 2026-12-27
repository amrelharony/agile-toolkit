import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { isExampleId } from "@/components/tool-frame/example-data";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID, type Story, type ValueStreamStage } from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import { addDays } from "@/lib/flow";
import { todayIso } from "@/lib/sprints/series";
import {
  appendStage,
  bottleneck,
  changedStages,
  compareStates,
  comparisonVerdict,
  copyToFuture,
  headlineVerdict,
  moveStage,
  orderKnown,
  orderedStages,
  pinOrder,
  stageState,
  vsmSummary,
  vsmVerdict,
  waitOf,
} from "@/lib/value-stream/summary";
import "@/lib/actions/tools/value-stream";
import { generateValueStreamPrompts } from "@/lib/ai-prompts/value-stream";

/**
 * Value Stream, upgraded: stages in a stored order that survives a fresh
 * device, Move earlier / later, the bottleneck marked and leading the
 * verdict, a future state drafted from the current one and compared with
 * it, draft-then-save with no default times, edits in place that never
 * write 0 for a cleared field, Delete and Clear with Undo, the board
 * activity chip with its corrected label, an example that stays in
 * memory, and the agent reading the page's numbers.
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
  ExportButton: ({ markdown, csvData }: { markdown?: string; csvData?: { rows: unknown[][] } }) => (
    <>
      <pre data-testid="export-markdown">{markdown}</pre>
      <pre data-testid="export-csv">{JSON.stringify(csvData?.rows)}</pre>
    </>
  ),
}));
// Recharts has nothing to measure in jsdom; the chart's text is tested directly.
vi.mock("@/app/(tools)/value-stream/charts", () => ({ StageTimesChart: () => null }));

import { ValueStreamClient } from "@/app/(tools)/value-stream/value-stream-client";
import { buildExample } from "@/app/(tools)/value-stream/example";
import { valueStreamToMarkdown } from "@/app/(tools)/value-stream/markdown";
import { comparisonRows, stageChartText } from "@/app/(tools)/value-stream/chart-text";
import { EMPTY_STAGE, editError, validateStage } from "@/app/(tools)/value-stream/form";

const TODAY = todayIso();

const stage = (
  id: string,
  processTime: number,
  leadTime: number,
  extra: Partial<ValueStreamStage> = {}
): ValueStreamStage => ({ id, name: id, processTime, leadTime, completeAccurate: 100, ...extra });

const ws = () => useWorkspaceStore.getState();
const stored = () => ws().valueStreamStages ?? [];

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ValueStreamClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

/** The Undo of the latest toast. */
const undoLast = () => {
  const opts = toastSpy.mock.calls[toastSpy.mock.calls.length - 1][1];
  act(() => opts.action.onClick());
};

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({
    valueStreamStages: [],
    stories: [],
    kanbanBoards: [],
    retroBoards: [],
  });
});

/* ── lib/value-stream/summary ───────────────────────────────────────── */

describe("lib/value-stream/summary", () => {
  it("orders a map by `order`, then the unnumbered stages in their stored order", () => {
    const list = [
      stage("legacy-b", 1, 2),
      stage("n1", 1, 2, { order: 1 }),
      stage("legacy-a", 1, 2),
      stage("n0", 1, 2, { order: 0 }),
      stage("f0", 1, 2, { order: 0, state: "future" }),
    ];
    expect(orderedStages(list).map((s) => s.id)).toEqual(["n0", "n1", "legacy-b", "legacy-a"]);
    expect(orderedStages(list, "future").map((s) => s.id)).toEqual(["f0"]);
    // Absent or unknown state reads as current.
    expect(stageState({})).toBe("current");
    expect(stageState({ state: "nonsense" as never })).toBe("current");
    // A list that isn't one reads as empty.
    expect(orderedStages(null)).toEqual([]);
    expect(orderedStages("x" as never)).toEqual([]);
  });

  it("clamps the numbers and caps flow efficiency at 100", () => {
    expect(vsmSummary([])).toEqual({
      stageCount: 0,
      totalProcess: 0,
      totalLead: 0,
      totalWait: 0,
      flowEfficiency: null,
      rolledCA: null,
    });
    const s = vsmSummary([
      stage("a", 9, 3, { completeAccurate: 150 }),
      stage("b", -1, 1, { completeAccurate: 50 }),
    ]);
    expect(s.totalProcess).toBe(9);
    expect(s.totalLead).toBe(4);
    expect(s.totalWait).toBe(1);
    expect(s.flowEfficiency).toBe(100);
    expect(s.rolledCA).toBe(50);
    // Huge values stay finite.
    expect(vsmSummary([stage("h", 1e9, 2e9)]).flowEfficiency).toBe(50);
    // No lead time at all: no flow efficiency, not 0%.
    expect(vsmSummary([stage("z", 0, 0)]).flowEfficiency).toBeNull();
  });

  it("picks the longest wait as the bottleneck, ties to the longer lead time", () => {
    expect(bottleneck([stage("only", 1, 9)])).toBeNull();
    expect(bottleneck([stage("a", 1, 1), stage("b", 2, 2)])).toBeNull(); // nothing waits
    const tie = bottleneck([stage("a", 1, 4), stage("b", 5, 8), stage("c", 0, 2)]);
    expect(tie?.stage.id).toBe("b"); // a and b both wait 3; b's lead is longer
    expect(tie?.waitDays).toBe(3);
    expect(tie?.sharePct).toBeCloseTo((3 / 14) * 100);
    // A full tie goes to the earlier stage.
    expect(bottleneck([stage("x", 1, 3), stage("y", 1, 3)])?.stage.id).toBe("x");
  });

  it("moves a stage within its map and numbers the whole map", () => {
    const list = [
      stage("a", 1, 2),
      stage("b", 1, 2),
      stage("c", 1, 2),
      stage("f", 1, 2, { state: "future" }),
    ];
    const moved = moveStage(list, "c", 0);
    expect(orderedStages(moved).map((s) => [s.id, s.order])).toEqual([
      ["c", 0],
      ["a", 1],
      ["b", 2],
    ]);
    // The future map is another map: untouched.
    expect(moved.find((s) => s.id === "f")).toBe(list[3]);
    // A reload on a fresh device gets the rows sorted by id: the order holds.
    const byId = [...moved].sort((x, y) => x.id.localeCompare(y.id));
    expect(orderedStages(byId).map((s) => s.id)).toEqual(["c", "a", "b"]);
    // Clamped; a no-op on a numbered map changes nothing; an unknown id is ignored.
    expect(orderedStages(moveStage(moved, "a", 99)).map((s) => s.id)).toEqual(["c", "b", "a"]);
    expect(moveStage(moved, "c", 0)).toBe(moved);
    expect(moveStage(moved, "nope", 1)).toBe(moved);
    expect(
      changedStages(list, moved)
        .map((s) => s.id)
        .sort()
    ).toEqual(["a", "b", "c"]);
  });

  it("appends after stages saved before reordering, and copies the future map once", () => {
    const legacy = [stage("a", 1, 2), stage("b", 1, 2)];
    // Two stages with no saved position: this device's order may not be the
    // one the map was built in, so nothing is numbered; the new stage goes last.
    const added = appendStage(legacy, stage("new", 1, 2, { order: 7 }));
    expect(orderedStages(added).map((s) => [s.id, s.order])).toEqual([
      ["a", undefined],
      ["b", undefined],
      ["new", undefined],
    ]);
    expect(changedStages(legacy, added).map((s) => s.id)).toEqual(["new"]);
    // A lone unnumbered stage can only be first: numbering it is safe.
    const lone = appendStage([stage("a", 1, 2)], stage("new", 1, 2));
    expect(orderedStages(lone).map((s) => [s.id, s.order])).toEqual([
      ["a", 0],
      ["new", 1],
    ]);
    let n = 0;
    const copies = copyToFuture(added, () => `copy-${n++}`);
    expect(copies.map((s) => [s.id, s.name, s.state, s.order])).toEqual([
      ["copy-0", "a", "future", 0],
      ["copy-1", "b", "future", 1],
      ["copy-2", "new", "future", 2],
    ]);
    // Run twice: the second copy finds the future map and adds nothing.
    expect(copyToFuture([...added, ...copies], () => "again")).toEqual([]);
  });

  it("knows a map's order once at most one stage lacks a position, and pins it on request", () => {
    expect(orderKnown([])).toBe(true);
    expect(orderKnown([stage("a", 1, 2)])).toBe(true);
    expect(orderKnown([stage("n0", 1, 2, { order: 0 }), stage("a", 1, 2)])).toBe(true);
    const legacy = [stage("b", 1, 2), stage("a", 1, 2), stage("f", 1, 2, { state: "future" })];
    expect(orderKnown(legacy)).toBe(false);
    // The future map is another map.
    expect(orderKnown(legacy, "future")).toBe(true);
    // Keep this order: numbered as shown, the other map untouched; twice is a no-op.
    const pinned = pinOrder(legacy, "current");
    expect(pinned.map((s) => [s.id, s.order])).toEqual([
      ["b", 0],
      ["a", 1],
      ["f", undefined],
    ]);
    expect(orderKnown(pinned)).toBe(true);
    expect(changedStages(pinned, pinOrder(pinned, "current"))).toEqual([]);
    // Pinned, a fresh device's id order no longer matters.
    const byId = [...pinned].sort((x, y) => x.id.localeCompare(y.id));
    expect(orderedStages(byId).map((s) => s.id)).toEqual(["b", "a"]);
  });

  it("heads the page with the missing current state when only a future map exists", () => {
    const future = [stage("a", 1, 2, { state: "future" })];
    expect(headlineVerdict([], future)).toBe(
      "No current state mapped: add the stages work goes through today to compare with the future state."
    );
    expect(headlineVerdict([], [])).toBe("No stages mapped yet.");
    expect(headlineVerdict([stage("Dev", 3, 5)], future)).toBe(vsmVerdict([stage("Dev", 3, 5)]));
  });

  it("compares the maps in one sentence", () => {
    const current = [stage("a", 2, 10), stage("b", 3, 10)];
    const future = [stage("a", 2, 6), stage("b", 3, 6)];
    const c = compareStates(current, future)!;
    expect(c.leadDelta).toBe(-8);
    expect(c.flowEfficiencyDelta).toBeCloseTo(41.67 - 25, 1);
    expect(comparisonVerdict(c)).toBe(
      "The future state cuts lead time from 20 to 12 days and lifts flow efficiency from 25% to 42%."
    );
    expect(compareStates(current, [])).toBeNull();
    expect(comparisonVerdict(null)).toBeNull();
    expect(comparisonRows(c).map((r) => [r.measure, r.change, r.better])).toEqual([
      ["Lead time", "-8 d", true],
      ["Process time", "No change", null],
      ["Wait time", "-8 d", true],
      ["Flow efficiency", "+17 pts", true],
      ["Rolled %C/A", "No change", null],
    ]);
  });

  it("says when the future map would get less through right first time", () => {
    const row = (id: string, p: number, l: number, ca: number) =>
      stage(id, p, l, { completeAccurate: ca });
    const today = [
      row("Refine", 1, 3, 85),
      row("Build", 3, 6, 90),
      row("Code review", 0.5, 4, 90),
      row("Test", 1, 4, 95),
      row("Release", 0.5, 3, 98),
    ];
    // No test stage, and a rushed build and release: it used to read as a plain improvement.
    const rushed = [today[0], row("Build", 3, 6, 60), today[2], row("Release", 0.5, 3, 70)];
    expect(comparisonVerdict(compareStates(today, rushed))).toBe(
      "The future state cuts lead time from 20 to 16 days and lifts flow efficiency from 30% to 31%, but only 32% of work would pass every stage right first time, down from 64%."
    );
    // Dropping a stage and nothing else lifts the figure by itself: that isn't praised.
    const dropped = today.filter((s) => s.id !== "Test");
    expect(comparisonVerdict(compareStates(today, dropped))).toBe(
      "The future state cuts lead time from 20 to 16 days and lifts flow efficiency from 30% to 31%."
    );
    // Without lead times yet the rework is still said.
    const noLead = (list: ValueStreamStage[]) =>
      list.map((s) => ({ ...s, leadTime: 0, processTime: 0 }));
    expect(comparisonVerdict(compareStates(noLead(today), noLead(rushed)))).toMatch(
      /^The future state keeps lead time at 0 days, but only 32% of work/
    );
  });

  it("doesn't call a stage more worse quality, or a point or two", () => {
    const row = (id: string, p: number, l: number, ca: number) =>
      stage(id, p, l, { completeAccurate: ca });
    const today = [
      row("Refine", 1, 3, 85),
      row("Build", 3, 6, 90),
      row("Code review", 0.5, 4, 90),
      row("Release", 0.5, 3, 98),
    ];
    // Shorter waits and automated tests: it said "but only 64% of work would pass …, down from 67%".
    const tested = [
      row("Refine", 1, 2, 86),
      row("Build", 3, 4, 91),
      row("Code review", 0.5, 1, 91),
      row("Automated tests", 0.1, 0.2, 95),
      row("Release", 0.5, 1, 98),
    ];
    expect(comparisonVerdict(compareStates(today, tested))).toBe(
      "The future state cuts lead time from 16 to 8.2 days and lifts flow efficiency from 31% to 62%."
    );
    const release = (ca: number) => [...today.slice(0, 3), row("Release", 0.5, 2, ca)];
    // The %C/A are estimates: 67% to 64% says nothing, 67% to 61% does.
    expect(comparisonVerdict(compareStates(today, release(93)))).not.toMatch(/right first time/);
    expect(comparisonVerdict(compareStates(today, release(88)))).toMatch(
      /, but only 61% of work would pass every stage right first time, down from 67%\.$/
    );
    // After bad news it goes on with "and".
    const slower = [...today.slice(0, 3), row("Release", 0.5, 6, 70)];
    expect(comparisonVerdict(compareStates(today, slower))).toBe(
      "The future state lengthens lead time from 16 to 19 days and lowers flow efficiency from 31% to 26%, and only 48% of work would pass every stage right first time, down from 67%."
    );
  });

  it("names a stage that passes on mostly rework, never an ordinary map", () => {
    const row = (id: string, ca: number) =>
      stage(id, 1, id === "Code review" ? 5 : 2, { completeAccurate: ca });
    expect(vsmVerdict([row("Refine", 90), row("Build", 50), row("Code review", 90)])).toBe(
      "Waiting is 67% of the 9-day lead time; Code review waits longest (4 days). 50% of what Build passes on needs rework."
    );
    // Five stages at 90% make 59% for the whole map, which is normal.
    expect(vsmVerdict(["a", "b", "c", "d", "Code review"].map((id) => row(id, 90)))).not.toMatch(
      /rework/
    );
    expect(vsmVerdict([row("Build", 60), row("Code review", 90)])).not.toMatch(/rework/);
    expect(vsmVerdict([row("Build", 59), row("Code review", 90)])).toMatch(
      / 41% of what Build passes on needs rework\.$/
    );
  });

  it("compares the totals as they are shown, in the sentence and in the table (144)", () => {
    const compare = (current: number[], future: number[]) => {
      const c = compareStates(
        current.map((lead, i) => stage(`c${i}`, lead, lead)),
        future.map((lead, i) => stage(`f${i}`, lead, lead))
      )!;
      return [comparisonVerdict(c), comparisonRows(c)[0].change];
    };
    // The same stages in the other order: 0.6000000000000001 against 0.6.
    expect(compare([0.1, 0.2, 0.3], [0.3, 0.2, 0.1])).toEqual([
      "The future state keeps lead time at 0.6 days and keeps flow efficiency at 100%.",
      "No change",
    ]);
    // Too small a difference to show.
    expect(compare([12.04], [12.01])).toEqual([
      "The future state keeps lead time at 12 days and keeps flow efficiency at 100%.",
      "No change",
    ]);
    // Either side of a rounding step, both say what the two numbers say.
    expect(compare([12.04], [12.06])).toEqual([
      "The future state lengthens lead time from 12 to 12.1 days and keeps flow efficiency at 100%.",
      "+0.1 d",
    ]);
    // A flow efficiency of 33% then 34% isn't "No change" either.
    const c = compareStates([stage("a", 33.4, 100)], [stage("a", 33.6, 100)])!;
    expect(comparisonVerdict(c)).toContain("lifts flow efficiency from 33% to 34%");
    expect(comparisonRows(c)[3]).toMatchObject({ change: "+1 pts", better: true });
  });

  it("adds and subtracts typed days without binary noise", () => {
    expect(waitOf(stage("a", 1, 1.2))).toBe(0.2);
    expect(waitOf(stage("a", 1.1, 3.3))).toBe(2.2);
    const s = vsmSummary([stage("a", 0.1, 0.1), stage("b", 0.2, 0.2), stage("c", 0.7, 0.7)]);
    expect([s.totalProcess, s.totalLead, s.totalWait]).toEqual([1, 1, 0]);
    // 1.02 days is shown as 1, so it reads "1 day".
    expect(vsmVerdict([stage("a", 1, 2.02), stage("b", 1, 1)])).toContain("(1 day)");
  });

  it("leads the verdict with the bottleneck", () => {
    expect(vsmVerdict([])).toBe("No stages mapped yet.");
    expect(vsmVerdict([stage("Dev", 3, 5)])).toBe(
      "Waiting is 40% of the 5-day lead time; map the next stage to see where work waits."
    );
    expect(vsmVerdict([stage("Analysis", 1, 3), stage("Code review", 1, 7)])).toBe(
      "Waiting is 80% of the 10-day lead time; Code review waits longest (6 days)."
    );
    expect(vsmVerdict([stage("a", 2, 2), stage("b", 1, 1)])).toBe(
      "Nothing waits in the 3-day lead time."
    );
  });
});

/* ── The form ───────────────────────────────────────────────────────── */

describe("add-stage validation", () => {
  it("has no defaults: every field is typed", () => {
    const r = validateStage(EMPTY_STAGE);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual([
        "completeAccurate",
        "leadTime",
        "name",
        "processTime",
      ]);
  });

  it("rejects a process time longer than the lead time and impossible %C/A", () => {
    const r = validateStage({
      name: "Test",
      description: "",
      processTime: "5",
      leadTime: "3",
      completeAccurate: "101",
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.processTime).toMatch(/can't be longer than the lead time/);
      expect(r.errors.completeAccurate).toMatch(/0 to 100/);
    }
    const zero = validateStage({
      name: "T",
      description: "",
      processTime: "0",
      leadTime: "0",
      completeAccurate: "90",
    });
    expect(zero.ok).toBe(false);
  });

  it("edits in place: a cleared or impossible number isn't saved", () => {
    const s = stage("Review", 1, 5);
    expect(editError(s, "leadTime", "")).toMatch(/Enter the lead time/);
    expect(editError(s, "processTime", "6")).toMatch(/can't be longer/);
    expect(editError(s, "leadTime", "0.5")).toMatch(/can't be shorter than the process time/);
    expect(editError(s, "completeAccurate", "-1")).toMatch(/0 to 100/);
    expect(editError(s, "processTime", "2")).toBeNull();
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

const fill = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Value Stream page", () => {
  it("starts empty with an example that never reaches the workspace", () => {
    renderPage();
    expect(screen.getByText(/No stages yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText("Example data.", { exact: false })).toBeInTheDocument();
    expect(
      screen.getByText(/Code review waits longest \(6 days\)/, { selector: "p" })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The future state cuts lead time from 20 to 12 days and lifts flow efficiency from 25% to 42%."
      )
    ).toBeInTheDocument();
    expect(stored()).toEqual([]);
    // Edits stay in the example too.
    fireEvent.click(screen.getByRole("button", { name: "Move Development later" }));
    expect(stored()).toEqual([]);
    // No Add stage form: a stage typed in would go with Clear example.
    expect(screen.queryByRole("button", { name: "Add stage" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(screen.getByText(/No stages yet/)).toBeInTheDocument();
    expect(logs).toEqual([]);
    expect(buildExample().every((s) => isExampleId(s.id))).toBe(true);
  });

  it("adds a stage only once every number is typed", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Add stage" }));
    expect(stored()).toEqual([]);
    expect(screen.getByText("Name the stage, e.g. Code review.")).toBeInTheDocument();
    fill(/Stage name/, "Analysis");
    fill(/Process time \(days\)/, "1");
    fill(/Lead time \(days\)/, "3");
    fill(/%C\/A/, "90");
    fireEvent.click(screen.getByRole("button", { name: "Add stage" }));
    expect(stored()).toHaveLength(1);
    expect(stored()[0]).toMatchObject({
      name: "Analysis",
      processTime: 1,
      leadTime: 3,
      completeAccurate: 90,
      order: 0,
      state: "current",
    });
    expect(stored()[0].id).toMatch(/^vsstage_/);
    expect(logs.map((l) => l.action)).toContain("stage_added");
  });

  it("says how the rolled %C/A tile is worked out", () => {
    // Audit V3 T046: the tile gave no word on what it multiplies.
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("Analysis", 1, 3, { order: 0, completeAccurate: 90 }),
        stage("Dev", 3, 5, { order: 1, completeAccurate: 80 }),
      ],
    });
    renderPage();
    expect(
      screen.getByText(
        "Each stage's %C/A multiplied: the share of work that gets through every stage without rework"
      )
    ).toBeInTheDocument();
  });

  it("marks the bottleneck and has no IQR outlier callout on a short map", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("Analysis", 1, 3, { order: 0 }),
        stage("Dev", 3, 5, { order: 1 }),
        stage("Review", 1, 30, { order: 2 }),
        stage("Test", 1, 2, { order: 3 }),
      ],
    });
    renderPage();
    expect(screen.getByText(/Bottleneck: waits 29 d/)).toBeInTheDocument();
    expect(screen.queryByText(/outlier/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Review waits longest \(29 days\)/, { selector: "p" })
    ).toBeInTheDocument();
  });

  it("moves a stage, writes its order and announces it", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("a", 1, 2), stage("b", 1, 2), stage("c", 1, 2)],
    });
    renderPage();
    expect(screen.getByRole("button", { name: "Move a earlier" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move c earlier" }));
    expect(orderedStages(stored()).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(stored().every((s) => typeof s.order === "number")).toBe(true);
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Moved c to position 2 of 3")
    );
    expect(logs.find((l) => l.action === "stage_moved")?.payload).toMatchObject({ from: 2, to: 1 });
  });

  it("keeps focus on the moved stage's arrow, its other one at either end", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("a", 1, 2, { order: 0 }),
        stage("b", 1, 2, { order: 1 }),
        stage("c", 1, 2, { order: 2 }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Move c earlier" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Move c earlier" })).toHaveFocus()
    );
    // First now: its Move earlier is disabled, so focus goes to Move later.
    fireEvent.click(screen.getByRole("button", { name: "Move c earlier" }));
    expect(orderedStages(stored()).map((s) => s.id)).toEqual(["c", "a", "b"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Move c later" })).toHaveFocus());
  });

  it("asks before pinning the order of a map saved before stages kept a position", async () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("b", 1, 2), stage("a", 1, 2)] });
    renderPage();
    // Nothing is written on load: this device can't tell its order is the built one.
    expect(stored().every((s) => s.order === undefined)).toBe(true);
    expect(screen.getByText(/saved before the map kept its order/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep this order" }));
    expect(stored().map((s) => [s.id, s.order])).toEqual([
      ["b", 0],
      ["a", 1],
    ]);
    expect(screen.queryByRole("button", { name: "Keep this order" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Name of stage 1")).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Kept this order of the current state for every device"
      )
    );
  });

  it("adds to such a map last, without writing down this device's order", () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("b", 1, 2), stage("a", 1, 2)] });
    renderPage();
    const form = screen.getByRole("button", { name: "Add stage" }).closest("form")!;
    const type = (label: RegExp, value: string) =>
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    type(/^Stage name/, "Release");
    type(/^Process time/, "1");
    type(/^Lead time/, "2");
    type(/^%C\/A/, "100");
    fireEvent.click(within(form).getByRole("button", { name: "Add stage" }));
    expect(orderedStages(stored()).map((s) => [s.name, s.order])).toEqual([
      ["b", undefined],
      ["a", undefined],
      ["Release", undefined],
    ]);
  });

  it("moves focus to the next stage after a delete, else the previous one, else the form", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("a", 1, 2, { order: 0 }),
        stage("b", 1, 2, { order: 1 }),
        stage("c", 1, 2, { order: 2 }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete stage b" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete stage c" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete stage c" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete stage a" })).toHaveFocus()
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete stage a" }));
    expect(stored()).toEqual([]);
    await waitFor(() => expect(screen.getByLabelText(/^Stage name/)).toHaveFocus());
  });

  it("names the map toggles with their counts apart", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("a", 1, 2, { order: 0 }), stage("b", 1, 2, { order: 1 })],
    });
    renderPage();
    expect(screen.getByRole("button", { name: "Current state, 2 stages" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Future state, 0 stages" })).toBeInTheDocument();
    expect(screen.getByLabelText("%C/A of b")).toBeInTheDocument();
  });

  it("sends only the current map's bottleneck to the retro", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("Analysis", 1, 3, { order: 0 }),
        stage("Review", 1, 9, { order: 1 }),
        stage("Planned analysis", 1, 2, { order: 0, state: "future" }),
        stage("Planned review", 1, 6, { order: 1, state: "future" }),
      ],
    });
    renderPage();
    expect(screen.getByText(/Take the Review wait to the team/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Future state/ }));
    // The planned map's wait isn't something the team has seen happen.
    expect(screen.getByText(/Bottleneck: waits 5 d/)).toBeInTheDocument();
    expect(screen.queryByText(/to the team.s next retro/)).not.toBeInTheDocument();
  });

  it("leads with the missing current state when only the future map has stages", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("f", 1, 2, { order: 0, state: "future" })],
    });
    renderPage();
    expect(
      screen.getByText(
        "No current state mapped: add the stages work goes through today to compare with the future state."
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId("export-markdown").textContent).toContain(
      "**No current state mapped: add the stages"
    );
  });

  it("holds back the empty state until the workspace has loaded", () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("a", 1, 2, { order: 0 })] });
    // The server render (and the first paint) can't know the saved map yet.
    const html = renderToString(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <ValueStreamClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    expect(html).toContain("Loading the map…");
    expect(html).not.toContain("No stages yet");
  });

  it("deletes with Undo, back in its place", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("a", 1, 2, { order: 0 }), stage("b", 1, 2, { order: 1 })],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete stage a" }));
    expect(stored().map((s) => s.id)).toEqual(["b"]);
    expect(toastSpy.mock.calls[0][0]).toBe("Deleted “a”");
    undoLast();
    expect(orderedStages(stored()).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("clears one map after a confirm, with Undo", () => {
    useWorkspaceStore.setState({
      valueStreamStages: [
        stage("a", 1, 2, { order: 0 }),
        stage("f", 1, 2, { order: 0, state: "future" }),
      ],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Clear the current state" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear stages" }));
    expect(stored().map((s) => s.id)).toEqual(["f"]);
    expect(logs.map((l) => l.action)).toContain("value_stream_reset");
    undoLast();
    expect(
      stored()
        .map((s) => s.id)
        .sort()
    ).toEqual(["a", "f"]);
  });

  it("never writes 0 for a cleared number", () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("a", 1, 4, { order: 0 })] });
    renderPage();
    // Each card's fields carry the stage's name.
    const lead = screen.getByLabelText("Lead time (days) of a");
    fireEvent.change(lead, { target: { value: "" } });
    fireEvent.blur(lead);
    expect(stored()[0].leadTime).toBe(4);
    expect(screen.getByText("Enter the lead time, in days.")).toBeInTheDocument();
    fireEvent.change(lead, { target: { value: "6" } });
    fireEvent.blur(lead);
    expect(stored()[0].leadTime).toBe(6);
    expect(logs.find((l) => l.action === "stage_updated")?.payload).toMatchObject({
      field: "leadTime",
    });
  });

  it("saves a time that was refused once the other time allows it", () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("a", 1, 2, { order: 0 })] });
    renderPage();
    const process = screen.getByLabelText("Process time (days) of a");
    fireEvent.change(process, { target: { value: "3" } });
    fireEvent.blur(process);
    expect(stored()[0].processTime).toBe(1);
    expect(screen.getByRole("alert")).toHaveTextContent("2 d");
    // A lead time still too short: the message names the new one.
    const lead = screen.getByLabelText("Lead time (days) of a");
    fireEvent.change(lead, { target: { value: "2.5" } });
    fireEvent.blur(lead);
    expect(screen.getByRole("alert")).toHaveTextContent("2.5 d");
    fireEvent.change(lead, { target: { value: "8" } });
    fireEvent.blur(lead);
    expect(stored()[0]).toMatchObject({ processTime: 3, leadTime: 8 });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("counts one day and one stage in words", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("Review", 1, 2, { order: 0 }), stage("Ship", 1, 1, { order: 1 })],
    });
    renderPage();
    // The retro topic's title names its Send to button.
    expect(screen.getByRole("button", { name: /Work waits 1 day in Review/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete stage Ship" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear the current state" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/^Its one stage goes\. /)).toBeInTheDocument();
    // The Clear button goes with the stages: the keyboard lands on the add form.
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear stages" }));
    await waitFor(() => expect(screen.getByLabelText(/^Stage name/)).toHaveFocus());
  });

  it("gives the AI prompt the wait as the person would work it out", () => {
    const [prompt] = generateValueStreamPrompts({
      stages: [stage("Review", 0.02, 0.05)],
      totalProcess: 0.02,
      totalLead: 0.05,
      flowEfficiency: 40,
      rolledCA: 100,
    });
    expect(JSON.stringify(prompt)).toContain("0.03");
    expect(JSON.stringify(prompt)).not.toContain("0.0300");
  });

  it("starts the future state from the current one and compares them", async () => {
    useWorkspaceStore.setState({
      valueStreamStages: [stage("a", 2, 10, { order: 0 }), stage("b", 3, 10, { order: 1 })],
    });
    renderPage();
    const futureMap = screen.getByRole("button", { name: /^Future state/ });
    fireEvent.click(futureMap);
    expect(futureMap).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      screen.getByRole("button", { name: "Start the future state from the current one" })
    );
    const future = orderedStages(stored(), "future");
    expect(future.map((s) => s.name)).toEqual(["a", "b"]);
    expect(logs.map((l) => l.action)).toContain("future_state_started");
    // The button went with the copy: focus lands on the first future stage.
    await waitFor(() => expect(screen.getByLabelText("Name of stage 1")).toHaveFocus());
    // The copy compares equal until it's edited.
    expect(screen.getAllByText("No change").length).toBeGreaterThan(0);
    undoLast();
    expect(orderedStages(stored(), "future")).toEqual([]);
  });

  it("exports a wait as the person would work it out (144)", () => {
    useWorkspaceStore.setState({ valueStreamStages: [stage("Review", 1, 1.2)] });
    renderPage();
    const rows = JSON.parse(screen.getByTestId("export-csv").textContent ?? "[]");
    expect(rows).toEqual([["current", 1, "Review", "", 1, 0.2, 1.2, 100]]);
  });

  it("counts distinct items moved on the boards this week, under the right label", () => {
    const at = (n: number) => new Date(`${addDays(TODAY, -n)}T12:00:00`).toISOString();
    const story: Story = {
      id: "s1",
      title: "s1",
      status: "review",
      startedAt: at(3),
      statusHistory: [
        { status: "in_progress", from: "todo", at: at(3) },
        { status: "review", from: "in_progress", at: at(1) },
      ],
    };
    useWorkspaceStore.setState({
      valueStreamStages: [stage("a", 1, 2, { order: 0 })],
      stories: [story],
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: { backlog: 0, ready: 0, in_progress: 0, review: 0, done: 0 },
          cards: [
            {
              id: "k1",
              title: "k1",
              column: "done",
              class: "standard",
              createdAt: at(20),
              startedAt: at(15),
              completedAt: at(12),
            },
            {
              id: "k2",
              title: "k2",
              column: "in_progress",
              class: "standard",
              createdAt: at(4),
              startedAt: at(2),
            },
          ],
        },
      ],
    });
    renderPage();
    // s1 moved twice and k2 once this week; k1 last moved 12 days ago.
    expect(
      screen.getByRole("link", {
        name: /2 items moved on the boards in the last 7 days: check the stage times still match/,
      })
    ).toHaveAttribute("href", "/kanban");
    expect(screen.queryByText(/stories changed status/)).not.toBeInTheDocument();
  });

  it("exports the maps, the bottleneck and the comparison as Markdown", () => {
    const md = valueStreamToMarkdown(buildExample(), "2026-10-24");
    expect(md).toContain("# Value stream map — 2026-10-24");
    expect(md).toContain(
      "**Waiting is 75% of the 20-day lead time; Code review waits longest (6 days).**"
    );
    expect(md).toContain("| 3 | Code review (bottleneck) | 1 | 6 | 7 | 80% |");
    expect(md).toContain("## Future state");
    expect(md).toContain("| Lead time | 20 d | 12 d | -8 d |");
    expect(valueStreamToMarkdown([], "2026-10-24")).toBe(
      "# Value stream map — 2026-10-24\n\nNo stages mapped yet.\n"
    );
    expect(stageChartText(orderedStages(buildExample()), "Current state").summary).toBe(
      "Code review waits longest: 6 of its 7 days; 15 of the 20 days across 5 stages are waiting."
    );
  });

  it("reads the same numbers as the agent", async () => {
    const stages = [
      stage("Analysis", 1, 3, { order: 0 }),
      stage("Dev", 2, 5, { order: 1 }),
      stage("Review", 1, 7, { order: 2 }),
    ];
    useWorkspaceStore.setState({ valueStreamStages: stages });
    renderPage();
    const agent = (await registry.get("tool.value_stream.list_state")!.handler(
      {},
      {
        userId: "u",
        source: "agent",
        squadProfileIds: [],
      }
    )) as { verdict: string; flowEfficiencyPct: number; bottleneck: { id: string } };
    expect(screen.getByText(agent.verdict)).toBeInTheDocument();
    expect(screen.getByText(`${agent.flowEfficiencyPct}%`)).toBeInTheDocument();
    expect(agent.bottleneck.id).toBe(bottleneck(stages)!.stage.id);
  });
});
