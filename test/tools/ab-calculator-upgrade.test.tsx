import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AbTest, Hypothesis, ProductMetric } from "@/lib/stores/workspace-types";
import { AB_CALCULATOR_ACTIONS } from "@/lib/history/event-actions";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * A/B Calculator (shelved, on the full contract) on workspace.abTests: a
 * plan that sizes as you type (3,841 a version for 10% → 12%, ten days at
 * 800 a day, run whole weeks), the smallest effect by weeks, a read of the
 * counts with "Too early to call" until the plan is met and a note with no
 * plan, a save that checks the plan and the details first, open, edit and
 * delete with Undo, status, decision and note on a card, checks suggested
 * without AI (guardrails and risks, with Undo), the hypothesis read live,
 * the `?hypothesis=` link, the example and the Markdown export.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ab-calculator",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));

import { AbCalculatorClient } from "@/app/(tools)/ab-calculator/ab-calculator-client";
import { buildExample } from "@/app/(tools)/ab-calculator/example";
import { testsToMarkdown } from "@/app/(tools)/ab-calculator/markdown";
import {
  hypothesisLine,
  metricLine,
  planForHypothesis,
  validateDetails,
  emptyDetailsDraft,
} from "@/app/(tools)/ab-calculator/view";

const TODAY = todayLocalISO();
const AT = "2026-11-12T09:00:00.000Z";
const ws = () => useWorkspaceStore.getState();
const tests = () => ws().abTests ?? [];
const find = (id: string) => tests().find((t) => t.id === id);

const PLAN = {
  baseline: 0.1,
  mde: 0.2,
  mdeMode: "relative" as const,
  confidence: 0.95,
  power: 0.8,
  sided: "two" as const,
  dailyTraffic: 800,
};
const saved = (over: Partial<AbTest> = {}): AbTest => ({
  id: "t1",
  name: "Shorter form",
  plan: { ...PLAN },
  variants: [
    { id: "a", name: "A", visitors: 4020, conversions: 402 },
    { id: "b", name: "B", visitors: 3980, conversions: 477 },
  ],
  status: "running",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const hyp = (id: string, over: Partial<Hypothesis> = {}): Hypothesis => ({
  id,
  believe: `belief ${id}`,
  willDo: "do a thing",
  toLearn: "learn a thing",
  successMetric: "sign-ups",
  status: "running",
  raisedAt: "2026-10-01",
  ...over,
});
const seed = (
  abTests: AbTest[],
  hypotheses: Hypothesis[] = [],
  productMetrics: ProductMetric[] = []
) =>
  useWorkspaceStore.setState({
    abTests,
    productMetrics,
    hypothesisTrackers: hypotheses.length ? [{ id: HYPOTHESIS_TRACKER_ID, hypotheses }] : [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <AbCalculatorClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const plan = (baseline: string, mde: string, traffic?: string) => {
  type(/^Current conversion rate/, baseline);
  type(/^Smallest change worth finding/, mde);
  if (traffic !== undefined) type(/^Visitors a day/, traffic);
};
const countsOf = (av: string, ac: string, bv: string, bc: string) => {
  type("A visitors", av);
  type("A conversions", ac);
  type("B visitors", bv);
  type("B conversions", bc);
};
const radio = (group: string, name: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });
const card = (name: string) => screen.getByRole("article", { name });
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const logged = (action: string) => logs.filter((l) => l.action === action);
const announced = (text: string | RegExp) =>
  waitFor(() => expect(screen.getByTestId("live-polite")).toHaveTextContent(text));

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  search.value = "";
  localStorage.clear();
  seed([]);
});
afterEach(() => vi.useRealTimers());

/* ── Plan ────────────────────────────────────────────────────────────── */

describe("plan", () => {
  it("waits for the rate and the change, then sizes the test as you type", () => {
    renderPage();
    expect(screen.getByText(/Enter the current rate and the smallest change/)).toBeInTheDocument();
    plan("10", "20");
    expect(screen.getByText("3,841 people a version, 7,682 in all")).toBeInTheDocument();
    expect(screen.getByText(/Add visitors a day to see how long that takes/)).toBeInTheDocument();
    type(/^Visitors a day/, "800");
    expect(screen.getByText(/10 days at 800 a day, so run 2 whole weeks\./)).toBeInTheDocument();
  });

  it("tables the smallest effect findable in 1 to 4 weeks", () => {
    renderPage();
    plan("10", "20", "800");
    const table = screen.getByRole("table", { name: "The smallest effect you could find" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(5);
    expect(within(rows[2]).getByText("2 weeks")).toBeInTheDocument();
    expect(within(rows[2]).getByText("5,600")).toBeInTheDocument();
  });

  it("follows confidence, power, sides and how the change is counted", () => {
    renderPage();
    plan("10", "20");
    fireEvent.click(radio("Sides", "One-sided"));
    expect(screen.getByText("3,026 people a version, 6,052 in all")).toBeInTheDocument();
    fireEvent.click(radio("Sides", "Two-sided"));
    fireEvent.click(radio("Power", "90%"));
    expect(screen.getByText(/^5,142 people a version/)).toBeInTheDocument();
    fireEvent.click(radio("Power", "80%"));
    fireEvent.click(radio("Count the change as", "Points"));
    type(/^Smallest change worth finding/, "2");
    expect(screen.getByText(/^3,841 people a version/)).toBeInTheDocument();
  });

  it("asks how the change is counted before the change, in reading and focus order (S10)", () => {
    const { container } = renderPage();
    const rate = screen.getByLabelText(/^Current conversion rate/);
    const countAs = screen.getByRole("radiogroup", { name: "Count the change as" });
    const change = screen.getByLabelText(/^Smallest change worth finding/);
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(rate, countAs)).toBe(true);
    expect(follows(countAs, change)).toBe(true);
    // Tab: the rate, the toggle's one stop (its chosen option), then the change.
    const tabbable = Array.from(
      container.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea")
    ).filter((el) => el.tabIndex >= 0 && !el.hasAttribute("disabled"));
    const at = tabbable.indexOf(rate);
    expect(tabbable.slice(at, at + 3)).toEqual([
      rate,
      radio("Count the change as", "% of the rate"),
      change,
    ]);
    // No CSS reordering among the fields, so what shows first is what Tab reaches first.
    const fields = rate.closest(".grid")!;
    const moved = [fields, ...Array.from(fields.querySelectorAll("[class]"))].filter((el) =>
      /(^|\s)([\w-]+:)*-?order-/.test(el.getAttribute("class") ?? "")
    );
    expect(moved).toEqual([]);
    // The label still follows the toggle.
    fireEvent.click(radio("Count the change as", "Points"));
    expect(screen.getByLabelText(/^Smallest change worth finding \(points\)/)).toBe(change);
  });

  it("says when to pick a bigger effect, and refuses a change past 100%", () => {
    renderPage();
    plan("0.01", "1");
    expect(screen.getByText(/Pick a bigger effect/)).toBeInTheDocument();
    plan("60", "80");
    expect(screen.getByText(/takes B's rate to 100% or more/)).toBeInTheDocument();
  });
});

/* ── Read ────────────────────────────────────────────────────────────── */

describe("read the result", () => {
  it("reads B against A at the plan's confidence once the sample is in", () => {
    renderPage();
    plan("10", "20", "800");
    countsOf("4020", "402", "3980", "477");
    const verdict = screen.getByText(/^B converted better than A by 2\.0 points/);
    expect(verdict).toHaveAttribute("role", "status");
    expect(verdict.textContent).toContain("(95% interval +0.6 to +3.4 points; p = 0.0045)");
    // Cards on a phone, a table from md up: both carry the rates.
    expect(screen.getAllByText("12.0%").length).toBeGreaterThan(0);
    expect(screen.getByText(/Split check: p 0\.65, as even as planned\./)).toBeInTheDocument();
  });

  it("calls it too early below the planned sample, and still shows the numbers", () => {
    renderPage();
    plan("10", "20");
    countsOf("3200", "320", "3100", "380");
    expect(screen.getByText("Too early to call: 3,100 of 3,841 per variant")).toBeInTheDocument();
    expect(screen.getByText(/^So far: B converted better than A/)).toBeInTheDocument();
  });

  it("shows the verdict without a plan, with a note to plan first next time", () => {
    renderPage();
    countsOf("1000", "200", "1000", "250");
    expect(screen.getByText(/^B converted better than A by 5\.0 points/)).toBeInTheDocument();
    expect(screen.getByText("Decide the sample before you start next time.")).toBeInTheDocument();
  });

  it("colours a result by which way it went: a win green, a loss red, no difference plain", () => {
    renderPage();
    countsOf("1000", "200", "1000", "250");
    expect(screen.getByText(/^B converted better than A/)).toHaveClass("text-success");
    countsOf("1000", "250", "1000", "200");
    const loss = screen.getByText(/^B converted worse than A by 5\.0 points/);
    expect(loss).toHaveClass("text-danger");
    expect(loss).not.toHaveClass("text-success");
    countsOf("1000", "100", "1000", "104");
    expect(screen.getByText(/^No clear difference between A and B/)).toHaveClass("text-text");
  });

  it("shows low rates and a small change with the decimals they need (132)", () => {
    renderPage();
    plan("0.2", "20", "100000");
    expect(screen.getByText(/^From 0\.20% to 0\.24%: /)).toBeInTheDocument();
    const effects = screen.getByRole("table", { name: "The smallest effect you could find" });
    expect(within(effects).queryByText(/^\+?0\.0 points/)).toBeNull();
    fireEvent.click(radio("Count the change as", "Points"));
    type(/^Smallest change worth finding/, "0.04");
    countsOf("200000", "400", "200000", "480");
    expect(
      screen.getByText(
        /B converted better than A by 0\.04 points \(95% interval \+0\.01 to \+0\.07/
      )
    ).toBeInTheDocument();
    const rates = within(screen.getByRole("table", { name: "Each version's conversion rate" }));
    expect(rates.getByText("0.20%")).toBeInTheDocument();
    expect(rates.getByText("0.24%")).toBeInTheDocument();
    expect(screen.getByText("+0.04 points")).toBeInTheDocument();
    type(/^Test name/, "Ad clicks");
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    expect(within(card("Ad clicks")).getByText(/a version to find \+0\.04 points/)).toBeTruthy();
    const md = testsToMarkdown(tests());
    expect(md).toContain("- **Plan:** 0.20% today, smallest change worth finding +0.04 points;");
    expect(md).toContain("| A | 200,000 | 400 | 0.20% (0.18% to 0.22%) |");
    expect(md).toContain("- **Difference:** +0.04 points (95% interval +0.01 to +0.07)");
  });

  it("doesn't read a result whose split is off, and says what a typed count needs", () => {
    renderPage();
    countsOf("10000", "1000", "10600", "1500");
    const verdict = screen.getByRole("status", {
      name: (_, el) => /^Don't read this result yet/.test(el.textContent ?? ""),
    });
    expect(verdict).toHaveClass("text-warning");
    expect(screen.queryByText(/converted better/)).not.toBeInTheDocument();
    expect(screen.queryByText(/significant at/)).not.toBeInTheDocument();
    expect(screen.getByText(/set A's share in the plan/)).toBeInTheDocument();
    type("B conversions", "20000");
    expect(screen.getByText("Can't be more than B's visitors.")).toBeInTheDocument();
  });

  it("asks to fix typed counts that don't check out, not to type them (T144)", () => {
    renderPage();
    const missing = /Type both versions.? visitors and conversions/;
    expect(screen.getByText(missing)).toBeInTheDocument();
    countsOf("1000", "1001", "1000", "120");
    expect(screen.getByText("Can't be more than A's visitors.")).toBeInTheDocument();
    expect(screen.queryByText(missing)).toBeNull();
    expect(screen.getByText("Fix the counts marked above to read the result.")).toBeInTheDocument();
    // One left blank still asks for it.
    type("B conversions", "");
    expect(screen.getByText(missing)).toBeInTheDocument();
  });
});

/* ── A rate that should fall, and an uneven split ────────────────────── */

describe("which way, and how visitors split", () => {
  it("sizes and reads a rate that should fall: more of it is worse, in red", () => {
    renderPage();
    plan("10", "20");
    fireEvent.click(radio("The rate should", "Fall"));
    expect(screen.getByText("3,213 people a version, 6,426 in all")).toBeInTheDocument();
    expect(screen.getByText(/^From 10\.0% to 8\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/20 finds 10% → 8%/)).toBeInTheDocument();
    countsOf("4000", "400", "4000", "480");
    expect(screen.getByText(/^B did worse than A: its rate is 2\.0 points higher/)).toHaveClass(
      "text-danger"
    );
    countsOf("4000", "400", "4000", "320");
    expect(screen.getByText(/^B did better than A: its rate is 2\.0 points lower/)).toHaveClass(
      "text-success"
    );
    expect(screen.getByText(/^Better, though it may be less than the −2\.0 points/)).toBeVisible();
  });

  it("takes A's share, sizes each version for it and checks the visitors against it", () => {
    renderPage();
    plan("10", "20", "800");
    countsOf("16000", "1600", "4000", "480");
    expect(screen.getByText(/^Don't read this result yet/)).toBeInTheDocument();
    type(/^A's share of visitors/, "80");
    expect(
      screen.getByText("9,412 people for A and 2,353 for B, 11,765 in all")
    ).toBeInTheDocument();
    expect(screen.getByText(/15 days at 800 a day, so run 3 whole weeks\./)).toBeInTheDocument();
    expect(screen.getByText(/^B converted better than A by 2\.0 points/)).toBeInTheDocument();
    expect(screen.getByText(/Split check: p 1, as planned \(80\/20\)\./)).toBeInTheDocument();
    type(/^A's share of visitors/, "100");
    expect(screen.getByText(/^Enter a share from 1 to 99%/)).toBeInTheDocument();
  });

  it("reads a finished test by what is picked, with no current rate or change typed", () => {
    renderPage();
    fireEvent.click(radio("The rate should", "Fall"));
    countsOf("4000", "400", "4000", "480");
    // It said "B converted better than A", in green: more people dropped off.
    expect(screen.getByText(/^B did worse than A: its rate is 2\.0 points higher/)).toHaveClass(
      "text-danger"
    );
    expect(screen.getByText(/^This rate should fall: conversions here are/)).toBeInTheDocument();
    fireEvent.click(radio("The rate should", "Rise"));
    expect(screen.getByText(/^B converted better than A by 2\.0 points/)).toBeInTheDocument();
    // Its confidence too: the same counts are clear at 95% (p = 0.0043), and at 99%.
    countsOf("4000", "400", "4000", "456");
    expect(screen.getByText(/significant at 95% confidence/)).toBeInTheDocument();
    fireEvent.click(radio("Confidence", "99%"));
    expect(screen.queryByText(/, significant at 9\d% confidence/)).toBeNull();
    // And the split it was planned with.
    countsOf("16000", "1600", "4000", "480");
    expect(screen.getByText(/^Don't read this result yet/)).toBeInTheDocument();
    type(/^A's share of visitors/, "80");
    expect(screen.queryByText(/^Don't read this result yet/)).toBeNull();
    expect(screen.getByText(/Split check: p 1, as planned \(80\/20\)\./)).toBeInTheDocument();
    // A share that can't be one is refused on its field, and an even split is read.
    type(/^A's share of visitors/, "150");
    expect(screen.getByText(/^Don't read this result yet/)).toBeInTheDocument();
  });

  it("follows the way a linked hypothesis or metric should move, and says so", async () => {
    seed(
      [],
      [
        hyp("h1", {
          believe: "Fewer steps",
          target: { direction: "decrease", value: 8, unit: "%", baseline: 10 },
        }),
        hyp("h2", { believe: "Words only" }),
      ]
    );
    renderPage();
    const link = screen.getByLabelText("Hypothesis it tests (optional)");
    fireEvent.change(link, { target: { value: "h2" } });
    expect(radio("The rate should", "Rise")).toHaveAttribute("aria-checked", "true");
    fireEvent.change(link, { target: { value: "h1" } });
    expect(radio("The rate should", "Fall")).toHaveAttribute("aria-checked", "true");
    await announced("The rate should fall, as its hypothesis says");
    plan("10", "20");
    type(/^Test name/, "Fewer steps test");
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    expect(tests()[0].plan).toEqual({
      baseline: 0.1,
      mde: 0.2,
      mdeMode: "relative",
      confidence: 0.95,
      power: 0.8,
      sided: "two",
      direction: "decrease",
    });
  });

  it("says on a saved test's card when its plan reads the other way", () => {
    const falls = hyp("h1", {
      target: { direction: "decrease", value: 8, unit: "%", baseline: 10 },
    });
    seed([saved({ hypothesisId: "h1" })], [falls]);
    const { unmount } = renderPage();
    expect(
      within(card("Shorter form")).getByText(/^Its hypothesis wants this rate to fall/)
    ).toHaveTextContent("Open it and set “The rate should” to Fall.");
    unmount();
    seed([saved({ hypothesisId: "h1", plan: { ...PLAN, direction: "decrease" } })], [falls]);
    renderPage();
    const c = card("Shorter form");
    expect(within(c).queryByText(/wants this rate to/)).not.toBeInTheDocument();
    expect(
      within(c).getByText(/^3,213 a version to find −20\.0% of the current rate/)
    ).toBeVisible();
  });

  it("starts a hypothesis's plan with its own direction", () => {
    const start = (direction: "increase" | "decrease", unit = "%") =>
      planForHypothesis(hyp("h", { target: { direction, value: 8, unit, baseline: 10 } })).plan;
    expect(start("decrease").direction).toBe("decrease");
    expect(start("increase").direction).toBe("increase");
    expect(start("decrease", "days").direction).toBe("increase");
  });

  it("exports the direction, the split and what stops a result being read", () => {
    const text = testsToMarkdown([
      saved({ plan: { ...PLAN, direction: "decrease", shareA: 0.8 } }),
      saved({
        id: "t2",
        variants: [
          { id: "a", name: "A", visitors: 5000, conversions: 500 },
          { id: "b", name: "B", visitors: 4500, conversions: 563 },
        ],
      }),
      saved({ id: "t3" }),
    ]);
    const [, falls, off, fine] = text.split("\n## ");
    expect(falls).toContain("smallest change worth finding −20.0% of the current rate");
    expect(falls).toContain("two-sided, split 80/20");
    expect(off).toContain("**Verdict:** Don't read this result yet: 5,000 against 4,500 visitors");
    expect(off).toContain("the split is further from the planned one than chance would make it.");
    expect(off).not.toMatch(/converted better|significant at/);
    expect(fine).toContain(
      "**Against the plan:** Better, though it may be less than the +2.0 points the plan looks for (20% of A's 10%)."
    );
  });
});

/* ── Save ────────────────────────────────────────────────────────────── */

describe("saving a test", () => {
  it("marks another page's example metrics and hypotheses as examples in the pickers", () => {
    const metric = (id: string, name: string): ProductMetric => ({
      id,
      name,
      direction: "increase",
      readings: [],
      createdAt: "2026-10-01T09:00:00.000Z",
      updatedAt: "2026-10-01T09:00:00.000Z",
    });
    seed(
      [],
      [hyp("h1", { believe: "ours" }), hyp("example-h2", { believe: "theirs" })],
      [metric("m1", "Sign-ups"), metric("example-pm-paying", "Teams that pay")]
    );
    renderPage();
    const options = (label: string) =>
      within(screen.getByLabelText(label))
        .getAllByRole("option")
        .map((o) => o.textContent);
    expect(options("Product metric (optional)")).toEqual([
      "None",
      "Sign-ups",
      "Teams that pay (example)",
    ]);
    expect(options("Hypothesis it tests (optional)")).toEqual(["None", "ours", "theirs (example)"]);
  });

  it("saves nothing until it has a name and a plan, then saves it with its counts", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    expect(screen.getByText(/Name the test/)).toBeInTheDocument();
    expect(tests()).toEqual([]);
    type(/^Test name/, "Shorter form");
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    expect(tests()).toEqual([]);
    await announced("Not saved yet: fix the plan or the counts first.");
    expect(screen.getByText("Enter the current conversion rate.")).toBeInTheDocument();

    plan("10", "20", "800");
    countsOf("4020", "402", "3980", "477");
    fireEvent.click(radio("Status", "Running"));
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    expect(tests()).toHaveLength(1);
    const t = tests()[0];
    expect(t).toMatchObject({
      name: "Shorter form",
      plan: PLAN,
      status: "running",
      startedOn: TODAY,
      variants: [
        { id: "a", name: "A", visitors: 4020, conversions: 402 },
        { id: "b", name: "B", visitors: 3980, conversions: 477 },
      ],
    });
    expect(t.id).toMatch(/^abtest_/);
    expect(logged(AB_CALCULATOR_ACTIONS.TEST_SAVED)[0].payload).toEqual({
      testId: t.id,
      perVariant: 3841,
      days: 10,
    });
    expect(logged(AB_CALCULATOR_ACTIONS.COUNTS_RECORDED)[0].payload).toEqual({
      testId: t.id,
      significant: true,
    });
    // Saved, the calculator now edits it.
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("opens a saved test in the calculator and saves its new counts", async () => {
    seed([
      saved({
        variants: saved().variants.map((v) => ({ ...v, visitors: 1000, conversions: 100 })),
      }),
    ]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open Shorter form in the calculator" }));
    await announced("Opened “Shorter form” in the calculator");
    expect(screen.getByLabelText(/^Current conversion rate/)).toHaveValue("10");
    expect(screen.getByLabelText("A visitors")).toHaveValue("1000");
    expect(screen.getByLabelText(/^Test name/)).toHaveValue("Shorter form");
    type("B visitors", "1200");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(find("t1")?.variants[1].visitors).toBe(1200);
    expect(logged(AB_CALCULATOR_ACTIONS.TEST_UPDATED)).toHaveLength(1);
    expect(logged(AB_CALCULATOR_ACTIONS.COUNTS_RECORDED)).toHaveLength(1);
    // Nothing changed: nothing saved again.
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(logged(AB_CALCULATOR_ACTIONS.TEST_UPDATED)).toHaveLength(1);
    // New test empties the calculator.
    fireEvent.click(screen.getByRole("button", { name: "New test" }));
    expect(screen.getByLabelText(/^Test name/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Save test" })).toBeInTheDocument();
  });

  it("keeps a status set on the card when the open test's changes are saved", () => {
    seed([saved({ status: "planned" })]);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open Shorter form in the calculator" }));
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Running" }));
    expect(find("t1")?.status).toBe("running");
    // The Save section's own Status follows the card.
    const form = screen
      .getByRole("button", { name: "Save changes" })
      .closest("form") as HTMLElement;
    expect(
      within(within(form).getByRole("radiogroup", { name: "Status" })).getByRole("radio", {
        name: "Running",
      })
    ).toHaveAttribute("aria-checked", "true");
    type("B visitors", "4100");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(find("t1")).toMatchObject({ status: "running", startedOn: TODAY });
    expect(find("t1")?.variants[1].visitors).toBe(4100);
  });
});

describe("a typed plan that was never saved", () => {
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const openTest = () => press("Open Shorter form in the calculator");
  const box = (label: RegExp | string) => screen.getByLabelText(label);

  it("comes back with Undo after New test and after Open", async () => {
    seed([saved()]);
    renderPage();
    // Nothing typed: nothing to bring back.
    press("New test");
    openTest();
    press("New test");
    expect(toastSpy).not.toHaveBeenCalled();
    plan("5", "10", "300");
    type("A visitors", "120");
    type(/^Test name/, "Bigger button");
    press("New test");
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Started a new test");
    expect(box(/^Current conversion rate/)).toHaveValue("");
    undoLast();
    expect(box(/^Current conversion rate/)).toHaveValue("5");
    expect(box("A visitors")).toHaveValue("120");
    expect(box(/^Test name/)).toHaveValue("Bigger button");
    openTest();
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Opened “Shorter form”");
    expect(box(/^Test name/)).toHaveValue("Shorter form");
    undoLast();
    expect(box(/^Visitors a day/)).toHaveValue("300");
    // Not the opened test under other words: saving makes a test of its own.
    type("A visitors", "");
    press("Save test");
    expect(
      tests()
        .map((t) => t.name)
        .sort()
    ).toEqual(["Bigger button", "Shorter form"]);
    toastSpy.mockClear();
    press("New test");
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("gives what was typed since an Undo of its own, never mixing two tests", () => {
    seed([saved()]);
    renderPage();
    plan("5", "10");
    openTest();
    type(/^Test name/, "Shorter form, take two");
    undoLast();
    expect(box(/^Current conversion rate/)).toHaveValue("5");
    expect(box(/^Test name/)).toHaveValue("");
    undoLast();
    expect(box(/^Test name/)).toHaveValue("Shorter form, take two");
    // Another tab's counts land on the test meanwhile, and stay.
    act(() => ws().upsertAbTest({ ...(find("t1") as AbTest), question: "Does it help?" }));
    press("Save changes");
    expect(find("t1")).toMatchObject({
      name: "Shorter form, take two",
      question: "Does it help?",
      plan: PLAN,
    });
    expect(tests()).toHaveLength(1);
  });

  it("offers Undo for the numbers a deleted test left behind", () => {
    seed([saved()]);
    renderPage();
    openTest();
    press("Delete Shorter form");
    expect(box(/^Test name/)).toHaveValue("Shorter form");
    toastSpy.mockClear();
    press("New test");
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Started a new test");
    undoLast();
    expect(box(/^Test name/)).toHaveValue("Shorter form");
  });

  it("saves to the test again once its delete is undone, not to a second one", () => {
    seed([saved()]);
    renderPage();
    openTest();
    type(/^Test name/, "Shorter form, take two");
    press("Delete Shorter form");
    undoLast();
    press("Save changes");
    expect(tests().map((t) => [t.id, t.name])).toEqual([["t1", "Shorter form, take two"]]);
    // Not when the calculator has moved on to a new plan meanwhile.
    press("Delete Shorter form, take two");
    const undoDelete = toastSpy.mock.calls.length;
    press("New test");
    act(() => toastSpy.mock.calls[undoDelete - 1][1].action.onClick());
    expect(tests()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Save test" })).toBeInTheDocument();
  });

  it("brings what was typed on an example back when its clearing is undone", () => {
    seed(buildExample(TODAY));
    renderPage();
    const [first] = tests();
    press(`Open ${first.name} in the calculator`);
    type(/^Test name/, "Ours now");
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(box(/^Test name/)).toHaveValue("");
    undoLast();
    expect(tests()).toHaveLength(buildExample(TODAY).length);
    expect(box(/^Test name/)).toHaveValue("Ours now");
  });
});

describe("a test that changes elsewhere while it is open here (129)", () => {
  /** What another tab or the assistant saves to the open test. */
  const elsewhere = (patch: Partial<AbTest>) =>
    act(() => ws().upsertAbTest({ ...(find("t1") as AbTest), ...patch }));
  const zero = saved().variants.map((v) => ({ ...v, visitors: 0, conversions: 0 }));
  const counted = [
    { id: "a", name: "A", visitors: 200000, conversions: 400 },
    { id: "b", name: "B", visitors: 200000, conversions: 480 },
  ];
  const openTest = () =>
    fireEvent.click(screen.getByRole("button", { name: "Open Shorter form in the calculator" }));
  const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  it("keeps the counts recorded meanwhile when only the name is changed here", () => {
    seed([saved({ variants: zero })]);
    renderPage();
    openTest();
    elsewhere({ variants: counted });
    expect(screen.getByLabelText("A visitors")).toHaveValue("200000");
    expect(screen.getByLabelText("B conversions")).toHaveValue("480");
    type(/^Test name/, "Shorter form v2");
    save();
    expect(find("t1")).toMatchObject({ name: "Shorter form v2", variants: counted });
    // They were recorded there, so nothing is logged as recorded here.
    expect(logged(AB_CALCULATOR_ACTIONS.COUNTS_RECORDED)).toEqual([]);
  });

  it("keeps them after a first save too, and after a second", () => {
    renderPage();
    type(/^Test name/, "Shorter form");
    plan("10,0", "20");
    fireEvent.click(screen.getByRole("button", { name: "Save test" }));
    const id = tests()[0].id;
    act(() => ws().upsertAbTest({ ...tests()[0], variants: counted }));
    // What was typed stays as typed: only what changed elsewhere follows.
    expect(screen.getByLabelText(/^Current conversion rate/)).toHaveValue("10,0");
    type(/^Test name/, "Shorter form v2");
    save();
    expect(find(id)).toMatchObject({ name: "Shorter form v2", variants: counted });
    const more = counted.map((v) => ({ ...v, visitors: 300000 }));
    act(() => ws().upsertAbTest({ ...tests()[0], variants: more }));
    type(/^Test name/, "Shorter form v3");
    save();
    expect(find(id)).toMatchObject({ name: "Shorter form v3", variants: more });
  });

  it("follows the plan and the details field by field, and keeps what is typed here", () => {
    seed([saved()]);
    renderPage();
    openTest();
    type(/^Smallest change worth finding/, "25");
    type(/^Test name/, "Mine");
    elsewhere({
      name: "Theirs",
      question: "Does it help?",
      status: "done",
      plan: { ...PLAN, dailyTraffic: 900, mde: 0.02, mdeMode: "absolute" },
    });
    save();
    expect(find("t1")).toMatchObject({
      name: "Mine",
      question: "Does it help?",
      status: "done",
      // The change and how it is counted go together: 25% never turns into 25 points.
      plan: { ...PLAN, dailyTraffic: 900, mde: 0.25, mdeMode: "relative" },
    });
  });

  it("still clears the counts emptied here on purpose, and saves the ones typed here", () => {
    seed([saved()]);
    renderPage();
    openTest();
    countsOf("", "", "", "");
    elsewhere({ question: "Does it help?" });
    save();
    expect(find("t1")?.variants).toEqual(zero);
    countsOf("5000", "500", "5000", "600");
    elsewhere({ variants: counted });
    save();
    expect(find("t1")?.variants.map((v) => v.visitors)).toEqual([5000, 5000]);
  });
});

/* ── A saved test's card ─────────────────────────────────────────────── */

describe("a saved test", () => {
  it("reads its plan and result on the card", () => {
    seed([saved()]);
    renderPage();
    const c = card("Shorter form");
    expect(
      within(c).getByText(/^3,841 a version to find \+20\.0% of the current rate/)
    ).toBeInTheDocument();
    expect(within(c).getByText(/^B converted better than A/)).toBeInTheDocument();
  });

  it("deletes with Undo, back with its id", () => {
    seed([saved(), saved({ id: "t2", name: "Other", createdAt: "2026-11-01T00:00:00.000Z" })]);
    renderPage();
    fireEvent.click(
      within(card("Shorter form")).getByRole("button", { name: "Delete Shorter form" })
    );
    expect(find("t1")).toBeUndefined();
    expect(logged(AB_CALCULATOR_ACTIONS.TEST_REMOVED)[0].payload).toEqual({ testId: "t1" });
    undoLast();
    expect(find("t1")?.name).toBe("Shorter form");
  });

  it("moves its status, stamping the days, and records the decision and a note", () => {
    seed([saved({ status: "planned" })]);
    renderPage();
    const c = card("Shorter form");
    fireEvent.click(within(c).getByRole("radio", { name: "Done" }));
    expect(find("t1")).toMatchObject({ status: "done", startedOn: TODAY, endedOn: TODAY });
    expect(logged(AB_CALCULATOR_ACTIONS.TEST_UPDATED)).toHaveLength(1);
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Ship B" }));
    expect(find("t1")?.decision).toBe("ship");
    expect(logged(AB_CALCULATOR_ACTIONS.DECISION_SET)[0].payload).toEqual({
      testId: "t1",
      decision: "ship",
    });
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Not yet" }));
    expect(find("t1")).not.toHaveProperty("decision");
    const note = within(card("Shorter form")).getByLabelText("Note");
    fireEvent.change(note, { target: { value: "B goes to everyone." } });
    fireEvent.blur(note);
    expect(find("t1")?.note).toBe("B goes to everyone.");
  });

  it("drops a done test's end day when it runs again, and stamps it anew when done", () => {
    seed([saved({ status: "done", startedOn: "2026-10-01", endedOn: "2026-10-20" })]);
    renderPage();
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Running" }));
    expect(find("t1")?.status).toBe("running");
    expect(find("t1")).not.toHaveProperty("endedOn");
    expect(find("t1")?.startedOn).toBe("2026-10-01");
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Done" }));
    expect(find("t1")).toMatchObject({ status: "done", startedOn: "2026-10-01", endedOn: TODAY });
    // Saving it from the calculator as running drops the day the same way.
    fireEvent.click(screen.getByRole("button", { name: "Open Shorter form in the calculator" }));
    const form = screen
      .getByRole("button", { name: "Save changes" })
      .closest("form") as HTMLElement;
    fireEvent.click(
      within(within(form).getByRole("radiogroup", { name: "Status" })).getByRole("radio", {
        name: "Running",
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(find("t1")?.status).toBe("running");
    expect(find("t1")).not.toHaveProperty("endedOn");
  });

  it("suggests checks without AI: a guardrail and a risk go in with Undo", async () => {
    seed([saved()]);
    renderPage();
    fireEvent.click(
      await within(card("Shorter form")).findByRole("button", { name: "Suggest checks" })
    );
    const list = await screen.findByTestId("ai-suggestions");
    expect(
      within(list).getByText("Suggested without AI. Check before you add.")
    ).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Add: Guardrail: Error rate" }));
    expect(find("t1")?.guardrails).toEqual([
      { name: "Error rate", why: "B could convert more people while the step breaks for others." },
    ]);
    fireEvent.click(within(list).getByRole("button", { name: /^Add: Run whole weeks/ }));
    expect(find("t1")?.note).toBe("Run whole weeks, so weekdays and weekends both count.");
    undoLast();
    expect(find("t1")).not.toHaveProperty("note");
    expect(find("t1")?.guardrails).toHaveLength(1);
  });

  it("keeps at most three guardrails, and removes one with Undo", async () => {
    seed([
      saved({
        guardrails: [
          { name: "One", why: "a" },
          { name: "Two", why: "b" },
          { name: "Three", why: "c" },
        ],
      }),
    ]);
    renderPage();
    fireEvent.click(
      await within(card("Shorter form")).findByRole("button", { name: "Suggest checks" })
    );
    fireEvent.click(
      within(await screen.findByTestId("ai-suggestions")).getByRole("button", {
        name: "Add: Guardrail: Error rate",
      })
    );
    expect(find("t1")?.guardrails).toHaveLength(3);
    await announced(/keeps 3 guardrails/);
    fireEvent.click(screen.getByRole("button", { name: "Remove the guardrail Two" }));
    expect(find("t1")?.guardrails?.map((g) => g.name)).toEqual(["One", "Three"]);
    undoLast();
    expect(find("t1")?.guardrails?.map((g) => g.name)).toEqual(["One", "Two", "Three"]);
  });

  it("moves to the next guardrail as one is removed, and to Suggest checks after the last", async () => {
    seed([saved({ guardrails: [{ name: "One" }, { name: "Two" }] })]);
    renderPage();
    const removeButton = (name: string) =>
      screen.findByRole("button", { name: `Remove the guardrail ${name}` });
    const one = await removeButton("One");
    act(() => one.focus());
    fireEvent.click(one);
    const two = await removeButton("Two");
    await waitFor(() => expect(two).toHaveFocus());
    fireEvent.click(two);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Suggest checks" })).toHaveFocus()
    );
  });

  it("Undo of a guardrail or a check leaves the decision and the note made since", async () => {
    const [one, two, three] = ["One", "Two", "Three"].map((name) => ({ name, why: "w" }));
    seed([saved({ guardrails: [one, two] })]);
    renderPage();
    const undoOf = (label: RegExp) => {
      const call = toastSpy.mock.calls.find(([text]) => label.test(String(text)));
      const opts = call?.[1] as { action: { onClick: () => void } };
      act(() => opts.action.onClick());
    };
    const since = (over: Partial<AbTest>) =>
      act(() => {
        useWorkspaceStore
          .getState()
          .upsertAbTest({ ...find("t1")!, ...over, updatedAt: "2026-12-24T10:00:00.000Z" });
      });
    fireEvent.click(screen.getByRole("button", { name: "Remove the guardrail One" }));
    fireEvent.click(within(card("Shorter form")).getByRole("radio", { name: "Ship B" }));
    since({ status: "done", endedOn: "2026-12-24", guardrails: [two, three] });
    undoOf(/^Removed the guardrail One/);
    expect(find("t1")).toMatchObject({
      guardrails: [one, two, three],
      decision: "ship",
      status: "done",
      endedOn: "2026-12-24",
    });
    // No room any more: the three it has stay, and the page says so.
    fireEvent.click(screen.getByRole("button", { name: "Remove the guardrail Two" }));
    since({ guardrails: [one, three, { name: "Four", why: "w" }] });
    undoLast();
    expect(find("t1")?.guardrails?.map((g) => g.name)).toEqual(["One", "Three", "Four"]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toMatch(/^Not undone/);
  });

  it("Undo of a removed guardrail keeps one written again since, and says so", async () => {
    const [one, two] = ["One", "Two"].map((name) => ({ name, why: "w" }));
    seed([saved({ guardrails: [one, two] })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Remove the guardrail One" }));
    const again = { name: "One", why: "Another reason" };
    act(() =>
      useWorkspaceStore.getState().upsertAbTest({ ...find("t1")!, guardrails: [two, again] })
    );
    undoLast();
    expect(find("t1")?.guardrails).toEqual([two, again]);
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Shorter form” since.", {
      kind: "warning",
    });
  });

  it("Undo of an accepted risk takes its line out of a note written on since", async () => {
    seed([saved({ note: "Marketing agreed" })]);
    renderPage();
    fireEvent.click(
      await within(card("Shorter form")).findByRole("button", { name: "Suggest checks" })
    );
    const list = await screen.findByTestId("ai-suggestions");
    fireEvent.click(within(list).getByRole("button", { name: /^Add: Run whole weeks/ }));
    const added = find("t1")!;
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertAbTest({ ...added, note: `${added.note}\n\nStarts Monday\n\nEnds Friday` })
    );
    undoLast();
    // The paragraphs written since stay paragraphs.
    expect(find("t1")?.note).toBe("Marketing agreed\n\nStarts Monday\n\nEnds Friday");
  });

  it("adds a risk under the note and leaves the note's own blank lines, and Undo gives it back", async () => {
    const note = "Marketing agreed.\n\n  Legal has to look first:\n\n- the consent box";
    seed([saved({ note })]);
    renderPage();
    fireEvent.click(
      await within(card("Shorter form")).findByRole("button", { name: "Suggest checks" })
    );
    const list = await screen.findByTestId("ai-suggestions");
    // A guardrail has nothing to do with the note.
    fireEvent.click(within(list).getByRole("button", { name: "Add: Guardrail: Error rate" }));
    expect(find("t1")?.guardrails).toHaveLength(1);
    expect(find("t1")?.note).toBe(note);
    fireEvent.click(within(list).getByRole("button", { name: /^Add: Run whole weeks/ }));
    expect(find("t1")?.note).toBe(`${note}\nRun whole weeks, so weekdays and weekends both count.`);
    undoLast();
    expect(find("t1")?.note).toBe(note);
  });

  it("Undo brings back one of two guardrails of the same name", () => {
    // The page never adds a name twice; the assistant can.
    const twice = [
      { name: "Refunds", why: "must not rise" },
      { name: "Refunds", why: "per country" },
    ];
    seed([saved({ guardrails: twice })]);
    renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Remove the guardrail Refunds" })[0]);
    expect(find("t1")?.guardrails).toEqual([twice[1]]);
    undoLast();
    expect(find("t1")?.guardrails).toEqual(twice);
  });

  it("reads its hypothesis live, and sends the result to the hypothesis card, never writing it", () => {
    seed(
      [saved({ hypothesisId: "h1", decision: "ship" })],
      [hyp("h1", { believe: "short forms convert" })]
    );
    renderPage();
    const c = card("Shorter form");
    expect(within(c).getByText("Tests “short forms convert” · Running")).toBeInTheDocument();
    expect(within(c).getByRole("link", { name: "open the Hypothesis Tracker" })).toHaveAttribute(
      "href",
      "/hypothesis-tracker"
    );
    act(() =>
      useWorkspaceStore.setState({
        hypothesisTrackers: [{ id: HYPOTHESIS_TRACKER_ID, hypotheses: [] }],
      })
    );
    expect(within(card("Shorter form")).getByText("Hypothesis removed")).toBeInTheDocument();
  });
});

/* ── Links, example, export ──────────────────────────────────────────── */

describe("the ?hypothesis= link", () => {
  it("opens a new plan for the hypothesis, its baseline from a % target", async () => {
    search.value = "hypothesis=h1";
    seed(
      [],
      [
        hyp("h1", {
          believe: "a 30-day trial converts better",
          target: { direction: "increase", value: 12, unit: "%", baseline: 9 },
        }),
      ]
    );
    renderPage();
    await announced("A new plan for “a 30-day trial converts better”");
    expect(screen.getByLabelText(/^Current conversion rate/)).toHaveValue("9");
    expect(screen.getByLabelText(/^Test name/)).toHaveValue("a 30-day trial converts better");
    expect(screen.getByLabelText("Hypothesis it tests (optional)")).toHaveValue("h1");
  });

  it("says so when the hypothesis is gone", async () => {
    search.value = "hypothesis=gone";
    renderPage();
    await announced("That hypothesis isn't in the Hypothesis Tracker any more.");
  });
});

describe("first run, example and export", () => {
  it("offers the example from the empty state, unlogged, and clears only it", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(
      tests()
        .map((t) => t.id)
        .sort()
    ).toEqual(["example-ab-annual", "example-ab-signup"]);
    expect(screen.getByText(/Example: a sign-up test/)).toBeInTheDocument();
    act(() => ws().upsertAbTest(saved({ id: "mine", name: "Mine" })));
    fireEvent.click(within(card("Shorter sign-up form")).getByRole("radio", { name: "Ship B" }));
    expect(logs).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(tests().map((t) => t.id)).toEqual(["mine"]);
    undoLast();
    expect(tests()).toHaveLength(3);
  });

  it("says 1 day, and marks thousands, on the card and in the export", () => {
    const one = saved({ id: "one", name: "One day" });
    const busy = { ...one, plan: { ...one.plan, dailyTraffic: 100_000 } };
    seed([busy]);
    renderPage();
    expect(within(card("One day")).getByText(/; 1 day at 100,000 a day\.$/)).toBeInTheDocument();
    expect(testsToMarkdown([busy])).toContain("1 day at 100,000 visitors a day (1 week)");
    const slow = { ...one, plan: { ...one.plan, dailyTraffic: 1 } };
    expect(testsToMarkdown([slow])).toMatch(/ \d,\d{3} days at 1 visitor a day \(\d,\d{3} weeks\)/);
  });

  it("exports the product metric and the hypothesis picked for a test", () => {
    const t = saved({ id: "t", name: "Linked", metricId: "m1", hypothesisId: "h1" });
    const metric: ProductMetric = {
      id: "m1",
      name: "Sign-up rate",
      direction: "increase",
      readings: [],
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    const links = {
      metrics: [metric],
      hypotheses: [hyp("h1", { believe: "short forms convert" })],
    };
    const md = testsToMarkdown([t], links);
    expect(md).toContain("- **Product metric:** Sign-up rate");
    expect(md).toMatch(/- \*\*Hypothesis:\*\* Tests “short forms convert” · \w+/);
    // Gone since: the export says so, as the card does.
    expect(testsToMarkdown([t])).toContain("- **Hypothesis:** Hypothesis removed");
  });

  it("the example's numbers are the published ones", () => {
    const [signup, annual] = buildExample(TODAY);
    const md = testsToMarkdown([signup, annual]);
    expect(md).toContain("## Shorter sign-up form");
    expect(md).toContain(
      "3,841 people a version, 7,682 in all, 10 days at 800 visitors a day (2 weeks)"
    );
    expect(md).toContain("| A | 4,020 | 402 | 10.0% (9.1% to 11.0%) |");
    expect(md).toContain("- **Difference:** +2.0 points (95% interval +0.6 to +3.4)");
    expect(md).toContain("- **Lift:** +19.8% (95% interval +5.7% to +35.8%)");
    expect(md).toContain("- **p:** 0.0045");
    expect(md).toContain("- **Split check:** p 0.65: the split is as even as planned.");
    expect(md).toContain("- **Guardrails:** Error rate");
    expect(md).toContain("## Annual plan banner");
    expect(md).toContain("- **Result:** No counts yet.");
    expect(md).toContain("## How to read this");
    expect(md).toContain("- A confidence interval is the range of effects these numbers fit.");
    expect(testsToMarkdown([])).toContain("No saved tests yet.");
  });

  it("passes the same Markdown to the export button", () => {
    seed([saved({ decision: "keep", note: "A stays." })]);
    renderPage();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("## Shorter form");
    expect(md).toContain("- **Decision:** Keep A");
    expect(md).toContain("- **Note:** A stays.");
  });

  it("explains how to read a result in two plain lines", () => {
    renderPage();
    expect(screen.getByText("How to read this")).toBeInTheDocument();
    expect(
      screen.getByText(
        "p is how often a difference this big or bigger would turn up if A and B were really the same."
      )
    ).toBeInTheDocument();
  });
});

describe("the page's own reading", () => {
  it("checks the details: a name, within the caps", () => {
    expect(validateDetails(emptyDetailsDraft())).toMatchObject({ ok: false });
    expect(validateDetails({ ...emptyDetailsDraft(), name: "x".repeat(201) })).toMatchObject({
      ok: false,
    });
    expect(
      validateDetails({ ...emptyDetailsDraft(), name: " A ", metricId: "", hypothesisId: "h1" })
    ).toEqual({
      ok: true,
      values: {
        name: "A",
        question: undefined,
        metricName: undefined,
        metricId: undefined,
        hypothesisId: "h1",
        status: "planned",
      },
    });
  });

  it("starts a plan for a hypothesis only from a % baseline inside 0–100", () => {
    expect(
      planForHypothesis(
        hyp("h", { target: { direction: "increase", value: 5, unit: "days", baseline: 9 } })
      ).plan.baselinePct
    ).toBe("");
    expect(
      planForHypothesis(
        hyp("h", { target: { direction: "increase", value: 12, unit: " % ", baseline: 9 } })
      ).plan.baselinePct
    ).toBe("9");
  });

  it("names a missing hypothesis or metric", () => {
    expect(hypothesisLine(undefined, [])).toBeNull();
    expect(hypothesisLine("x", [])?.text).toBe("Hypothesis removed");
    expect(metricLine("m1", "sign-ups", [])).toBe("sign-ups: metric removed");
    expect(metricLine(undefined, " typed ", [])).toBe("typed");
  });
});
