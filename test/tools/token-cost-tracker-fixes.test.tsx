import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Token-Cost Tracker:
 *  - Log used to do nothing, with no error, when Cost was blank and the
 *    model wasn't in the price table;
 *  - a typed cost of 0 was swapped for the price table's cost;
 *  - a cleared Date was saved as no date, which counted in the total but
 *    not in the last 30 days or the budget check;
 *  - the spend log shows the latest 50 rows and now says so, and shows the
 *    rest on request: a wrong old entry still counted and couldn't be removed;
 *  - "5-" in a number box read as empty: the cost came from the price table,
 *    the tokens as 0;
 *  - a day in the future counted in the total but not in the budget check;
 *  - the budget line was left out when every day was below it.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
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

import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";

const spend = () => useWorkspaceStore.getState().tokenSpend ?? [];
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const logSpend = () => fireEvent.click(screen.getByRole("button", { name: "Log" }));

const entry = (i: number): TokenSpend => ({
  id: `t${i}`,
  feature: `Feature ${i}`,
  model: "custom",
  date: `2026-09-${String((i % 28) + 1).padStart(2, "0")}`,
  inputTokens: 100,
  outputTokens: 100,
  costUsd: 1,
});

beforeEach(() => {
  useWorkspaceStore.setState({ tokenSpend: [] });
});

describe("Token-Cost Tracker: Log explains why it can't log", () => {
  it("asks for a cost when the model isn't in the price table", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "in-house-llm");
    type("Input tokens", "1000");
    type("Output tokens", "500");
    logSpend();

    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "“in-house-llm” isn't in the price table, so the cost can't be worked out. Type the Cost in USD."
    );
    expect(screen.getByLabelText("Cost USD")).toHaveAttribute(
      "aria-describedby",
      screen.getByRole("alert").id
    );
  });

  it("logs once a cost is typed, and the message goes away", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "in-house-llm");
    logSpend();
    type("Cost USD", "0.42");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    logSpend();

    expect(spend()).toHaveLength(1);
    expect(spend()[0]).toMatchObject({ feature: "Search", model: "in-house-llm", costUsd: 0.42 });
  });

  it("still fills in the cost from the price table for a known model", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "claude-sonnet-4-6");
    type("Input tokens", "1000");
    type("Output tokens", "500");
    logSpend();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(spend()).toHaveLength(1);
    expect(spend()[0].costUsd).toBeGreaterThan(0);
  });

  it("keeps a typed cost of 0 for a known model: the run was free", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "claude-sonnet-4-6");
    type("Input tokens", "1000000");
    type("Output tokens", "500000");
    type("Cost USD", "0");
    logSpend();

    expect(spend()).toHaveLength(1);
    expect(spend()[0]).toMatchObject({ costUsd: 0, inputTokens: 1_000_000, outputTokens: 500_000 });
  });

  it("asks for tokens when the model is known but they're missing", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "claude-sonnet-4-6");
    logSpend();
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter the input and output tokens/);
  });

  it("asks for the feature first", () => {
    render(<TokenCostTrackerClient />);
    type("Cost USD", "1");
    logSpend();
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the feature this spend belongs to.");
  });
});

describe("Token-Cost Tracker: spend needs a day", () => {
  it("asks for the date when the box was cleared, and logs once it has one", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Chat");
    type("Model", "custom");
    type("Cost USD", "40");
    const today = (screen.getByLabelText("Date") as HTMLInputElement).value;
    type("Date", "");
    logSpend();
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter the date of this spend.");

    type("Date", today);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    logSpend();
    expect(spend()).toHaveLength(1);
    expect(spend()[0]).toMatchObject({ date: today, costUsd: 40 });
    // Total and last 30 days agree.
    expect(screen.getAllByText("$40.00").length).toBeGreaterThanOrEqual(2);
  });
});

describe("Token-Cost Tracker: the spend log says when it's truncated", () => {
  it("says it shows the latest 50 of N", () => {
    useWorkspaceStore.setState({ tokenSpend: Array.from({ length: 55 }, (_, i) => entry(i)) });
    render(<TokenCostTrackerClient />);
    expect(screen.getByText(/Showing the latest 50 of 55 entries/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Remove spend entry/ })).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "Show all 55" }));
    expect(screen.getByText("Showing all 55 entries.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Remove spend entry/ })).toHaveLength(55);
  });

  it("says nothing when every entry fits", () => {
    useWorkspaceStore.setState({ tokenSpend: Array.from({ length: 50 }, (_, i) => entry(i)) });
    render(<TokenCostTrackerClient />);
    expect(screen.queryByText(/Showing the latest/)).not.toBeInTheDocument();
  });
});

describe("Token-Cost Tracker: a box that can't be right isn't saved", () => {
  /** A browser reports "5-" in a number box as "" with validity.badInput. */
  const setUnreadable = (label: string, bad: boolean) =>
    Object.defineProperty(screen.getByLabelText(label), "validity", {
      configurable: true,
      value: { badInput: bad },
    });
  const fill = () => {
    type("Feature", "Search");
    type("Model", "claude-sonnet-4-6");
    type("Input tokens", "1000");
    type("Output tokens", "500");
  };

  it.each(["Cost USD", "Input tokens"])("%s: says so and keeps the rest", (label) => {
    render(<TokenCostTrackerClient />);
    fill();
    if (label !== "Cost USD") type("Cost USD", "3");
    setUnreadable(label, true);
    logSpend();
    expect(spend()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent(`${label}: enter a number, or clear it.`);
    expect(screen.getByLabelText(label)).toHaveFocus();

    setUnreadable(label, false);
    fireEvent.input(screen.getByLabelText(label), { target: { value: "7" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    logSpend();
    expect(spend()).toHaveLength(1);
  });

  it("refuses a day in the future, a half-typed year and tokens below 0", () => {
    render(<TokenCostTrackerClient />);
    fill();
    const today = (screen.getByLabelText("Date") as HTMLInputElement).value;
    type("Date", "2999-01-01");
    logSpend();
    expect(screen.getByRole("alert")).toHaveTextContent("Spend can't be dated in the future.");
    type("Date", "0026-12-25");
    expect(screen.getByRole("alert")).toHaveTextContent("Check the year.");
    type("Date", today);
    type("Input tokens", "-5");
    type("Cost USD", "3");
    expect(screen.getByRole("alert")).toHaveTextContent("Tokens can't be negative.");
    logSpend();
    expect(spend()).toEqual([]);
  });

  it("puts the saved budget back in the box after a negative one", () => {
    render(<TokenCostTrackerClient />);
    const box = screen.getByLabelText("Monthly budget USD");
    const saved = (box as HTMLInputElement).value;
    fireEvent.change(box, { target: { value: "-5" } });
    fireEvent.blur(box);
    expect(box).toHaveValue(Number(saved));
  });
});

describe("Token-Cost Tracker: the daily budget", () => {
  it("says when it's too far above the spend to draw", () => {
    useWorkspaceStore.setState({
      tokenSpend: [{ ...entry(1), date: todayLocalISO(), costUsd: 0.5 }],
    });
    const { unmount } = render(<TokenCostTrackerClient />);
    expect(screen.getByText(/The daily budget, \$33\.33, is more than four times/)).toBeVisible();
    unmount();
    useWorkspaceStore.setState({
      tokenSpend: [{ ...entry(1), date: todayLocalISO(), costUsd: 10 }],
    });
    render(<TokenCostTrackerClient />);
    expect(screen.queryByText(/The daily budget,/)).toBeNull();
  });

  it("counts the projection's days by the calendar, also after the clocks went forward", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const tz = process.env.TZ;
    process.env.TZ = "Europe/Berlin";
    try {
      // Half past midnight on 3 April in Berlin; the clocks changed on 29 March.
      vi.setSystemTime(new Date("2026-04-02T22:30:00Z"));
      useWorkspaceStore.setState({
        tokenSpend: [
          { ...entry(1), date: "2026-03-25", costUsd: 50 },
          { ...entry(2), date: "2026-04-03", costUsd: 50 },
        ],
      });
      render(<TokenCostTrackerClient />);
      expect(screen.getByText("based on 10 days")).toBeInTheDocument();
      expect(screen.getByText("$300.00")).toBeInTheDocument();
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
      vi.useRealTimers();
    }
  });
});
