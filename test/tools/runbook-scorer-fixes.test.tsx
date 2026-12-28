import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { generateRunbookScorerPrompts } from "@/lib/ai-prompts/runbook-scorer";

/**
 * Runbook scorer:
 * - Freshness was a manual score with no link to "Last reviewed". Setting
 *   the review date now derives Freshness from its age (≤30 days = 5 …
 *   older than a year = 1) and says so; picking a level still overrides it.
 *   It keeps falling as the review, or the day a level was picked, gets
 *   older, on the page and for agents.
 * - Audit E20/T062: a new runbook was stored as 3 / 3 / untested and scored
 *   2.33, the same as a human rating, and with freshness 3 it never counted
 *   as stale. A new runbook is now "Not scored": no hygiene until all three
 *   answers are in, and each KPI counts the runbooks that answered it.
 *   Clear takes Freshness, Completeness or Tested back to not scored.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData?: { rows: unknown[][] } }) => (
    <pre data-testid="export-csv">{JSON.stringify(csvData?.rows)}</pre>
  ),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { RunbookScorerClient } from "@/app/(tools)/runbook-scorer/runbook-scorer-client";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/runbook-scorer";
import type { Runbook } from "@/lib/stores/workspace-types";

const runbooks = () => (useWorkspaceStore.getState().runbookScorers ?? [])[0]?.runbooks ?? [];
const runbook = () => runbooks()[0];
const byName = (name: string) => runbooks().find((r) => r.name === name);
const group = (name: string) => screen.getByRole("radiogroup", { name });
const pick = (name: string, option: string) =>
  fireEvent.click(within(group(name)).getByRole("radio", { name: option }));
// The KPI row comes first ("Runbooks" is also the table's title).
const kpi = (label: string) => screen.getAllByText(label)[0].parentElement?.parentElement;
const csvRows = () =>
  JSON.parse(screen.getByTestId("export-csv").textContent ?? "[]") as unknown[][];

function setReviewed(date: string) {
  const input = screen.getByLabelText("Last reviewed");
  fireEvent.change(input, { target: { value: date } });
  fireEvent.blur(input);
}

function addRunbook(name: string) {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: /Add runbook/ }));
}

const LEGACY = {
  id: "rb1",
  name: "DB failover",
  freshness: 3,
  completeness: 3,
  testedRecently: false,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 12));
  useWorkspaceStore.setState({
    runbookScorers: [{ id: "runbookScorer:current", runbooks: [LEGACY] }] as never,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Runbook freshness from Last reviewed", () => {
  it("derives freshness from the review date's age", () => {
    render(<RunbookScorerClient />);
    expect(screen.getByText("Set Last reviewed to get a suggested freshness.")).toBeInTheDocument();

    setReviewed("2026-10-09"); // 10 days ago
    expect(runbook()?.lastReviewedAt).toBe("2026-10-09");
    expect(runbook()?.freshness).toBe(5);
    expect(group("Freshness for DB failover")).toHaveAccessibleDescription(
      "Suggested 5 from Last reviewed 10 days ago. Pick another level to override."
    );

    setReviewed("2026-06-01"); // 140 days ago
    expect(runbook()?.freshness).toBe(3);

    setReviewed("2025-01-15"); // over a year ago
    expect(runbook()?.freshness).toBe(1);
  });

  it("still lets a picked level override the suggestion", () => {
    render(<RunbookScorerClient />);
    setReviewed("2026-10-09");
    pick("Freshness for DB failover", "4");
    expect(runbook()?.freshness).toBe(4);
    expect(runbook()?.lastReviewedAt).toBe("2026-10-09");
  });
});

describe("Runbook scorer: a runbook nobody opens goes stale by itself", () => {
  const seed = (patch: Partial<Runbook>) =>
    useWorkspaceStore.setState({
      runbookScorers: [
        {
          id: "runbookScorer:current",
          runbooks: [{ ...LEGACY, freshness: 5, completeness: 5, testedRecently: true, ...patch }],
        } as never,
      ],
    });
  const setDay = (y: number, m: number, d: number) => vi.setSystemTime(new Date(y, m - 1, d, 12));
  const openOn = (y: number, m: number, d: number) => {
    cleanup();
    setDay(y, m, d);
    render(<RunbookScorerClient />);
  };
  const act = (verb: string, params: object = {}) =>
    registry
      .get(`tool.runbook_scorer.${verb}`)!
      .handler(params, { userId: "u", source: "agent", squadProfileIds: [] });
  const freshness = () => group("Freshness for DB failover");
  const picked = () =>
    within(freshness())
      .getAllByRole("radio")
      .find((r) => r.getAttribute("aria-checked") === "true")?.textContent;

  it("in the tiles, the list, the export and the agent's answer", async () => {
    seed({ lastReviewedAt: "2025-11-18" });
    for (const [day, level, hygiene, stale] of [
      [[2026, 2, 20], 3, "4.33", 0],
      [[2026, 6, 20], 2, "4.00", 1],
      [[2026, 12, 23], 1, "3.67", 1],
    ] as const) {
      openOn(...(day as [number, number, number]));
      expect(screen.getByText(`Hygiene ${hygiene}`)).toBeInTheDocument();
      expect(picked()).toBe(String(level));
      expect(kpi("Avg hygiene")).toHaveTextContent(hygiene);
      expect(kpi("Stale (freshness <3)")).toHaveTextContent(`(freshness <3)${stale}`);
      expect(csvRows()[0].slice(2, 3)).toEqual([level]);
      expect(await act("list_state")).toMatchObject({
        avgHygiene: Number(hygiene),
        staleCount: stale,
        runbooks: [{ freshness: level }],
      });
    }
    // Reading it changes nothing: the record is as it was saved.
    expect(runbook()?.freshness).toBe(5);
  });

  it("ages a level picked by hand from that day, says so, and drops it for a new review", () => {
    seed({ freshness: 2, lastReviewedAt: "2025-01-10" });
    openOn(2026, 6, 1);
    pick("Freshness for DB failover", "5");
    expect(runbook()).toMatchObject({ freshness: 5, freshnessSetAt: "2026-06-01" });
    expect(freshness()).toHaveAccessibleDescription(
      "Set by hand today, and it ages from that day. A new Last reviewed date replaces it."
    );
    openOn(2026, 7, 11); // 40 days on
    expect(picked()).toBe("4");
    expect(freshness()).toHaveAccessibleDescription(/^Set by hand 40 days ago/);

    setReviewed("2026-07-11");
    expect(runbook()).not.toHaveProperty("freshnessSetAt");
    expect(picked()).toBe("5");
    expect(freshness()).toHaveAccessibleDescription(
      "Suggested 5 from Last reviewed today. Pick another level to override."
    );
  });

  it("keeps today's level when the review date is taken away, and Clear drops the day too", () => {
    seed({ lastReviewedAt: "2025-01-10" });
    openOn(2026, 6, 1);
    expect(picked()).toBe("1");
    setReviewed("");
    expect(runbook()).toMatchObject({ freshness: 1 });
    expect(runbook()).not.toHaveProperty("lastReviewedAt");
    pick("Freshness for DB failover", "4");
    fireEvent.click(screen.getByRole("button", { name: "Clear Freshness for DB failover" }));
    expect(runbook()).not.toHaveProperty("freshness");
    expect(runbook()).not.toHaveProperty("freshnessSetAt");
  });

  it("says when there is no review date to go stale from", () => {
    seed({});
    openOn(2030, 1, 1);
    expect(screen.getByText("No review date")).toBeInTheDocument();
    expect(kpi("Stale (freshness <3)")).toHaveTextContent(
      "01 without a review date can't go stale"
    );
  });

  it("doesn't say so of one that already counts as stale", () => {
    seed({ freshness: 2 });
    openOn(2026, 6, 1);
    const tile = kpi("Stale (freshness <3)");
    expect(tile).toHaveTextContent("1");
    expect(tile).not.toHaveTextContent("can't go stale");
  });

  it("ages a level an agent sets, and null clears it with its day", async () => {
    seed({ lastReviewedAt: "2025-01-10" });
    setDay(2026, 6, 1);
    await act("score_runbook", { runbookId: "rb1", freshness: 4 });
    expect(await act("list_state")).toMatchObject({ runbooks: [{ freshness: 4 }] });
    setDay(2026, 12, 23);
    expect(await act("list_state")).toMatchObject({ staleCount: 1, runbooks: [{ freshness: 2 }] });
    await act("score_runbook", { runbookId: "rb1", freshness: null });
    expect(runbook()).not.toHaveProperty("freshnessSetAt");
  });
});

describe("Runbook scorer: on a phone", () => {
  it("keeps the table's hidden Actions label inside its scroll area", () => {
    render(<RunbookScorerClient />);
    // jsdom has no layout. In a browser the label, placed from the page
    // instead, made it 548 px wide on a 375 px screen.
    expect(screen.getByText("Actions").closest(".overflow-x-auto")).toHaveClass("relative");
  });
});

describe("Runbook scorer: a new runbook is not scored (E20/T062)", () => {
  it("adds a runbook with no scores, and it doesn't move the hygiene KPIs", () => {
    render(<RunbookScorerClient />);
    addRunbook("API incident");
    const added = byName("API incident");
    expect(added).toBeDefined();
    expect(added).not.toHaveProperty("freshness");
    expect(added).not.toHaveProperty("completeness");
    expect(added).not.toHaveProperty("testedRecently");

    // The legacy 3 / 3 / untested rating stays a rating: 2.33 over 1 of 2.
    expect(kpi("Avg hygiene")).toHaveTextContent("2.33");
    expect(kpi("Avg hygiene")).toHaveTextContent("of 5 · 1 of 2 scored");
    expect(kpi("Runbooks")).toHaveTextContent("1 not scored yet");
    // Not counted fresh or tested: named as unknown instead.
    expect(kpi("Stale (freshness <3)")).toHaveTextContent("1 without a freshness score");
    expect(kpi("Untested")).toHaveTextContent("1");
    expect(kpi("Untested")).toHaveTextContent("1 not answered");
    expect(screen.getByText(/Hygiene not scored \(0 of 3 answered\)/)).toBeInTheDocument();
    for (const radio of within(group("Freshness for API incident")).getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }

    const row = csvRows().find((r) => r[0] === "API incident");
    expect(row).toEqual([
      "API incident",
      "",
      "not scored",
      "not scored",
      "not answered",
      "",
      "not scored",
      "",
    ]);
  });

  it("scores it once all three are answered: 5 / 3 / tested is 4.33", () => {
    useWorkspaceStore.setState({ runbookScorers: [] });
    render(<RunbookScorerClient />);
    addRunbook("API incident");
    expect(kpi("Avg hygiene")).toHaveTextContent("—");
    pick("Freshness for API incident", "5");
    pick("Completeness for API incident", "3");
    expect(screen.getByText(/Hygiene not scored \(2 of 3 answered\)/)).toBeInTheDocument();
    // The table and the detail both offer Tested; either answers it.
    fireEvent.click(
      within(
        screen.getAllByRole("radiogroup", { name: "Tested recently for API incident" })[0]
      ).getByRole("radio", { name: "Yes" })
    );
    expect(byName("API incident")).toMatchObject({
      freshness: 5,
      completeness: 3,
      testedRecently: true,
    });
    expect(screen.getByText("Hygiene 4.33")).toBeInTheDocument();
    expect(kpi("Avg hygiene")).toHaveTextContent("4.33");
    expect(kpi("Avg hygiene")).toHaveTextContent("1 of 1 scored");
    expect(csvRows()[0]).toEqual(["API incident", "", 5, 3, "yes", "", "4.33", ""]);
  });

  it("Clear takes each answer back to not scored", () => {
    render(<RunbookScorerClient />);
    expect(screen.getByText("Hygiene 2.33")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear Freshness for DB failover" }));
    expect(runbook()).not.toHaveProperty("freshness");
    expect(runbook()).toMatchObject({ completeness: 3, testedRecently: false });
    expect(screen.getByText(/Hygiene not scored \(2 of 3 answered\)/)).toBeInTheDocument();
    for (const radio of within(group("Freshness for DB failover")).getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }
    expect(kpi("Avg hygiene")).toHaveTextContent("—");
    expect(kpi("Avg hygiene")).toHaveTextContent("0 of 1 scored");
    expect(kpi("Stale (freshness <3)")).toHaveTextContent("1 without a freshness score");
    // Clear is offered only while there is an answer to take back.
    expect(screen.queryByRole("button", { name: "Clear Freshness for DB failover" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear Completeness for DB failover" }));
    expect(runbook()).not.toHaveProperty("completeness");

    fireEvent.click(screen.getByRole("button", { name: "Clear Tested recently for DB failover" }));
    expect(runbook()).not.toHaveProperty("testedRecently");
    // Neither Yes nor No, in the table or the detail.
    for (const g of screen.getAllByRole("radiogroup", {
      name: "Tested recently for DB failover",
    })) {
      for (const radio of within(g).getAllByRole("radio")) {
        expect(radio).toHaveAttribute("aria-checked", "false");
      }
    }
    expect(kpi("Untested")).toHaveTextContent("1 not answered");
    expect(
      screen.queryByRole("button", { name: "Clear Tested recently for DB failover" })
    ).toBeNull();
    expect(screen.getByText(/Hygiene not scored \(0 of 3 answered\)/)).toBeInTheDocument();
    expect(csvRows()[0]).toEqual([
      "DB failover",
      "",
      "not scored",
      "not scored",
      "not answered",
      "",
      "not scored",
      "",
    ]);
  });

  it("Clear on Freshness or Completeness leaves focus on that scale's 1, not on the page", () => {
    render(<RunbookScorerClient />);
    for (const field of ["Freshness", "Completeness"]) {
      const clear = screen.getByRole("button", { name: `Clear ${field} for DB failover` });
      clear.focus(); // as a keyboard user reaches it
      fireEvent.click(clear);
      expect(screen.queryByRole("button", { name: `Clear ${field} for DB failover` })).toBeNull();
      const first = within(group(`${field} for DB failover`)).getByRole("radio", { name: "1" });
      expect(first).toHaveFocus();
      expect(first).toHaveAttribute("aria-checked", "false");
    }
    expect(runbook()).not.toHaveProperty("freshness");
    expect(runbook()).not.toHaveProperty("completeness");
  });

  it("Clear on Tested recently leaves focus on the detail's Yes, not on the page", () => {
    render(<RunbookScorerClient />);
    const clear = screen.getByRole("button", { name: "Clear Tested recently for DB failover" });
    clear.focus(); // as a keyboard user reaches it
    fireEvent.click(clear);
    expect(runbook()).not.toHaveProperty("testedRecently");
    // The table's group comes first; the detail's sits beside the Clear.
    const [, detail] = screen.getAllByRole("radiogroup", {
      name: "Tested recently for DB failover",
    });
    const yes = within(detail).getByRole("radio", { name: "Yes" });
    expect(yes).toHaveFocus();
    expect(yes).toHaveAttribute("aria-checked", "false");
  });

  it("names each runbook's Clear after the runbook", () => {
    useWorkspaceStore.setState({
      runbookScorers: [
        {
          id: "runbookScorer:current",
          runbooks: [LEGACY, { ...LEGACY, id: "rb2", name: "API incident" }],
        },
      ] as never,
    });
    render(<RunbookScorerClient />);
    for (const name of ["DB failover", "API incident"]) {
      for (const field of ["Freshness", "Completeness", "Tested recently"]) {
        expect(
          screen.getByRole("button", { name: `Clear ${field} for ${name}` })
        ).toBeInTheDocument();
      }
    }
  });

  it("the AI prompt says not scored instead of 3 / untested", () => {
    const [gaps] = generateRunbookScorerPrompts({
      runbooks: [
        {
          name: "DB failover",
          freshness: 3,
          completeness: 3,
          testedRecently: false,
          hygiene: 7 / 3,
        },
        { name: "API incident", hygiene: null },
      ],
      avgHygiene: 7 / 3,
      scoredCount: 1,
      staleCount: 0,
      freshnessUnscored: 1,
      untestedCount: 1,
      testedUnanswered: 1,
    });
    expect(gaps.prompt).toContain("Avg hygiene: 2.33 / 5 over 1 of 2 runbooks fully scored.");
    expect(gaps.prompt).toContain("Stale runbooks: 0 (1 without a freshness score).");
    expect(gaps.prompt).toMatch(
      /API incident \| — \| not scored \| not scored \| not answered \| not scored/
    );
  });
});

describe("Runbook scorer: what it refuses, and says", () => {
  it("asks for a name instead of doing nothing", () => {
    render(<RunbookScorerClient />);
    fireEvent.click(screen.getByRole("button", { name: /Add runbook/ }));
    expect(runbooks()).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a name.");
    expect(screen.getByLabelText("Name")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "x" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refuses a review that hasn't happened yet, or in the year 0202, and keeps the saved one", () => {
    render(<RunbookScorerClient />);
    setReviewed("2026-10-01");
    setReviewed("2030-01-01");
    expect(screen.getByRole("alert")).toHaveTextContent("That day hasn't happened yet.");
    setReviewed("0202-10-01");
    expect(screen.getByRole("alert")).toHaveTextContent("Check the year.");
    expect(runbook().lastReviewedAt).toBe("2026-10-01");
  });

  it("a review date with a part missing doesn't clear the saved one", () => {
    render(<RunbookScorerClient />);
    setReviewed("2026-10-01");
    const input = screen.getByLabelText("Last reviewed");
    // What the browser says of a date box with a part missing; its value is "".
    Object.defineProperty(input, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(runbook().lastReviewedAt).toBe("2026-10-01");
    expect(screen.getByRole("alert")).toHaveTextContent("Finish the date, or clear it.");
  });

  it("removing one hands the focus to the next, then to the name box", async () => {
    render(<RunbookScorerClient />);
    addRunbook("Cache flush");
    const press = (name: string) => {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    press("Remove Cache flush");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove DB failover" })).toHaveFocus()
    );
    press("Remove DB failover");
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
  });
});
