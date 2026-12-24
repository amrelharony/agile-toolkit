import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { TokenSpend } from "@/lib/stores/workspace-types";

/**
 * Token-Cost Tracker: the projection of a log typed once a month isn't ten
 * times too high, and a jump in spend is stated beside it.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";

const TODAY = "2026-12-23";
let n = 0;
const row = (daysAgo: number, costUsd: number): TokenSpend => ({
  id: `r${n++}`,
  feature: "Chat",
  model: "custom",
  date: isoFromDayNumber(isoDayNumber(TODAY)! - daysAgo),
  inputTokens: 1,
  outputTokens: 1,
  costUsd,
});
const days = (from: number, to: number, cost: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => row(from + i, cost));

const show = (rows: TokenSpend[], budget: string) => {
  useWorkspaceStore.setState({ tokenSpend: rows });
  render(<TokenCostTrackerClient />);
  const field = screen.getByLabelText("Monthly budget USD");
  fireEvent.change(field, { target: { value: budget } });
  act(() => fireEvent.blur(field));
};
const projected = () => screen.getByText("Projected next 30d").nextElementSibling?.textContent;
const basis = () => screen.getByText(/^based on/).textContent;
const warning = () => screen.queryByText(/exceeds monthly budget/);
const lastWeek = () => screen.queryByText(/^Last 7 days/)?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 15));
});
afterEach(() => vi.useRealTimers());

describe("Token-Cost Tracker: the projection", () => {
  it("is $600 for one $600 invoice a month, with no alarm on a $700 budget", () => {
    show([row(2, 600), row(32, 600), row(63, 600)], "700");
    expect(projected()).toBe("$600.00");
    expect(warning()).toBeNull();
    expect(lastWeek()).toBeNull();
  });

  it("still scales the first days of a new log to a month", () => {
    show(days(0, 4, 50), "1000");
    expect(projected()).toBe("$1500.00");
    expect(warning()).toHaveTextContent(/Projected spend \$1500\.00 exceeds monthly budget \$1000/);
    expect(lastWeek()).toBeNull();
  });

  it("doesn't call a first invoice an overrun, and says what the month costs either way", () => {
    show([row(3, 600)], "1000");
    expect(projected()).toBe("$4500.00");
    expect(warning()).toBeNull();
    expect(screen.getByText(/^If the next 30 days go like the last 4/)).toHaveTextContent(
      "That pace comes mostly from 1 day, though: if that was a monthly bill, the month has cost $600.00 so far."
    );
    expect(screen.getByText("Projected next 30d").nextElementSibling).not.toHaveClass(
      "text-danger"
    );
  });

  it("does warn when the first invoice alone is over the budget", () => {
    show([row(3, 600)], "500");
    expect(screen.getByText(/over the \$500\.00 monthly budget/)).toHaveTextContent(
      "The last 30 days cost $600.00, over the $500.00 monthly budget."
    );
    expect(screen.getByText("Projected next 30d").nextElementSibling).toHaveClass("text-danger");
  });

  it("says nothing about a first small entry that fits the budget at any pace", () => {
    show([row(0, 5)], "1000");
    expect(projected()).toBe("$150.00");
    expect(screen.queryByText(/^If the next 30 days/)).toBeNull();
    expect(warning()).toBeNull();
  });

  it("doesn't spread a new log over a month because of one $0.002 run in November", () => {
    show([...days(0, 2, 50), row(45, 0.002)], "1000");
    expect(projected()).toBe("$1500.00");
    expect(warning()).toHaveTextContent(/Projected spend \$1500\.00 exceeds monthly budget \$1000/);
    expect(lastWeek()).toBeNull();
  });

  it.each<[string, TokenSpend[], string]>([
    ["a $15 pilot six weeks ago", [...days(0, 2, 50), row(45, 15)], "3 days"],
    ["a pilot and five weeks of nothing", [...days(0, 3, 50), ...days(39, 43, 5)], "4 days"],
    ["a month of nothing", [...days(0, 9, 50), ...days(40, 69, 50)], "10 days"],
    // The pilot is among the last 30 days, and isn't in the average.
    ["a pilot three weeks ago", [...days(0, 2, 50), ...days(21, 25, 5)], "3 days"],
    ["a pilot and a week of nothing", [...days(0, 2, 50), ...days(10, 14, 5)], "3 days"],
    ["a $0.002 run three weeks ago", [...days(0, 2, 50), row(20, 0.002)], "3 days"],
  ])("warns of the overrun when daily use starts after %s", (_name, rows, counted) => {
    show(rows, "1000");
    expect(projected()).toBe("$1500.00");
    expect(basis()).toBe(`based on ${counted}`);
    expect(warning()).toHaveTextContent(/Projected spend \$1500\.00 exceeds monthly budget \$1000/);
  });

  it("counts all 30 days until 3 of them have spend again", () => {
    show([...days(0, 1, 50), ...days(32, 61, 50)], "1000");
    expect(projected()).toBe("$100.00");
    expect(basis()).toBe("based on 30 days");
    expect(warning()).toBeNull();
  });

  it("raises no alarm when daily runs start after a monthly invoice", () => {
    show([row(5, 600), row(35, 600), ...days(0, 2, 20)], "1000");
    expect(projected()).toBe("$660.00");
    expect(basis()).toBe("based on 30 days");
    expect(warning()).toBeNull();
  });

  it("raises no alarm when three $200 invoices come on three days in a row each month", () => {
    show(
      [0, 30, 60].flatMap((month) => days(month, month + 2, 200)),
      "700"
    );
    expect(projected()).toBe("$600.00");
    expect(basis()).toBe("based on 30 days");
    expect(warning()).toBeNull();
  });

  it("gives no warning when the month comes to the budget to the cent", () => {
    show([row(2, 500), row(32, 500)], "500");
    expect(projected()).toBe("$500.00");
    expect(warning()).toBeNull();
  });

  it("doesn't call an invoice a daily rate because of a few cents of runs", () => {
    show([row(2, 600), row(32, 600), ...[0, 1, 3, 4].map((d) => row(d, 0.003))], "700");
    expect(projected()).toBe("$600.01");
    expect(warning()).toBeNull();
    expect(lastWeek()).toBeNull();
  });

  it("states a jump beside it: $10 a day, then $50 a day for ten days", () => {
    show([...days(0, 9, 50), ...days(10, 29, 10)], "1000");
    expect(projected()).toBe("$700.00");
    expect(lastWeek()).toBe(
      "Last 7 days: $50.00 a day, more than the $33.33 a day your budget allows."
    );
  });

  it("says when last week was within the budget", () => {
    show(days(0, 60, 20), "1000");
    expect(projected()).toBe("$600.00");
    expect(lastWeek()).toBe("Last 7 days: $20.00 a day. Your budget allows $33.33 a day.");
  });

  it("is $0 with nothing logged", () => {
    show([], "1000");
    expect(projected()).toMatch(/^\$0(\.00)?$/);
    expect(lastWeek()).toBeNull();
  });
});
