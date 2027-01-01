import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * Cost of Delay on the method-tool shell (Phase 7): CD3 = cost of delay
 * per week ÷ duration (floor half a week), required inputs with no zero
 * coercion, the urgency profile and its lanes (expedite, fixed date by
 * latest start, standard and intangible by CD3), the fixed date and when
 * it's late, rows from before CD3 as "Not scored: add a duration", Undo,
 * the example, the Markdown, the hub's CD3, and the page and the agent
 * reading the same order.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "" as string | undefined }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { markdown?: string }) => {
    exported.markdown = p.markdown;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
// Recharts' ResponsiveContainer needs it; jsdom doesn't ship one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { COD_TOOL, CostOfDelayClient } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { buildExample } from "@/app/(tools)/cost-of-delay/example";
import { toMarkdown } from "@/app/(tools)/cost-of-delay/markdown";
import { codVerdict } from "@/app/(tools)/cost-of-delay/verdict";
import { codGroups, fixedDateStart, startText } from "@/app/(tools)/cost-of-delay/lanes";
import { rankMethodRows } from "@/lib/prioritization/rank";
import { frameworkScores } from "@/lib/prioritization/scores";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/cost-of-delay";

// A fixed "today" so dates read the same on every run: Tue 27 Oct 2026.
const NOW = new Date(2026, 9, 27, 12);
const TODAY = "2026-10-27";

const TITLE = /Initiative title/;
const COST = /Cost of delay/;
const DURATION = /Duration/;
const state = () => useWorkspaceStore.getState();
const rows = () => (state().prioritizations ?? []).filter((r) => r.framework === "cost-of-delay");
const stored = (id: string) => rows().find((r) => r.id === id);
const lane = (label: string | RegExp) => screen.getByRole("region", { name: label });

const row = (
  id: string,
  title: string,
  fields: Record<string, number | string>,
  extra: Partial<PrioritizationItem> = {}
): PrioritizationItem => ({
  id,
  framework: "cost-of-delay",
  title,
  fields,
  status: "scored",
  updatedAt: "2026-10-20T09:00:00.000Z",
  ...extra,
});
const scored = (
  id: string,
  perWeekUsd: number,
  durationWeeks: number,
  urgency: string,
  fixedDate?: string
) =>
  row(id, `Item ${id}`, {
    perWeekUsd,
    durationWeeks,
    urgency,
    ...(fixedDate ? { fixedDate } : {}),
  });

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add" }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  toastSpy.mockReset();
  exported.markdown = "";
  useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Cost of Delay form", () => {
  it("names every blank input and adds nothing, never a silent 0", () => {
    render(<CostOfDelayClient />);
    add();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Enter a title.",
      "Enter the cost of delay per week.",
      "Enter the duration.",
      "Pick an urgency profile.",
    ]);
    expect(rows()).toEqual([]);
  });

  it("scores CD3 = cost per week ÷ duration, and spells it out while typing", () => {
    render(<CostOfDelayClient />);
    type(TITLE, "Wallet checkout");
    type(COST, "12000");
    type(DURATION, "3");
    expect(
      screen.getByText("CD3 = 4,000: the cost of each week of waiting, per week of work.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Standard" }));
    expect(screen.getByText(/The cost grows steadily/)).toBeInTheDocument();
    // No fixed date asked for unless the profile is a fixed date.
    expect(screen.queryByLabelText(/Date it must land by/)).toBeNull();
    add();
    expect(rows()[0]).toMatchObject({
      title: "Wallet checkout",
      fields: { perWeekUsd: 12000, durationWeeks: 3, urgency: "standard" },
      score: 4000,
      status: "scored",
    });
  });

  it("refuses a duration under half a week", () => {
    render(<CostOfDelayClient />);
    type(TITLE, "Tiny");
    type(COST, "100");
    type(DURATION, "0.4");
    fireEvent.click(screen.getByRole("radio", { name: "Standard" }));
    add();
    expect(screen.getByRole("alert")).toHaveTextContent(/0\.5 or more|at least half a week/);
    expect(rows()).toEqual([]);
  });

  it("asks for the date a fixed date must land by, and drops it for another profile", () => {
    render(<CostOfDelayClient />);
    type(TITLE, "Accessibility deadline");
    type(COST, "25000");
    type(DURATION, "4");
    fireEvent.click(screen.getByRole("radio", { name: "Fixed date" }));
    add();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the date it must land by.");
    // Required for this profile, visibly and to assistive tech.
    expect(screen.getByLabelText(/Date it must land by/)).toBeRequired();
    type(/Date it must land by/, "2026-12-08");
    add();
    expect(rows()[0].fields).toMatchObject({ urgency: "fixed_date", fixedDate: "2026-12-08" });
    // 8 Dec less 4 weeks: start by 10 Nov.
    expect(
      within(lane(/Fixed date/)).getByText("Start by 10 Nov to land by 8 Dec")
    ).toBeInTheDocument();
  });
});

describe("Cost of Delay lanes", () => {
  it("orders expedite, fixed date by its day, standard by CD3, no profile, intangible, then unscored", () => {
    const list = [
      scored("i", 50000, 1, "intangible"),
      scored("s1", 1000, 1, "standard"),
      scored("f-late", 1000, 2, "fixed_date", "2026-12-31"),
      scored("s2", 9000, 1, "standard"),
      row("n", "No profile", { perWeekUsd: 3000, durationWeeks: 1 }),
      scored("f-soon", 1000, 4, "fixed_date", "2026-11-30"),
      scored("e", 10, 1, "expedite"),
      row("old", "Old", { perWeekUsd: 500, weeksDelayed: 4, totalCost: 2000 }),
    ];
    const groups = codGroups(rankMethodRows("cost-of-delay", list));
    expect(groups.map((g) => [g.id, g.rows.map((r) => r.row.id)])).toEqual([
      ["expedite", ["e"]],
      ["fixed_date", ["f-soon", "f-late"]],
      ["standard", ["s2", "s1"]],
      ["none", ["n"]],
      ["intangible", ["i"]],
      ["unscored", ["old"]],
    ]);
    expect(codVerdict(rankMethodRows("cost-of-delay", list), TODAY)).toBe(
      // The expedite takes until 3 Nov, a day past the date's latest start.
      "Expedite “Item e” now. “Item f-soon” must start by 2 Nov to land by 30 Nov. One at a time, “Item f-soon” would land on 1 Dec, 1 day after its date: work on two at once, or agree a new date. Of the rest, do “Item s2” first (CD3 9,000). 1 initiative has no urgency profile yet. 1 initiative not scored yet: add a duration."
    );
  });

  /** The queue as the page numbers it, with each fixed date's line. */
  const queue = (list: PrioritizationItem[]) => {
    const ranked = rankMethodRows("cost-of-delay", list);
    return {
      order: ranked.map((r) => r.row.id),
      ranks: ranked.map((r) => r.rank),
      says: codVerdict(ranked, TODAY),
      line: (id: string) => {
        const start = fixedDateStart(ranked.find((r) => r.row.id === id)!, TODAY);
        return start && startText(start, TODAY);
      },
    };
  };

  it("accumulates half weeks before rounding the finish date, across lane boundaries too", () => {
    for (const firstLane of ["fixed_date", "standard", "expedite"]) {
      const pair = [
        scored(
          "first",
          2000,
          0.5,
          firstLane,
          firstLane === "fixed_date" ? "2026-11-03" : undefined
        ),
        scored("second", 1000, 0.5, "fixed_date", "2026-11-03"),
      ];
      const ranked = rankMethodRows("cost-of-delay", pair);
      expect(ranked.map((r) => r.row.id)).toEqual(["first", "second"]);
      expect(ranked[1].result.extra).toMatchObject({ doneOn: "2026-11-03", daysLate: 0 });
      expect(codVerdict(ranked, TODAY)).not.toMatch(/renegotiate|late by|day late/);
    }
  });

  it("does the work that fits in before a date that is far off", () => {
    // The certificate, due in a year, went first: two weeks' wait for the
    // checkout fix, $100,000, to start 50 weeks early.
    const q = queue([
      scored("certificate", 5000, 2, "fixed_date", "2027-10-25"),
      scored("checkout", 50000, 2, "standard"),
    ]);
    expect(q.order).toEqual(["checkout", "certificate"]);
    expect(q.ranks).toEqual([1, 2]);
    expect(q.line("certificate")).toBe("Later: start by 11 Oct 2027 to land by 25 Oct 2027");
    expect(q.says).toBe(
      "Do first: “Item checkout” (CD3 25,000). “Item certificate” can wait: start it by 11 Oct 2027 to land by 25 Oct 2027."
    );
  });

  it("takes the date before the work that would make it late", () => {
    // Two weeks fit in before 10 Nov, two weeks and a half don't.
    const date = scored("date", 1000, 4, "fixed_date", "2026-12-08");
    expect(queue([date, scored("s", 90000, 2, "standard")]).order).toEqual(["s", "date"]);
    const tight = queue([date, scored("s", 90000, 2.5, "standard")]);
    expect(tight.order).toEqual(["date", "s"]);
    expect(tight.line("date")).toBe("Start by 10 Nov to land by 8 Dec");
    // The top of the standard work decides: a smaller one doesn't jump it.
    const three = [date, scored("s", 90000, 2.5, "standard"), scored("small", 1000, 1, "standard")];
    expect(queue(three).order).toEqual(["date", "s", "small"]);
  });

  it("names a date that can't be met one after the other", () => {
    const q = queue([
      scored("tax", 1000, 4, "fixed_date", "2026-12-08"),
      scored("access", 1000, 4, "fixed_date", "2026-12-15"),
    ]);
    // Each had a start of its own ahead of it, and nothing said both were off.
    expect(q.line("tax")).toBe("Start by 10 Nov to land by 8 Dec");
    expect(q.line("access")).toBe(
      "Start by 17 Nov to land by 15 Dec. One at a time it would land on 22 Dec, 7 days late"
    );
    expect(q.says).toBe(
      "“Item tax” must start by 10 Nov to land by 8 Dec. One at a time, “Item access” would land on 22 Dec, 7 days after its date: work on two at once, or agree a new date."
    );
  });

  it("starts a date early enough for the ones after it", () => {
    // On its own the first could wait until 29 Dec; the second needs all of January.
    const q = queue([
      scored("first", 1000, 2, "fixed_date", "2027-01-12"),
      scored("second", 1000, 4, "fixed_date", "2027-01-19"),
    ]);
    expect(q.order).toEqual(["first", "second"]);
    expect(q.line("first")).toBe(
      "Start by 8 Dec to land by 12 Jan 2027 and leave time for the next date"
    );
    expect(q.line("second")).toBe("Start by 22 Dec to land by 19 Jan 2027");
    // Without the reason the day looks three weeks too early for two weeks' work.
    expect(q.says).toBe(
      "“Item first” must start by 8 Dec to land by 12 Jan 2027 and leave time for “Item second”."
    );
    // Work that would fit before the first alone doesn't fit before both.
    const s = scored("s", 9000, 7, "standard");
    expect(queue([s, scored("first", 1000, 2, "fixed_date", "2027-01-12")]).order[0]).toBe("s");
    const both = queue([
      s,
      scored("first", 1000, 2, "fixed_date", "2027-01-12"),
      scored("second", 1000, 4, "fixed_date", "2027-01-19"),
    ]);
    expect(both.order).toEqual(["first", "second", "s"]);
  });

  it("does the quick win first when two dates further on clash anyway", () => {
    // The two dates can't both be met whatever goes first, and are far off. The
    // $50,000 a week fix came last, after 46 weeks: about $2.3M of waiting.
    const q = queue([
      scored("rule-a", 5000, 20, "fixed_date", "2027-08-03"),
      scored("rule-b", 5000, 26, "fixed_date", "2027-08-31"),
      scored("checkout", 50000, 2, "standard"),
    ]);
    expect(q.order).toEqual(["checkout", "rule-a", "rule-b"]);
    // Work worth less than the date it would hold up further waits, as before.
    expect(
      queue([
        scored("rule-a", 5000, 20, "fixed_date", "2027-08-03"),
        scored("rule-b", 5000, 26, "fixed_date", "2027-08-31"),
        scored("tidy", 100, 2, "standard"),
      ]).order
    ).toEqual(["rule-a", "rule-b", "tidy"]);
    // And a date that can still be met is never given up for it: A has a week
    // to spare, not two, so the fix waits until both are done.
    expect(
      queue([
        scored("rule-a", 5000, 20, "fixed_date", "2027-03-23"),
        scored("rule-b", 5000, 26, "fixed_date", "2027-09-20"),
        scored("checkout", 50000, 2, "standard"),
      ]).order
    ).toEqual(["rule-a", "rule-b", "checkout"]);
  });

  it("orders an item whose date has passed by its CD3", () => {
    const q = queue([
      scored("old", 500, 2, "fixed_date", "2026-06-01"),
      scored("checkout", 50000, 2, "standard"),
      scored("tidy", 100, 2, "standard"),
    ]);
    expect(q.order).toEqual(["checkout", "old", "tidy"]);
    expect(q.line("old")).toBe("Missed its date, 1 Jun: it goes by CD3");
    expect(q.says).toBe("Do first: “Item checkout” (CD3 25,000).");
  });

  it("orders a date that can't be made any more by its CD3, so it doesn't take the next one down too", () => {
    // Four weeks of work and five days to go: late whatever is done. It went
    // first, and the page said the rule couldn't be made one at a time either.
    const lost = scored("launch", 1000, 4, "fixed_date", "2026-11-09");
    const rule = scored("rule", 50000, 3, "fixed_date", "2026-12-14");
    const q = queue([lost, rule]);
    expect(q.order).toEqual(["rule", "launch"]);
    expect(q.says).toBe(
      "“Item rule” must start by 23 Nov to land by 14 Dec. Of the rest, do “Item launch” first (CD3 250). “Item launch” is late: it had to start by 12 Oct to land by 9 Nov."
    );
    expect(q.line("rule")).toBe("Start by 23 Nov to land by 14 Dec");
    expect(q.line("launch")).toBe(
      "Late: it had to start by 12 Oct to land by 9 Nov, so it goes by CD3"
    );
    // Worth more than the standard work, it still goes before it; worth less, after.
    const s = scored("s", 9000, 1, "standard");
    const dear = queue([scored("launch", 90000, 4, "fixed_date", "2026-11-09"), s]);
    expect(dear.order).toEqual(["launch", "s"]);
    expect(dear.says).toBe(
      "Do first: “Item launch” (CD3 22,500). “Item launch” is late: it had to start by 12 Oct to land by 9 Nov."
    );
    expect(queue([lost, s]).order).toEqual(["s", "launch"]);
    // Just in time today is not late, and still goes first.
    const now = scored("now", 500, 2, "fixed_date", "2026-11-10");
    expect(queue([now, scored("checkout", 50000, 2, "standard")]).order).toEqual([
      "now",
      "checkout",
    ]);
    // A day less, and it is.
    const missed = scored("now", 500, 2, "fixed_date", "2026-11-09");
    expect(queue([missed, scored("checkout", 50000, 2, "standard")]).order).toEqual([
      "checkout",
      "now",
    ]);
  });

  it("names the late date that comes first, and counts the others", () => {
    const late = (id: string, perWeek: number) =>
      scored(id, perWeek, 4, "fixed_date", "2026-11-09");
    const s = scored("s", 90000, 1, "standard");
    expect(queue([late("a", 1000), late("b", 8000), s]).says).toBe(
      "Do first: “Item s” (CD3 90,000). “Item b” is late: it had to start by 12 Oct to land by 9 Nov, and “Item a” is late too."
    );
    expect(queue([late("a", 1000), late("b", 8000), late("c", 500), s]).says).toMatch(
      /“Item b” is late: .+, and 2 more are late too\.$/
    );
  });

  it("of two that are late whatever is done, starts with the one that costs more", () => {
    const soon = scored("soon", 5000, 5, "fixed_date", "2026-11-20");
    const penalty = scored("penalty", 16000, 0.5, "fixed_date", "2026-10-20");
    expect(queue([soon, penalty]).order).toEqual(["penalty", "soon"]);
    // Standard work that costs more goes first as well.
    expect(queue([soon, scored("s", 90000, 1, "standard")]).order).toEqual(["s", "soon"]);
  });

  it("numbers the rows on the page in the order to work them", () => {
    useWorkspaceStore.setState({
      prioritizations: [
        scored("certificate", 5000, 2, "fixed_date", "2027-10-25"),
        scored("checkout", 50000, 2, "standard"),
      ],
    });
    render(<CostOfDelayClient />);
    expect(
      within(lane(/^Fixed date/)).getByText("Later: start by 11 Oct 2027 to land by 25 Oct 2027")
    ).toHaveClass("text-sub");
    expect(within(lane(/^Fixed date/)).getByLabelText("Rank 2")).toBeInTheDocument();
    expect(within(lane(/^Standard/)).getByLabelText("Rank 1")).toBeInTheDocument();
  });

  it("announces an edit that moves a row to another lane, and keeps focus on the row", async () => {
    useWorkspaceStore.setState({ prioritizations: [scored("a", 1000, 2, "standard")] });
    render(
      <LiveAnnouncerProvider>
        <CostOfDelayClient />
      </LiveAnnouncerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Item a" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
    const profile = within(editor).getByRole("radiogroup", { name: "Urgency profile" });
    expect(profile).toHaveAttribute("aria-required", "true");
    fireEvent.click(within(profile).getByRole("radio", { name: "Expedite" }));
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));
    expect(stored("a")?.fields).toMatchObject({ urgency: "expedite" });
    expect(within(lane(/^Expedite/)).getByRole("button", { name: "Edit Item a" })).toHaveFocus();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Moved “Item a” to Expedite: do now."
      )
    );
  });

  it("marks a fixed date whose latest start has passed as late", () => {
    useWorkspaceStore.setState({
      prioritizations: [scored("f", 2000, 4, "fixed_date", "2026-11-10")],
    });
    render(<CostOfDelayClient />);
    const late = within(lane(/Fixed date/)).getByText(
      "Late: it had to start by 13 Oct to land by 10 Nov, so it goes by CD3"
    );
    expect(late).toHaveClass("text-danger");
    expect(
      screen.getByText("“Item f” is late: it had to start by 13 Oct to land by 10 Nov.")
    ).toBeInTheDocument();
  });

  it("counts a legacy duration under half a week as 0.5, says so, and scores a zero cost as 0", () => {
    useWorkspaceStore.setState({
      prioritizations: [scored("h", 1000, 0.25, "standard"), scored("z", 0, 2, "standard")],
    });
    render(<CostOfDelayClient />);
    expect(
      screen.getByText("Duration 0.25 is below half a week and counts as 0.5. Edit it.")
    ).toBeInTheDocument();
    const standard = within(lane(/^Standard/)).getAllByRole("listitem");
    expect(standard[0]).toHaveTextContent("2,000");
    // A cost of 0 is a real CD3 of 0, not "Not scored".
    expect(standard[1]).toHaveTextContent("0");
    expect(standard[1]).not.toHaveTextContent("Not scored");
  });

  it("formats huge values without breaking", () => {
    const md = toMarkdown(
      rankMethodRows("cost-of-delay", [scored("x", 1e9, 0.5, "standard")]),
      NOW
    );
    expect(md).toContain("| 1 | Item x | $1,000,000,000 | 0.5 | 2,000,000,000 |");
  });
});

describe("Cost of Delay rows from before CD3", () => {
  const legacy = row(
    "old",
    "Checkout redesign",
    { perWeekUsd: 3000, weeksDelayed: 6, totalCost: 18000 },
    { score: 18000 }
  );

  it("reads as Not scored with the old total, and scores once a duration is added", () => {
    useWorkspaceStore.setState({ prioritizations: [legacy] });
    render(<CostOfDelayClient />);
    const waiting = lane("Not scored: add a duration");
    expect(within(waiting).getByText("Checkout redesign")).toBeInTheDocument();
    expect(
      within(waiting).getByText(
        "Add a duration to score it (old total $18,000, per week × weeks delayed)."
      )
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit Checkout redesign" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    // The cost per week comes across; the duration and profile are new.
    expect(within(editor).getByLabelText(COST)).toHaveValue(3000);
    fireEvent.change(within(editor).getByLabelText(DURATION), { target: { value: "2" } });
    fireEvent.click(within(editor).getByRole("radio", { name: "Standard" }));
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));

    expect(stored("old")).toMatchObject({
      score: 1500,
      status: "scored",
      // The old figures stay for reference.
      fields: { perWeekUsd: 3000, durationWeeks: 2, urgency: "standard", weeksDelayed: 6 },
    });
    expect(within(lane(/^Standard/)).getByText("Checkout redesign")).toBeInTheDocument();
  });

  it("deletes with Undo", () => {
    useWorkspaceStore.setState({ prioritizations: [legacy] });
    render(<CostOfDelayClient />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Checkout redesign" }));
    expect(rows()).toEqual([]);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “Checkout redesign”");
    act(() => opts.action.onClick());
    expect(rows().map((r) => r.id)).toEqual(["old"]);
  });
});

describe("Cost of Delay example, export and the hub", () => {
  it("loads every profile from the empty state, says what to do first, and clears", () => {
    render(<CostOfDelayClient />);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(rows()).toHaveLength(6);
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Expedite “Fix the double-charge bug” now. “Meet the accessibility deadline” must start by 10 Nov to land by 8 Dec. Of the rest, do “Saved cards for returning shoppers” first (CD3 4,500)."
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/per week across 6 scored initiatives/)).toHaveTextContent(
      "Waiting costs $91,000 per week across 6 scored initiatives."
    );
    expect(screen.getByRole("figure", { name: "Top 10 by CD3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(rows()).toEqual([]);
  });

  it("exports the lanes, CD3, starts and the verdict", () => {
    const md = toMarkdown(rankMethodRows("cost-of-delay", buildExample(NOW)), NOW);
    expect(md).toContain("# Cost of Delay — 27 Oct 2026");
    expect(md).toContain("## Expedite: do now (1)");
    expect(md).toContain(
      "| 2 | Meet the accessibility deadline | $25,000 | 4 | 6,250 | Start by 10 Nov to land by 8 Dec |"
    );
    expect(md).toContain("## Intangible: by CD3 (1)");
    expect(md).toContain("Waiting costs $91,000 per week across 6 scored initiatives.");
    expect(md).toContain("**Expedite “Fix the double-charge bug” now.");
  });

  it("writes the CSV's CD3 as a number, not thousands-separated text", () => {
    const csv = COD_TOOL.csv!(
      rankMethodRows("cost-of-delay", [
        scored("s", 12000, 3, "standard"),
        scored("t", 1000, 3, "standard"),
        row("old", "Old", { perWeekUsd: 500, weeksDelayed: 4, totalCost: 2000 }),
      ])
    );
    expect(csv.rows.map((r) => r[4])).toEqual([4000, 333.33, ""]);
  });

  it("gives the hub the row's CD3 and lane for a linked item", () => {
    const item: BacklogItem = { id: "b1", name: "Linked", updatedAt: "2026-10-20T09:00:00.000Z" };
    const linked = { ...scored("l", 6000, 3, "standard"), backlogItemId: "b1" };
    expect(frameworkScores(item, [linked])).toMatchObject({ cd3: 2000, urgency: "standard" });
  });
});

describe("Cost of Delay page and agent agree", () => {
  it("list_scored has the page's order, CD3 and lanes", async () => {
    const list = [
      scored("s", 9000, 3, "standard"),
      scored("e", 100, 1, "expedite"),
      row("old", "Old", { perWeekUsd: 500, weeksDelayed: 4, totalCost: 2000 }),
      scored("f", 1000, 1, "fixed_date", "2026-11-20"),
    ];
    useWorkspaceStore.setState({ prioritizations: list });
    render(<CostOfDelayClient />);
    const listed = (await registry
      .get("tool.cost_of_delay.list_scored")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      items: { id: string; score: number | null; rank: number | null; bucket: string | null }[];
    };
    const page = rankMethodRows("cost-of-delay", list);
    expect(listed.items.map((i) => [i.id, i.score, i.rank, i.bucket])).toEqual(
      page.map((r) => [r.row.id, r.result.score, r.rank, r.result.bucket])
    );
    expect(listed.items.map((i) => i.id)).toEqual(["e", "f", "s", "old"]);
  });
});
