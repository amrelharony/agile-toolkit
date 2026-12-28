import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AbTest, Hypothesis, ProductMetric } from "@/lib/stores/workspace-types";
import { ENTITY_ROW_MAX_BYTES } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { TRACKER_FULL } from "@/lib/hypotheses/value";
import { addDays } from "@/lib/flow/days";
import { todayLocalISO } from "@/lib/utils/formatters";
import { isExampleId } from "@/lib/utils/example-id";
import { HYPOTHESIS_TRACKER_ID, validationRate } from "@/lib/hypotheses/model";
import { registry } from "@/lib/actions/registry";
import { HYPOTHESES } from "../stores/phase8-fixtures";

/**
 * Hypothesis Tracker, upgraded (Phase 8): draft-then-save through
 * lib/hypotheses' validateHypothesis; a status filter with "Needs detail"
 * for hand-off drafts, which can't run until they're complete; a numeric
 * target whose measured result suggests a verdict the team applies; a
 * validation rate without inconclusive results ("—" with no decisive
 * one), the same as the agent reads; backdatable days; where a hypothesis
 * came from; delete with Undo; the time to learn behind Advanced
 * analysis; an example and a Markdown export.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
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
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => (
    <pre data-testid="ai-prompts">{config.prompts.map((p) => p.prompt).join("\n")}</pre>
  ),
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
// Recharts has nothing to measure in jsdom; the chart's text is tested directly.
vi.mock("@/app/(tools)/hypothesis-tracker/charts", () => ({ SurvivalCurveChart: () => null }));

import { HypothesisTrackerClient } from "@/app/(tools)/hypothesis-tracker/hypothesis-tracker-client";
import { buildExample } from "@/app/(tools)/hypothesis-tracker/example";
import { hypothesesToMarkdown } from "@/app/(tools)/hypothesis-tracker/markdown";
import {
  countedRows,
  filterCounts,
  rateOf,
  rateText,
  targetText,
  timeToLearn,
} from "@/app/(tools)/hypothesis-tracker/view";
import "@/lib/actions/tools/hypothesis-tracker";

const TODAY = todayLocalISO();
const ago = (n: number) => addDays(TODAY, -n) as string;

const hyp = (id: string, over: Partial<Hypothesis> = {}): Hypothesis => ({
  id,
  believe: `belief ${id}`,
  willDo: "do a thing",
  toLearn: "learn a thing",
  successMetric: "it works",
  status: "drafted",
  raisedAt: ago(10),
  ...over,
});

const ws = () => useWorkspaceStore.getState();
const stored = () =>
  (ws().hypothesisTrackers ?? []).find((d) => d.id === HYPOTHESIS_TRACKER_ID)?.hypotheses ?? [];
const one = (id: string) => stored().find((h) => h.id === id);
const seed = (...list: Hypothesis[]) =>
  useWorkspaceStore.setState({
    hypothesisTrackers: list.length > 0 ? [{ id: HYPOTHESIS_TRACKER_ID, hypotheses: list }] : [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <HypothesisTrackerClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const card = (believe: string) => screen.getByRole("article", { name: believe });
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const run = <T,>(verb: string, params: Record<string, unknown> = {}) => {
  const action = registry.get(`tool.hypothesis_tracker.${verb}`)!;
  return action.handler(action.paramsSchema.parse(params), ctx) as Promise<T>;
};

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  seed();
});

/* ── The page's reading of the list ─────────────────────────────────── */

describe("the rate, the filter and the target", () => {
  it("leaves inconclusive results out of the rate and reads — with no decisive one", () => {
    const list = [
      hyp("a", { status: "validated", resolvedAt: ago(1) }),
      hyp("b", { status: "inconclusive", resolvedAt: ago(1) }),
      hyp("c", { status: "running" }),
    ];
    const r = rateOf(countedRows(list));
    expect(r).toMatchObject({ validated: 1, inconclusive: 1, decisive: 1, open: 1, rate: 1 });
    expect(rateText(r)).toBe("100%");
    const none = rateOf(countedRows([hyp("x", { status: "inconclusive", resolvedAt: ago(1) })]));
    expect(none.rate).toBeNull();
    expect(rateText(none)).toBe("—");
    expect(rateText(rateOf(countedRows([])))).toBe("—");
  });

  it("counts the team's rows only, and the example's while it is alone", () => {
    const example = buildExample(TODAY);
    expect(countedRows(example).example).toBe(true);
    // The example's rows keep their own ids; rateOf counts them through the option.
    expect(countedRows(example).rows.map((h) => h.id)).toEqual(example.map((h) => h.id));
    expect(rateOf(countedRows(example)).decisive).toBe(2);
    const mixed = [...example, hyp("real", { status: "validated", resolvedAt: ago(1) })];
    expect(countedRows(mixed)).toMatchObject({ example: false });
    expect(rateOf(countedRows(mixed))).toMatchObject({ validated: 1, decisive: 1 });
  });

  it("counts each filter option, Needs detail for hand-off drafts", () => {
    const counts = filterCounts([
      hyp("a"),
      hyp("b", { status: "running" }),
      hyp("c", { status: "validated", resolvedAt: ago(1) }),
      hyp("d", { status: "invalidated", resolvedAt: ago(1) }),
      hyp("e", { status: "inconclusive", resolvedAt: ago(1) }),
      hyp("f", { willDo: "", successMetric: "" }),
    ]);
    expect(counts).toEqual({
      all: 6,
      open: 3,
      validated: 1,
      invalidated: 1,
      inconclusive: 1,
      "needs-detail": 1,
    });
  });

  it("says a target in words, both ways", () => {
    expect(targetText({ direction: "increase", value: 12, unit: "%", baseline: 10 })).toBe(
      "at least 12% (from 10%)"
    );
    expect(targetText({ direction: "decrease", value: 3, unit: "days" })).toBe("at most 3 days");
  });

  it("shows the time to learn only from five results", () => {
    const resolved = (n: number) =>
      Array.from({ length: n }, (_, i) =>
        hyp(`r${i}`, { status: "validated", raisedAt: ago(20), resolvedAt: ago(20 - (i + 2)) })
      );
    const few = timeToLearn(resolved(4), new Date());
    expect(few).toMatchObject({ resolved: 4, enough: false, median: null, points: [] });
    const enough = timeToLearn(resolved(5), new Date());
    expect(enough.enough).toBe(true);
    expect(enough.median).not.toBeNull();
    expect(enough.summary).toMatch(/^Half of the tests gave a result within \d+ days/);
    expect(enough.table.rows.length).toBe(enough.points.length);
    // A result in a status with none (legacy) isn't a result.
    expect(
      timeToLearn([hyp("x", { status: "running", resolvedAt: ago(1) })], new Date()).resolved
    ).toBe(0);
  });
});

/* ── The page ───────────────────────────────────────────────────────── */

describe("adding a hypothesis", () => {
  it("saves nothing until every line is there, then Enter adds it first", () => {
    seed(hyp("old"));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()).toHaveLength(1);
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(
      expect.arrayContaining([expect.stringMatching(/Say what you believe/)])
    );
    // The first invalid field has focus.
    expect(document.activeElement).toBe(screen.getByLabelText(/^We believe/));

    fireEvent.change(screen.getByLabelText(/^We believe/), { target: { value: "  teams pay  " } });
    fireEvent.change(screen.getByLabelText(/^We will/), { target: { value: "ask 10 teams" } });
    fireEvent.change(screen.getByLabelText(/^To learn/), { target: { value: "if they pay" } });
    fireEvent.change(screen.getByLabelText(/^Success looks like/), {
      target: { value: "3 say yes" },
    });
    const form = screen.getByLabelText(/^We believe/).closest("form")!;
    fireEvent.change(within(form).getByLabelText(/^Raised on/), { target: { value: ago(4) } });
    fireEvent.submit(form);
    expect(stored()).toHaveLength(2);
    expect(stored()[0]).toMatchObject({
      believe: "teams pay",
      status: "drafted",
      raisedAt: ago(4),
    });
    expect(stored()[0].target).toBeUndefined();
    expect(stored()[0].actual).toBeUndefined();
  });

  it("refuses a future day and a baseline on the wrong side of the target", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    for (const [label, value] of [
      [/^We believe/, "b"],
      [/^We will/, "w"],
      [/^To learn/, "l"],
      [/^Success looks like/, "s"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.change(screen.getByLabelText(/^Raised on/), {
      target: { value: addDays(TODAY, 1) },
    });
    fireEvent.change(screen.getByLabelText(/^The number should/), {
      target: { value: "increase" },
    });
    fireEvent.change(screen.getByLabelText(/^Target/), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText(/^Baseline/), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()).toHaveLength(0);
    expect(screen.getByText(/hasn't happened yet/)).toBeInTheDocument();
    expect(screen.getByText(/must be above the baseline/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Raised on/), { target: { value: ago(3) } });
    fireEvent.change(screen.getByLabelText(/^Target/), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText(/^Unit/), { target: { value: "%" } });
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()[0].target).toEqual({
      direction: "increase",
      value: 15,
      unit: "%",
      baseline: 12,
    });
  });

  it("logs a past test with its result day, never before it was raised", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    for (const [label, value] of [
      [/^We believe/, "b"],
      [/^We will/, "w"],
      [/^To learn/, "l"],
      [/^Success looks like/, "s"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.change(screen.getByLabelText(/^Raised on/), { target: { value: ago(10) } });
    fireEvent.change(screen.getByLabelText(/^Status/), { target: { value: "validated" } });
    expect(screen.getByLabelText(/^Result on/)).toHaveValue(TODAY);
    fireEvent.change(screen.getByLabelText(/^Result on/), { target: { value: ago(12) } });
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()).toHaveLength(0);
    expect(screen.getByText(/can't come before the day it was raised/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Result on/), { target: { value: ago(2) } });
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()[0]).toMatchObject({ status: "validated", resolvedAt: ago(2) });
  });

  it("keeps a new hypothesis out of a full tracker, saying so and keeping what was typed", () => {
    // A row that leaves 100 bytes in the tracker's one synced row: too few for another.
    const pad = (padding: string) => ({ ...hyp("big", { believe: "a big one" }), padding });
    const used = jsonBytes({ id: HYPOTHESIS_TRACKER_ID, hypotheses: [pad("")] });
    const big = pad("x".repeat(ENTITY_ROW_MAX_BYTES - 100 - used)) as Hypothesis;
    seed(big);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    for (const [label, value] of [
      [/^We believe/, "shorter onboarding keeps more teams"],
      [/^We will/, "cut the tour to three steps"],
      [/^To learn/, "whether week-2 retention moves"],
      [/^Success looks like/, "week-2 retention"],
    ] as const) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    const before = logs.length;
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()).toEqual([big]);
    expect(screen.getByRole("alert")).toHaveTextContent(TRACKER_FULL);
    expect(screen.getByLabelText(/^We believe/)).toHaveValue("shorter onboarding keeps more teams");
    expect(logs.length).toBe(before);
    // Cancel closes the form and its message; New hypothesis opens a fresh one.
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    expect(screen.getByLabelText(/^We believe/)).toHaveValue("");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a card", () => {
  it("suggests a verdict from the measured result and applies it only on a click", () => {
    seed(
      hyp("t", {
        believe: "trials convert",
        status: "running",
        target: { direction: "increase", value: 12, unit: "%", baseline: 10 },
      })
    );
    renderPage();
    const c = card("trials convert");
    expect(within(c).getByText("at least 12% (from 10%)")).toBeInTheDocument();
    const result = within(c).getByLabelText(/^Measured result/);
    fireEvent.change(result, { target: { value: "abc" } });
    fireEvent.blur(result);
    expect(within(c).getByText("Enter a number.")).toBeInTheDocument();
    expect(one("t")?.actual).toBeUndefined();

    fireEvent.change(result, { target: { value: "14" } });
    fireEvent.blur(result);
    expect(one("t")).toMatchObject({ actual: 14, status: "running" });
    expect(
      within(card("trials convert")).getByText(
        /Target met: 14% against at least 12% \(up 4 from 10%\)/
      )
    ).toBeInTheDocument();

    fireEvent.click(
      within(card("trials convert")).getByRole("button", {
        name: "Mark validated: “trials convert”",
      })
    );
    expect(one("t")).toMatchObject({ status: "validated", resolvedAt: TODAY });
    // Applied: no button to apply it again.
    expect(
      within(card("trials convert")).queryByRole("button", { name: /^Mark validated/ })
    ).toBeNull();
  });

  it("suggests invalidated when a fall misses, and blank clears the result (never 0)", () => {
    seed(
      hyp("d", {
        believe: "fewer days",
        status: "running",
        target: { direction: "decrease", value: 3, unit: "days" },
        actual: 4,
      })
    );
    renderPage();
    expect(
      within(card("fewer days")).getByText(/Target missed: 4 days against at most 3 days/)
    ).toBeInTheDocument();
    const result = within(card("fewer days")).getByLabelText(/^Measured result/);
    fireEvent.change(result, { target: { value: " " } });
    fireEvent.blur(result);
    expect(one("d")).not.toHaveProperty("actual");
  });

  it("logs a measured result as recorded and a cleared one apart, so Amr answers only a value", () => {
    seed(
      hyp("d", {
        believe: "fewer days",
        status: "running",
        target: { direction: "decrease", value: 3, unit: "days" },
        actual: 4,
      })
    );
    renderPage();
    const result = () => within(card("fewer days")).getByLabelText(/^Measured result/);
    fireEvent.change(result(), { target: { value: "2" } });
    fireEvent.blur(result());
    fireEvent.change(result(), { target: { value: "" } });
    fireEvent.blur(result());
    expect(one("d")).not.toHaveProperty("actual");
    expect(logs).toEqual([
      { action: "result_recorded", payload: { hypothesisId: "d", actual: 2 } },
      { action: "result_cleared", payload: { hypothesisId: "d" } },
    ]);
  });

  it("keeps a hand-off draft drafted until what we'll do and the metric are in", () => {
    seed(
      hyp("h", {
        believe: "pricing confuses buyers",
        willDo: "",
        successMetric: "",
        toLearn: "",
        sourceRef: { tool: "cynefin", id: "c1" },
      })
    );
    renderPage();
    const c = card("pricing confuses buyers");
    expect(
      within(c).getByText(/Needs detail: what we'll do and the success metric/)
    ).toBeInTheDocument();
    // Where it came from.
    expect(within(c).getByRole("link", { name: /From Cynefin/ })).toHaveAttribute(
      "href",
      "/cynefin"
    );

    fireEvent.change(within(c).getByLabelText(/^Status of/), { target: { value: "running" } });
    expect(one("h")?.status).toBe("drafted");
    expect(within(c).getByRole("alert")).toHaveTextContent(
      /Add what we'll do and the success metric before it moves on/
    );

    fireEvent.click(within(c).getByRole("button", { name: "Add the detail" }));
    // The editor: a blank "to learn" may stay blank on a draft that never had one.
    fireEvent.change(screen.getByLabelText(/^We will/), {
      target: { value: "interview five buyers" },
    });
    fireEvent.change(screen.getByLabelText(/^Success looks like/), {
      target: { value: "four of five get it" },
    });
    fireEvent.change(screen.getByLabelText(/^Status/), { target: { value: "running" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(one("h")).toMatchObject({
      status: "running",
      willDo: "interview five buyers",
      sourceRef: { tool: "cynefin", id: "c1" },
    });
  });

  it("filters to Needs detail and back", () => {
    seed(hyp("ok", { believe: "complete one" }), hyp("draft", { believe: "a draft", willDo: "" }));
    renderPage();
    fireEvent.click(screen.getByRole("radio", { name: "Needs detail (1)" }));
    expect(screen.queryByRole("article", { name: "complete one" })).toBeNull();
    expect(card("a draft")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(card("complete one")).toBeInTheDocument();
  });

  it("says the headline counts every hypothesis while a filter narrows the list", () => {
    seed(
      hyp("v", { believe: "an experiment", status: "validated", resolvedAt: ago(1) }),
      hyp("check", {
        believe: "a value check",
        status: "invalidated",
        resolvedAt: ago(1),
        shipped: { kind: "story", id: "s1", title: "Bulk invite", doneAt: ago(20) },
        checkOn: ago(2),
      })
    );
    renderPage();
    const note = /The filter doesn.t change these figures/;
    expect(screen.queryByText(note)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Value checks (1)" }));
    expect(screen.queryByRole("article", { name: "an experiment" })).toBeNull();
    // Still 1 of 2: the experiment counts while it is hidden.
    expect(screen.getByText(/^1 of 2 decisive tests held up \(50%\)\./)).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.queryByText(note)).toBeNull();
  });

  it("backdates the raised day but not into the future, and not past its result", () => {
    seed(
      hyp("r", {
        believe: "resolved one",
        status: "validated",
        raisedAt: ago(10),
        resolvedAt: ago(5),
      })
    );
    renderPage();
    const c = card("resolved one");
    const raised = within(c).getByLabelText(/^Raised on, resolved one/);
    fireEvent.change(raised, { target: { value: addDays(TODAY, 2) } });
    fireEvent.blur(raised);
    expect(one("r")?.raisedAt).toBe(ago(10));
    fireEvent.change(raised, { target: { value: ago(3) } });
    fireEvent.blur(raised);
    expect(one("r")?.raisedAt).toBe(ago(10));
    expect(within(c).getByText(/can't come before the day it was raised/)).toBeInTheDocument();
    fireEvent.change(raised, { target: { value: ago(30) } });
    fireEvent.blur(raised);
    expect(one("r")?.raisedAt).toBe(ago(30));

    const result = within(card("resolved one")).getByLabelText(/^Result on, resolved one/);
    fireEvent.change(result, { target: { value: ago(20) } });
    fireEvent.blur(result);
    expect(one("r")?.resolvedAt).toBe(ago(20));
  });

  it("moving back to running clears the result day but keeps what was learned", () => {
    seed(
      hyp("b", {
        believe: "back again",
        status: "invalidated",
        resolvedAt: ago(2),
        outcome: "It didn't move.",
      })
    );
    renderPage();
    fireEvent.change(within(card("back again")).getByLabelText(/^Status of/), {
      target: { value: "running" },
    });
    expect(one("b")).toMatchObject({ status: "running", outcome: "It didn't move." });
    expect(one("b")).not.toHaveProperty("resolvedAt");
    expect(within(card("back again")).getByLabelText("What we learned")).toHaveValue(
      "It didn't move."
    );
  });

  it("deletes with Undo, back in its place with its id", () => {
    seed(
      hyp("a", { believe: "first" }),
      hyp("b", { believe: "second" }),
      hyp("c", { believe: "third" })
    );
    renderPage();
    fireEvent.click(within(card("second")).getByRole("button", { name: "Delete second" }));
    expect(stored().map((h) => h.id)).toEqual(["a", "c"]);
    // History holds the id only, never what we believed (typed text).
    expect(logs.filter((l) => l.action === "hypothesis_removed").map((l) => l.payload)).toEqual([
      { hypothesisId: "b" },
    ]);
    undoLast();
    expect(stored().map((h) => h.id)).toEqual(["a", "b", "c"]);
  });

  it("keeps a legacy row as stored until it is edited", () => {
    const long = "x".repeat(2500);
    seed(
      hyp("legacy", {
        believe: "legacy one",
        description: long,
        raisedAt: "2026-01-05T09:00:00.000Z",
      })
    );
    renderPage();
    expect(card("legacy one")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit legacy one" }));
    fireEvent.change(screen.getByLabelText(/^We will/), { target: { value: "a new plan" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // The long text is kept; the stamp reads as its day.
    expect(one("legacy")).toMatchObject({
      willDo: "a new plan",
      description: long,
      raisedAt: "2026-01-05",
    });
  });
});

describe("the summary", () => {
  it("shows the rate the agent reads, and the time to learn only behind Advanced analysis", async () => {
    seed(
      hyp("v", { status: "validated", resolvedAt: ago(1) }),
      hyp("i", { status: "invalidated", resolvedAt: ago(1) }),
      hyp("n", { status: "inconclusive", resolvedAt: ago(1) }),
      hyp("o", { status: "running" })
    );
    renderPage();
    expect(
      screen.getByText(
        "1 of 2 decisive tests held up (50%); 1 inconclusive isn't counted; 1 still open."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 decisive · 1 inconclusive not counted")).toBeInTheDocument();
    expect(
      screen.getByText(/Record 2 more results to see how long tests take/)
    ).toBeInTheDocument();

    const agent = await run<{ validationRate: number | null; decisive: number; verdict: string }>(
      "list_state"
    );
    expect(agent.validationRate).toBe(validationRate(stored()).rate);
    expect(agent.verdict).toBe(
      "1 of 2 decisive tests held up (50%); 1 inconclusive isn't counted; 1 still open."
    );
  });

  it("reads — with no decisive result, on the page and for the agent", async () => {
    seed(hyp("n", { status: "inconclusive", resolvedAt: ago(1) }));
    renderPage();
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("no decisive result yet")).toBeInTheDocument();
    expect((await run<{ validationRate: number | null }>("list_state")).validationRate).toBeNull();
  });

  it("an agent's validated add stamps its result day, and the page counts it", async () => {
    const added = await run<{ added: boolean; id: string }>("add_hypothesis", {
      believe: "agents add",
      willDo: "w",
      toLearn: "l",
      successMetric: "s",
      status: "validated",
    });
    expect(added.added).toBe(true);
    expect(one(added.id)).toMatchObject({ status: "validated", resolvedAt: TODAY });
    renderPage();
    expect(screen.getByText("1 of 1 decisive test held up (100%).")).toBeInTheDocument();
  });

  it("reads the fixture's legacy rows as the agent does", async () => {
    seed(...HYPOTHESES.hypotheses);
    renderPage();
    expect(card("Teams will pay for a second seat")).toBeInTheDocument();
    expect(
      within(card("Teams will pay for a second seat")).getByText(
        /Target missed: 5.5% against at least 8%/
      )
    ).toBeInTheDocument();
    const agent = await run<{ validationRate: number | null; inconclusive: number }>("list_state");
    expect(agent).toMatchObject({ validationRate: null, inconclusive: 1 });
    expect(screen.getByText("no decisive result yet")).toBeInTheDocument();
  });
});

describe("first run, example and export", () => {
  it("offers the example from the empty state, and clears only it", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(stored().every((h) => isExampleId(h.id))).toBe(true);
    expect(stored()).toHaveLength(6);
    // The example's own numbers fill the summary.
    expect(
      screen.getByText(/1 of 2 decisive tests held up \(50%\)/, { selector: "p" })
    ).toBeInTheDocument();
    expect(screen.getByText("(the example)")).toBeInTheDocument();

    act(() => {
      ws().upsertHypothesisTracker({
        id: HYPOTHESIS_TRACKER_ID,
        hypotheses: [hyp("mine"), ...stored()],
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(stored().map((h) => h.id)).toEqual(["mine"]);
  });

  it("the example passes the form's own checks", async () => {
    const { validateHypothesis, hypothesisDraftFrom } = await import("@/lib/hypotheses/model");
    for (const h of buildExample(TODAY)) {
      expect(validateHypothesis(hypothesisDraftFrom(h), TODAY).ok, h.id).toBe(true);
    }
  });

  it("exports Markdown with the verdict, the rate and each hypothesis's detail", () => {
    const list = [
      hyp("v", {
        believe: "exports get used",
        status: "validated",
        resolvedAt: ago(1),
        target: { direction: "increase", value: 50, unit: "%" },
        actual: 70,
        outcome: "Used twice or more.",
        sourceRef: { tool: "riskiest-assumption", id: "a1" },
      }),
      hyp("n", { believe: "unclear", status: "inconclusive", resolvedAt: ago(1) }),
      hyp("d", { believe: "a draft", willDo: "", successMetric: "" }),
    ];
    const md = hypothesesToMarkdown(list, rateOf(countedRows(list)));
    expect(md).toContain("# Hypothesis Tracker");
    expect(md).toContain(
      "> 1 of 1 decisive test held up (100%); 1 inconclusive isn't counted; 1 still open."
    );
    expect(md).toContain(
      "Validation rate: 100% (1 of 1 decisive; inconclusive results aren't counted)"
    );
    expect(md).toContain("## Validated (1)");
    expect(md).toContain("- **Target:** at least 50%");
    expect(md).toContain("- **Measured:** 70%");
    expect(md).toContain("Suggested verdict: validated.");
    expect(md).toContain("- **Source:** From riskiest assumption");
    expect(md).toContain("- **Needs detail:** what we'll do and the success metric");
    expect(hypothesesToMarkdown([], rateOf(countedRows([])))).toContain("No hypotheses yet.");
  });

  it("passes the same Markdown to the export button", () => {
    seed(hyp("a", { believe: "on screen" }));
    renderPage();
    expect(screen.getByTestId("export-markdown").textContent).toContain("### We believe on screen");
  });
});

describe("after review", () => {
  let frames: FrameRequestCallback[] = [];
  beforeEach(() => {
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  });
  afterEach(() => vi.unstubAllGlobals());
  /** Runs the frames the page asked for, after React has rendered. */
  const nextFrame = () => act(() => frames.splice(0).forEach((f) => f(0)));
  const measured = (over: Partial<Hypothesis> = {}) =>
    hyp("m", {
      believe: "measured one",
      status: "running",
      target: { direction: "increase", value: 12, unit: "%", baseline: 10 },
      actual: 14,
      ...over,
    });

  it("lets a measured hypothesis drop its target: the result shows why until it is cleared", () => {
    seed(measured());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit measured one" }));
    fireEvent.change(screen.getByLabelText(/^The number should/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/^Target/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/^Baseline/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(one("m")?.target).toBeDefined();
    // The refused result stays on screen with its reason, and takes focus.
    const result = screen.getByLabelText(/^Measured result/);
    expect(result).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Set a target first/)).toBeInTheDocument();
    expect(screen.getByText("Clear it to save without a target.")).toBeInTheDocument();
    expect(document.activeElement).toBe(result);
    fireEvent.change(result, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(one("m")).not.toHaveProperty("target");
    expect(one("m")).not.toHaveProperty("actual");
  });

  it("keeps the result field while it holds a value, and hides it once blank with no target", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "New hypothesis" }));
    expect(screen.queryByLabelText(/^Measured result/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/^The number should/), {
      target: { value: "increase" },
    });
    fireEvent.change(screen.getByLabelText(/^Measured result/), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText(/^The number should/), { target: { value: "" } });
    // Typed, then the direction cleared: still shown, so its error can be seen.
    expect(screen.getByLabelText(/^Measured result/)).toHaveValue("3");
    fireEvent.change(screen.getByLabelText(/^Measured result/), { target: { value: "" } });
    expect(screen.queryByLabelText(/^Measured result/)).toBeNull();
  });

  it("says why “What we learned” waits on a result with no day, and saves it once the day is in", () => {
    // The old add_hypothesis left a result status without its day.
    seed(hyp("l", { believe: "legacy result", status: "validated" }));
    renderPage();
    const learned = within(card("legacy result")).getByLabelText("What we learned");
    fireEvent.change(learned, { target: { value: "It held." } });
    fireEvent.blur(learned);
    expect(one("l")).not.toHaveProperty("outcome");
    expect(
      within(card("legacy result")).getByText(
        "Not saved yet. Pick the day the test gave its result."
      )
    ).toBeInTheDocument();
    const day = within(card("legacy result")).getByLabelText(/^Result on, legacy result/);
    fireEvent.change(day, { target: { value: ago(2) } });
    fireEvent.blur(day);
    expect(one("l")).toMatchObject({ resolvedAt: ago(2), outcome: "It held." });
    expect(within(card("legacy result")).queryByText(/Not saved yet/)).toBeNull();
  });

  it("drops the held words when the editor opens, so they never overwrite its save", () => {
    seed(hyp("l", { believe: "legacy result", status: "validated", outcome: "First take." }));
    renderPage();
    const learned = within(card("legacy result")).getByLabelText("What we learned");
    fireEvent.change(learned, { target: { value: "Typed on the card." } });
    fireEvent.blur(learned);
    expect(one("l")?.outcome).toBe("First take.");
    fireEvent.click(screen.getByRole("button", { name: "Edit legacy result" }));
    fireEvent.change(screen.getByLabelText(/^Result on/), { target: { value: ago(2) } });
    fireEvent.change(screen.getByLabelText("What we learned"), {
      target: { value: "From the editor." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(one("l")).toMatchObject({ resolvedAt: ago(2), outcome: "From the editor." });
  });

  it("marks a result on an agent's raised day that is the user's tomorrow", async () => {
    const tomorrow = addDays(TODAY, 1) as string;
    seed(measured({ raisedAt: tomorrow }));
    renderPage();
    fireEvent.click(
      within(card("measured one")).getByRole("button", { name: "Mark validated: “measured one”" })
    );
    expect(one("m")).toMatchObject({ status: "validated", resolvedAt: tomorrow });
  });

  it("moves focus to the status once “Mark validated” is applied and its button goes", () => {
    seed(measured());
    renderPage();
    fireEvent.click(
      within(card("measured one")).getByRole("button", { name: "Mark validated: “measured one”" })
    );
    nextFrame();
    expect(document.activeElement).toBe(
      within(card("measured one")).getByLabelText("Status of measured one")
    );
  });

  it("keeps a status another tab set while the editor was open, and writes what was edited", () => {
    seed(hyp("two", { believe: "two tabs", raisedAt: ago(5) }));
    renderPage();
    fireEvent.click(within(card("two tabs")).getByRole("button", { name: "Edit two tabs" }));
    act(() => seed({ ...one("two")!, status: "running", toLearn: "learned there" }));
    fireEvent.change(screen.getByDisplayValue("do a thing"), {
      target: { value: "do another thing" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(one("two")).toMatchObject({
      status: "running",
      toLearn: "learned there",
      willDo: "do another thing",
    });
  });

  it("saves a status set back to what it was before another tab changed it", () => {
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const edit = () =>
      fireEvent.click(within(card("two tabs")).getByRole("button", { name: "Edit two tabs" }));
    const drafted = hyp("two", { believe: "two tabs", status: "drafted", raisedAt: ago(5) });
    seed(drafted);
    renderPage();
    edit();
    act(() => seed({ ...drafted, status: "running", toLearn: "learned there" }));
    expect(screen.getByLabelText("Status")).toHaveValue("running");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "drafted" } });
    save();
    expect(one("two")).toMatchObject({ status: "drafted", toLearn: "learned there" });
    // Saved with nothing typed, the other tab's change stays.
    edit();
    act(() => seed({ ...drafted, status: "running" }));
    save();
    expect(one("two")).toMatchObject({ status: "running" });
  });

  it("keeps a day with a result and a measured number with a target, whichever tab set them", () => {
    const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
    seed(hyp("two", { believe: "two tabs", status: "validated", resolvedAt: ago(3) }));
    renderPage();
    const edit = () =>
      fireEvent.click(within(card("two tabs")).getByRole("button", { name: "Edit two tabs" }));
    // Reopened in the other tab, so its day went; the open form shows that, and
    // marked again here it closes today.
    edit();
    act(() => seed(hyp("two", { believe: "two tabs", status: "running" })));
    expect(screen.getByLabelText("Status")).toHaveValue("running");
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "invalidated" } });
    save();
    expect(one("two")).toMatchObject({ status: "invalidated", resolvedAt: ago(0) });
    // Measured in the other tab, while the target is taken out here.
    const target = { direction: "increase" as const, value: 5, unit: "%" };
    act(() => seed(hyp("two", { believe: "two tabs", status: "running", target })));
    edit();
    act(() => seed({ ...one("two")!, actual: 7 }));
    fireEvent.change(screen.getByLabelText("The number should"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/^Target/), { target: { value: "" } });
    // The number measured there shows here: it isn't dropped without a word.
    expect(screen.getByLabelText(/^Measured result/)).toHaveValue("7");
    save();
    expect(one("two")).toMatchObject({ target, actual: 7 });
    fireEvent.change(screen.getByLabelText(/^Measured result/), { target: { value: "" } });
    save();
    expect(one("two")).not.toHaveProperty("target");
    expect(one("two")).not.toHaveProperty("actual");
  });

  it("moves focus to the filter once Show all is pressed and goes", () => {
    seed(hyp("a", { believe: "an a" }), hyp("b", { believe: "a b" }));
    renderPage();
    fireEvent.click(screen.getByRole("radio", { name: "Validated (0)" }));
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "All (2)" }));
  });

  it("says the Open count leaves the example out while it sits next to the team's rows", () => {
    seed(...buildExample(TODAY), hyp("mine", { status: "running" }));
    const { unmount } = renderPage();
    expect(screen.getByText("drafted or running, examples not counted")).toBeInTheDocument();
    unmount();
    seed(hyp("mine", { status: "running" }));
    renderPage();
    expect(screen.getByText("drafted or running")).toBeInTheDocument();
  });

  it("gives the AI prompt “—” instead of 0% with no decisive result", () => {
    seed(hyp("n", { status: "inconclusive", resolvedAt: ago(1) }));
    const { unmount } = renderPage();
    const text = screen.getByTestId("ai-prompts").textContent ?? "";
    expect(text).toContain("Validation rate: — (no decisive result yet)");
    expect(text).not.toContain("Validation rate: 0%");
    unmount();
    seed(hyp("v", { status: "validated", resolvedAt: ago(1) }));
    renderPage();
    expect(screen.getByTestId("ai-prompts").textContent).toContain("Validation rate: 100%");
  });
});

/* ── Value validated (P2.5) ─────────────────────────────────────────── */

describe("value checks, the A/B line and the kind filter", () => {
  const shipped = {
    kind: "story" as const,
    id: "s-done",
    title: "Onboarding tour",
    doneAt: ago(40),
  };
  const metric = (over: Partial<ProductMetric> = {}): ProductMetric => ({
    id: "m1",
    name: "Activated teams",
    unit: "%",
    direction: "increase",
    baseline: 20,
    target: 30,
    readings: [
      { id: "r1", date: ago(45), value: 21 },
      { id: "r2", date: ago(5), value: 27 },
    ],
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...over,
  });
  const abTest = (over: Partial<AbTest> = {}): AbTest => ({
    id: "t1",
    name: "Shorter form",
    hypothesisId: "h-ab",
    plan: {
      baseline: 0.1,
      mde: 0.2,
      mdeMode: "relative",
      confidence: 0.95,
      power: 0.8,
      sided: "two",
    },
    variants: [
      { id: "a", name: "A", visitors: 4020, conversions: 402 },
      { id: "b", name: "B", visitors: 3980, conversions: 477 },
    ],
    status: "done",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    ...over,
  });
  const logged = (action: string) => logs.filter((l) => l.action === action);

  beforeEach(() => {
    useWorkspaceStore.setState({
      stories: [],
      epicRoadmaps: [],
      productMetrics: [],
      okrs: [],
      abTests: [],
    });
    window.history.replaceState(null, "", "/hypothesis-tracker");
  });

  it("lists shipped work to check, and adds a value check on it once the form passes", () => {
    useWorkspaceStore.setState({
      stories: [
        { id: "s-new", title: "Bulk invite", status: "done", doneAt: `${ago(3)}T12:00:00` },
        { id: "s-open", title: "Still going", status: "in_progress" },
      ],
    });
    renderPage();
    const panel = screen.getByRole("list", { name: "Shipped work to check" });
    expect(within(panel).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(within(panel).getByRole("button", { name: "Check its value: Bulk invite" }));
    expect(screen.getByLabelText(/^We believe/)).toHaveValue(
      "shipping “Bulk invite” gave people the value we expected"
    );
    fireEvent.click(screen.getByRole("button", { name: "Add value check" }));
    expect(screen.getByText(/Say how you'll tell/)).toBeInTheDocument();
    expect(stored()).toEqual([]);
    fireEvent.change(screen.getByLabelText("How you'll tell"), {
      target: { value: "fewer invite questions to support" },
    });
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Look after" })).getByRole("radio", {
        name: "14 days",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Add value check" }));
    const [h] = stored();
    expect(h).toMatchObject({
      status: "running",
      shipped: { kind: "story", id: "s-new", title: "Bulk invite", doneAt: ago(3) },
      checkOn: addDays(ago(3), 14),
      measuredBy: { kind: "words", note: "fewer invite questions to support" },
    });
    expect(logged("value_check_added")[0].payload).toEqual({
      hypothesisId: h.id,
      kind: "story",
      id: "s-new",
    });
    // Checked now: it leaves the list.
    expect(screen.queryByRole("list", { name: "Shipped work to check" })).toBeNull();
    expect(within(card(h.believe)).getByText(/^Shipped “Bulk invite” on/)).toBeInTheDocument();
  });

  /** A row that leaves `room` bytes in the tracker's one synced row beside `others`. */
  const nearlyFull = (others: Hypothesis[] = [], room = 100): Hypothesis => {
    const pad = (padding: string) => ({ ...hyp("big", { believe: "a big one" }), padding });
    const used = jsonBytes({ id: HYPOTHESIS_TRACKER_ID, hypotheses: [...others, pad("")] });
    return pad("x".repeat(ENTITY_ROW_MAX_BYTES - room - used)) as Hypothesis;
  };

  it("keeps a value check out of a full tracker, saying so and keeping what was typed", () => {
    useWorkspaceStore.setState({
      stories: [
        { id: "s-new", title: "Bulk invite", status: "done", doneAt: `${ago(3)}T12:00:00` },
      ],
    });
    const big = nearlyFull();
    seed(big);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Check its value: Bulk invite" }));
    fireEvent.change(screen.getByLabelText("How you'll tell"), {
      target: { value: "fewer invite questions" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add value check" }));
    expect(stored()).toEqual([big]);
    expect(screen.getByRole("alert")).toHaveTextContent(TRACKER_FULL);
    expect(screen.getByLabelText("How you'll tell")).toHaveValue("fewer invite questions");
    expect(logged("value_check_added")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps an A/B result out of a full tracker, and says so", async () => {
    useWorkspaceStore.setState({ abTests: [abTest()] });
    const h = hyp("h-ab", {
      believe: "short forms convert",
      status: "running",
      target: { direction: "increase", value: 11.5, unit: "%", baseline: 10 },
    });
    seed(h, nearlyFull([h]));
    renderPage();
    fireEvent.click(
      within(card("short forms convert")).getByRole("button", {
        name: "Use the A/B result: “short forms convert”",
      })
    );
    expect(one("h-ab")).not.toHaveProperty("outcome");
    expect(logged("ab_result_used")).toEqual([]);
    await waitFor(() => expect(screen.getByTestId("live-polite")).toHaveTextContent(TRACKER_FULL));
  });

  describe("focus", () => {
    let frames: FrameRequestCallback[] = [];
    beforeEach(() => {
      frames = [];
      vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    });
    afterEach(() => vi.unstubAllGlobals());
    /** Runs the frames the page asked for, after React has rendered. */
    const nextFrame = () => act(() => frames.splice(0).forEach((f) => f(0)));
    const checkButton = (title: string) =>
      screen.getByRole("button", { name: `Check its value: ${title}` });
    const fillAndAdd = () => {
      fireEvent.change(screen.getByLabelText("How you'll tell"), {
        target: { value: "fewer questions" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Add value check" }));
    };

    it("goes back to the shipped item on Cancel, to the next one on a save, then to the new card", () => {
      useWorkspaceStore.setState({
        stories: [
          { id: "s1", title: "Bulk invite", status: "done", doneAt: `${ago(3)}T12:00:00` },
          { id: "s2", title: "Search", status: "done", doneAt: `${ago(5)}T12:00:00` },
        ],
      });
      renderPage();
      fireEvent.click(checkButton("Bulk invite"));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      nextFrame();
      expect(document.activeElement).toBe(checkButton("Bulk invite"));

      fireEvent.click(checkButton("Bulk invite"));
      fillAndAdd();
      nextFrame();
      expect(document.activeElement).toBe(checkButton("Search"));

      fireEvent.click(checkButton("Search"));
      fillAndAdd();
      nextFrame();
      const added = stored().find((h) => h.shipped?.id === "s2") as Hypothesis;
      expect(screen.queryByRole("list", { name: "Shipped work to check" })).toBeNull();
      expect(document.activeElement).toBe(
        within(card(added.believe)).getByRole("button", { name: `Edit ${added.believe}` })
      );
    });

    it("goes back to Set it or Change when the card's Measured by editor closes", () => {
      seed(hyp("e", { believe: "an experiment" }));
      renderPage();
      const setIt = () =>
        within(card("an experiment")).getByRole("button", {
          name: /how “an experiment” is measured/,
        });
      fireEvent.click(setIt());
      fireEvent.click(within(card("an experiment")).getByRole("button", { name: "Cancel" }));
      expect(document.activeElement).toBe(setIt());
      fireEvent.click(setIt());
      fireEvent.change(within(card("an experiment")).getByLabelText("How you'll tell"), {
        target: { value: "fewer refunds" },
      });
      fireEvent.click(within(card("an experiment")).getByRole("button", { name: "Save measure" }));
      expect(one("e")?.measuredBy).toEqual({ kind: "words", note: "fewer refunds" });
      expect(document.activeElement).toBe(setIt());
      expect(setIt()).toHaveTextContent("Change");
    });
  });

  it("keeps focus by the measure once a reading or an A/B result is used and its button goes", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame"] });
    try {
      useWorkspaceStore.setState({ productMetrics: [metric()], abTests: [abTest()] });
      seed(
        hyp("v", {
          believe: "from a metric",
          status: "running",
          shipped,
          checkOn: ago(10),
          measuredBy: { kind: "metric", metricId: "m1" },
          target: { direction: "increase", value: 25, unit: "%", baseline: 21 },
        }),
        hyp("h-ab", {
          believe: "from a test",
          status: "running",
          target: { direction: "increase", value: 11.5, unit: "%", baseline: 10 },
        })
      );
      renderPage();
      const press = (title: string, name: RegExp) => {
        const b = within(card(title)).getByRole("button", { name });
        b.focus();
        fireEvent.click(b);
        act(() => vi.runAllTimers());
        expect(document.activeElement).toBe(
          within(card(title)).getByRole("button", { name: /is measured$/ })
        );
      };
      press("from a metric", /^Read the metric/);
      press("from a test", /^Use the A\/B result/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps focus on the card when a reading is taken while its measure is being changed", () => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame"] });
    try {
      useWorkspaceStore.setState({ productMetrics: [metric()] });
      seed(
        hyp("v", {
          believe: "from a metric",
          status: "running",
          shipped,
          checkOn: ago(10),
          measuredBy: { kind: "metric", metricId: "m1" },
          target: { direction: "increase", value: 25, unit: "%", baseline: 21 },
        })
      );
      renderPage();
      const on = within(card("from a metric"));
      fireEvent.click(on.getByRole("button", { name: /is measured$/ }));
      act(() => vi.runAllTimers());
      fireEvent.click(on.getByRole("button", { name: /^Read the metric/ }));
      act(() => vi.runAllTimers());
      expect(document.activeElement).toBe(on.getByRole("button", { name: "Edit from a metric" }));
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks a check Due past its day, and reads the metric into the result with Undo", () => {
    useWorkspaceStore.setState({ productMetrics: [metric()] });
    seed(
      hyp("v", {
        believe: "the tour activates teams",
        status: "running",
        shipped,
        checkOn: ago(10),
        measuredBy: { kind: "metric", metricId: "m1" },
        target: { direction: "increase", value: 25, unit: "%", baseline: 21 },
      })
    );
    renderPage();
    const c = card("the tour activates teams");
    expect(within(c).getByText("Due")).toBeInTheDocument();
    expect(
      within(c).getByText("Measured by Activated teams (a product metric)")
    ).toBeInTheDocument();
    expect(within(c).getByText(`Activated teams read 27% on ${ago(5)}`)).toBeInTheDocument();
    fireEvent.click(
      within(c).getByRole("button", { name: "Read the metric: “the tour activates teams”" })
    );
    expect(one("v")?.actual).toBe(27);
    expect(logged("result_recorded")[0].payload).toEqual({ hypothesisId: "v", actual: 27 });
    expect(within(card("the tour activates teams")).queryByText("Due")).toBeNull();
    undoLast();
    expect(one("v")).not.toHaveProperty("actual");
    // Undo logs nothing: Amr answers only a recorded value.
    expect(logs.filter((l) => l.action.startsWith("result_"))).toHaveLength(1);
  });

  it("asks for a target before it can read the metric", () => {
    useWorkspaceStore.setState({ productMetrics: [metric()] });
    seed(
      hyp("v", {
        believe: "no number",
        shipped,
        checkOn: ago(10),
        measuredBy: { kind: "metric", metricId: "m1" },
      })
    );
    renderPage();
    expect(
      within(card("no number")).getByText("Set a target to read the metric.")
    ).toBeInTheDocument();
  });

  it("filters by kind, and the value line counts only the checks", () => {
    seed(
      hyp("v", { believe: "a check", shipped, status: "validated", resolvedAt: ago(1) }),
      hyp("e", { believe: "an experiment", status: "invalidated", resolvedAt: ago(1) })
    );
    renderPage();
    expect(screen.getByText("Value validated: 1 of 1 decisive (100%)")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 decisive tests held up (50%).")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Value checks (1)" }));
    expect(screen.getByRole("article", { name: "a check" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "an experiment" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Experiments (1)" }));
    expect(screen.getByRole("article", { name: "an experiment" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("hides the kind filter while nothing is a value check", () => {
    seed(hyp("e", { believe: "an experiment" }));
    renderPage();
    expect(screen.queryByRole("radiogroup", { name: "Kind of hypothesis" })).toBeNull();
  });

  it("opens New hypothesis for a ?metric= link, measured by it, its target blank once the reading meets it", async () => {
    useWorkspaceStore.setState({ productMetrics: [metric({ target: 26 })] });
    window.history.replaceState(null, "", "/hypothesis-tracker?metric=m1");
    renderPage();
    expect(await screen.findByText("Measured by Activated teams.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^The number should/)).toHaveValue("increase");
    expect(screen.getByLabelText(/^Unit/)).toHaveValue("%");
    expect(screen.getByLabelText(/^Baseline/)).toHaveValue("27");
    expect(screen.getByLabelText(/^Target/)).toHaveValue("");
    expect(window.location.search).toBe("");
    fireEvent.change(screen.getByLabelText(/^We believe/), { target: { value: "tours activate" } });
    fireEvent.change(screen.getByLabelText(/^We will/), { target: { value: "ship a tour" } });
    fireEvent.change(screen.getByLabelText(/^To learn/), { target: { value: "if it helps" } });
    fireEvent.change(screen.getByLabelText(/^Target/), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Add hypothesis" }));
    expect(stored()[0]).toMatchObject({
      believe: "tours activate",
      measuredBy: { kind: "metric", metricId: "m1" },
      target: { direction: "increase", value: 30, unit: "%", baseline: 27 },
    });
    expect(logged("measured_by_set")[0].payload).toEqual({
      hypothesisId: stored()[0].id,
      kind: "metric",
    });
  });

  it("fills the target from a ?metric= link when it is past the latest reading", async () => {
    useWorkspaceStore.setState({ productMetrics: [metric()] });
    window.history.replaceState(null, "", "/hypothesis-tracker?metric=m1");
    renderPage();
    await screen.findByText("Measured by Activated teams.");
    expect(screen.getByLabelText(/^Target/)).toHaveValue("30");
  });

  it("shows a measure set in another tab in an open Measured by editor, unless one is picked here", () => {
    useWorkspaceStore.setState({ productMetrics: [metric()] });
    const measured = (measuredBy: Hypothesis["measuredBy"]) =>
      hyp("e", { believe: "an experiment", measuredBy });
    seed(measured({ kind: "words", note: "fewer calls" }));
    renderPage();
    const c = card("an experiment");
    const open = () =>
      fireEvent.click(within(c).getByRole("button", { name: /how “an experiment” is measured/ }));
    const save = () => fireEvent.click(within(c).getByRole("button", { name: "Save measure" }));
    open();
    act(() => seed(measured({ kind: "metric", metricId: "m1" })));
    expect(within(c).getByLabelText("Product metric")).toHaveValue("m1");
    save();
    // An untouched Save puts nothing old back.
    expect(one("e")?.measuredBy).toEqual({ kind: "metric", metricId: "m1" });

    act(() => seed(measured({ kind: "words", note: "fewer calls" })));
    open();
    fireEvent.change(within(c).getByLabelText("How you'll tell"), {
      target: { value: "fewer refunds" },
    });
    act(() => seed(measured({ kind: "metric", metricId: "m1" })));
    expect(within(c).getByLabelText("How you'll tell")).toHaveValue("fewer refunds");
    save();
    expect(one("e")?.measuredBy).toEqual({ kind: "words", note: "fewer refunds" });
  });

  it("sets how any hypothesis is measured, from its card", () => {
    seed(hyp("e", { believe: "an experiment" }));
    renderPage();
    const c = card("an experiment");
    expect(within(c).getByText("Measured by: not set")).toBeInTheDocument();
    // Its name starts with the visible "Set it", so speech input can say it.
    const setIt = within(c).getByRole("button", {
      name: "Set it: how “an experiment” is measured",
    });
    expect(setIt).toHaveTextContent("Set it");
    fireEvent.click(setIt);
    fireEvent.click(within(c).getByRole("button", { name: "Save measure" }));
    expect(within(c).getByText(/Say how you'll tell/)).toBeInTheDocument();
    fireEvent.change(within(c).getByLabelText("How you'll tell"), {
      target: { value: "fewer refunds" },
    });
    fireEvent.click(within(c).getByRole("button", { name: "Save measure" }));
    expect(one("e")?.measuredBy).toEqual({ kind: "words", note: "fewer refunds" });
    expect(logged("measured_by_set")[0].payload).toEqual({ hypothesisId: "e", kind: "words" });
    expect(
      within(card("an experiment")).getByText("Measured by fewer refunds")
    ).toBeInTheDocument();
    expect(
      within(card("an experiment")).getByRole("button", {
        name: "Change how “an experiment” is measured",
      })
    ).toHaveTextContent("Change");
  });

  it("shows the linked A/B test and uses its result with Undo, setting the number only when it is in", () => {
    useWorkspaceStore.setState({ abTests: [abTest()] });
    seed(
      hyp("h-ab", {
        believe: "short forms convert",
        status: "running",
        target: { direction: "increase", value: 11.5, unit: "%", baseline: 10 },
      })
    );
    renderPage();
    const c = card("short forms convert");
    expect(
      within(c).getByText(/^A\/B test: Shorter form · B converted better than A by 2\.0 points/)
    ).toBeInTheDocument();
    fireEvent.click(
      within(c).getByRole("button", { name: "Use the A/B result: “short forms convert”" })
    );
    expect(one("h-ab")).toMatchObject({ status: "running", actual: 11.98 });
    expect(one("h-ab")?.outcome).toMatch(/^A\/B test “Shorter form”: B converted better/);
    expect(logged("ab_result_used")[0].payload).toEqual({ hypothesisId: "h-ab", testId: "t1" });
    expect(logged("result_recorded")[0].payload).toEqual({ hypothesisId: "h-ab", actual: 11.98 });
    // Used: the button goes, and the card suggests its own verdict.
    expect(
      within(card("short forms convert")).queryByRole("button", { name: /^Use the A\/B result/ })
    ).toBeNull();
    expect(
      within(card("short forms convert")).getByText(/Suggested verdict: validated\./)
    ).toBeInTheDocument();
    undoLast();
    expect(one("h-ab")).not.toHaveProperty("actual");
    expect(one("h-ab")).not.toHaveProperty("outcome");
    expect(logged("result_recorded")).toHaveLength(1);
  });

  it("takes back only the A/B result: a verdict and a note written since stay", () => {
    useWorkspaceStore.setState({ abTests: [abTest()] });
    seed(
      hyp("h-ab", {
        believe: "short forms convert",
        status: "running",
        target: { direction: "increase", value: 11.5, unit: "%", baseline: 10 },
        outcome: "Asked ten shops",
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Use the A\/B result/ }));
    const used = one("h-ab")!;
    expect(used.actual).toBe(11.98);
    act(() =>
      ws().upsertHypothesisTracker({
        id: HYPOTHESIS_TRACKER_ID,
        hypotheses: [
          { ...used, status: "validated", outcome: `${used.outcome}\n\nKeep the short form` },
        ],
      })
    );
    undoLast();
    expect(one("h-ab")).not.toHaveProperty("actual");
    expect(one("h-ab")).toMatchObject({
      status: "validated",
      outcome: "Asked ten shops\n\nKeep the short form",
    });
  });

  it("takes back only the number read from a metric, and not one typed since", () => {
    useWorkspaceStore.setState({ productMetrics: [metric()] });
    const v = hyp("v", {
      believe: "the tour activates teams",
      status: "running",
      shipped,
      checkOn: ago(10),
      measuredBy: { kind: "metric", metricId: "m1" },
      target: { direction: "increase", value: 25, unit: "%", baseline: 21 },
    });
    seed(v);
    renderPage();
    const read = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Read the metric: “the tour activates teams”" })
      );
    const change = (over: Partial<Hypothesis>) =>
      act(() =>
        ws().upsertHypothesisTracker({
          id: HYPOTHESIS_TRACKER_ID,
          hypotheses: [{ ...one("v")!, ...over }],
        })
      );
    read();
    change({ status: "validated" });
    undoLast();
    expect(one("v")).toEqual({ ...v, status: "validated" });
    change({ status: "running" });
    read();
    change({ actual: 29 });
    undoLast();
    expect(one("v")?.actual).toBe(29);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toMatch(/^Not undone: the result of/);
  });

  it("adds only the sentence while the A/B test is short of its plan", () => {
    useWorkspaceStore.setState({
      abTests: [
        abTest({
          variants: [
            { id: "a", name: "A", visitors: 1000, conversions: 100 },
            { id: "b", name: "B", visitors: 1000, conversions: 140 },
          ],
        }),
      ],
    });
    seed(
      hyp("h-ab", {
        believe: "short forms convert",
        target: { direction: "increase", value: 11.5, unit: "%" },
      })
    );
    renderPage();
    const c = card("short forms convert");
    expect(
      within(c).getByText(/Too early to call: 1,000 of 3,841 per variant/)
    ).toBeInTheDocument();
    fireEvent.click(
      within(c).getByRole("button", { name: "Use the A/B result: “short forms convert”" })
    );
    expect(one("h-ab")).not.toHaveProperty("actual");
    // The early look is written as one, never as a result.
    expect(one("h-ab")?.outcome).toMatch(
      /^A\/B test “Shorter form”: Too early to call: 1,000 of 3,841 per variant\. So far: B converted better/
    );
    expect(logged("result_recorded")).toEqual([]);
  });

  /** A test whose versions got `av` and `bv` visitors, `ac` and `bc` of them converting. */
  const ran = (av: number, ac: number, bv: number, bc: number) =>
    abTest({
      variants: [
        { id: "a", name: "A", visitors: av, conversions: ac },
        { id: "b", name: "B", visitors: bv, conversions: bc },
      ],
    });
  const twelve = (over: Partial<Hypothesis> = {}) =>
    hyp("h-ab", {
      believe: "short forms convert",
      status: "running",
      target: { direction: "increase", value: 12, unit: "%", baseline: 10 },
      ...over,
    });

  it("suggests what B against A says when B's own rate would say the opposite", () => {
    // Both versions ran in a good season: B is past the 12% wanted, and lost to A.
    useWorkspaceStore.setState({ abTests: [ran(5000, 700, 5000, 625)] });
    seed(twelve());
    renderPage();
    expect(
      within(card("short forms convert")).getByText(
        "B did worse than A by 1.5 points, where 2 points better were wanted. Suggested verdict: invalidated."
      )
    ).toBeInTheDocument();
    fireEvent.click(
      within(card("short forms convert")).getByRole("button", { name: /^Use the A\/B result/ })
    );
    expect(one("h-ab")?.outcome).toMatch(/B converted worse than A .* B 12\.5% against A 14%\.$/);
    // "Target met" is never written over a B that lost.
    expect(one("h-ab")).not.toHaveProperty("actual");
    expect(logged("result_recorded")).toEqual([]);
    expect(within(card("short forms convert")).queryByText(/Target met/)).toBeNull();
    fireEvent.click(
      within(card("short forms convert")).getByRole("button", {
        name: "Mark invalidated: “short forms convert”",
      })
    );
    expect(one("h-ab")?.status).toBe("invalidated");
  });

  it("says the verdict once when the measured result gives the same one", () => {
    useWorkspaceStore.setState({ abTests: [abTest()] });
    seed(
      twelve({
        target: { direction: "increase", value: 11.5, unit: "%", baseline: 10 },
        actual: 11.98,
      })
    );
    renderPage();
    const c = card("short forms convert");
    expect(within(c).getAllByText(/Suggested verdict: validated\./)).toHaveLength(1);
    expect(within(c).getAllByRole("button", { name: /^Mark validated/ })).toHaveLength(1);
    expect(
      within(c).getByText("B did better than A by 1.98 points, and 1.5 were wanted.")
    ).toBeVisible();
  });

  it("drops a “Target met” an older card took from a B that lost", () => {
    useWorkspaceStore.setState({ abTests: [ran(5000, 700, 5000, 625)] });
    seed(twelve({ actual: 12.5 }));
    renderPage();
    const c = card("short forms convert");
    expect(within(c).queryByText(/^Target met/)).toBeNull();
    expect(within(c).queryByRole("button", { name: /^Mark validated/ })).toBeNull();
    expect(within(c).getByRole("button", { name: /^Mark invalidated/ })).toBeInTheDocument();
  });

  it("reads the newest full test, names an earlier one that disagrees and one still to run", () => {
    const won = {
      ...ran(5000, 500, 5000, 620),
      id: "won",
      name: "First try",
      startedOn: "2026-09-01",
      endedOn: "2026-09-20",
      // Renamed last: the last edit isn't a newer result.
      updatedAt: "2026-10-20T00:00:00.000Z",
    };
    const lost = {
      ...ran(5000, 700, 5000, 625),
      startedOn: "2026-10-01",
      endedOn: "2026-10-14",
    };
    const planned = {
      ...ran(0, 0, 0, 0),
      id: "next",
      name: "Shorter form, again",
      status: "planned" as const,
      createdAt: "2026-10-19T00:00:00.000Z",
    };
    useWorkspaceStore.setState({ abTests: [won, lost, planned] });
    seed(twelve({ actual: 12.5 }));
    renderPage();
    const c = card("short forms convert");
    expect(
      within(c).getByText(/^B did worse than A by 1\.5 points.* Suggested verdict: invalidated\.$/)
    ).toBeVisible();
    expect(
      within(c).getByText(
        "An earlier test, “First try”, says validated: B did better than A by 2.4 points, and 2 were wanted."
      )
    ).toBeVisible();
    expect(within(c).getByText("Also linked: “Shorter form, again”.")).toBeVisible();
    expect(within(c).queryByText(/Target met/)).toBeNull();
    expect(within(c).queryByRole("button", { name: /^Mark validated/ })).toBeNull();
  });

  it("offers nothing to use from a test whose visitors didn't split as planned", () => {
    useWorkspaceStore.setState({ abTests: [ran(5000, 500, 4500, 563)] });
    seed(twelve());
    renderPage();
    const c = card("short forms convert");
    expect(within(c).getByText(/Don't read this result yet: 5,000 against 4,500/)).toBeVisible();
    expect(within(c).queryByRole("button", { name: /^Use the A\/B result/ })).toBeNull();
    expect(within(c).queryByText(/Suggested verdict|converted better/)).toBeNull();
  });

  it("offers to plan an A/B test for a running hypothesis with a % target and no test", () => {
    seed(
      hyp("h1", {
        believe: "trials convert",
        status: "running",
        target: { direction: "increase", value: 12, unit: "%" },
      })
    );
    renderPage();
    expect(
      within(card("trials convert")).getByRole("link", { name: "Plan an A/B test" })
    ).toHaveAttribute("href", "/ab-calculator?hypothesis=h1");
  });

  it("exports the value checks, and the example's check reads as open", () => {
    const list = buildExample(TODAY);
    const md = hypothesesToMarkdown(list, rateOf(countedRows(list)), { today: TODAY });
    expect(md).toContain("## Value checks (1)");
    expect(md).toContain(
      `- Shipped “Onboarding checklist” on ${ago(32)} · check on ${ago(2)}: Running`
    );
    expect(md).toContain("- **Measured by:** median days from sign-up to the first sprint");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      screen.getByText("Value validated: no check has a decisive result yet (1 open)")
    ).toBeInTheDocument();
    expect(
      within(card("a checklist gets new teams to their first sprint sooner")).queryByText("Due")
    ).toBeNull();
    expect(screen.getByTestId("export-markdown").textContent).toContain(
      "Value validated: no check has a decisive result yet (1 open)."
    );
  });
});
