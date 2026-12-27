import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Token-Cost Tracker, the typed form and the model table: a current model is
 * costed, a month's total isn't taken for one long prompt, and a model that
 * was shut down is named instead of silently costed or called unknown.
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

const spend = () => useWorkspaceStore.getState().tokenSpend ?? [];
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const log = (model: string, date: string, input = "10000000", output = "2000000") => {
  type("Feature", "Support bot");
  type("Model", model);
  type("Date", date);
  type("Input tokens", input);
  type("Output tokens", output);
  fireEvent.click(screen.getByRole("button", { name: "Log" }));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 12));
  useWorkspaceStore.setState({ tokenSpend: [] });
  render(<TokenCostTrackerClient />);
});
afterEach(() => vi.useRealTimers());

describe("Token-Cost Tracker: prices and their date", () => {
  const banner = () => screen.queryByText(/exceeds monthly budget/);

  it("costs a month on Claude Opus 4.7 at $100, not $300, so it fits a $200 budget", () => {
    const budget = screen.getByLabelText("Monthly budget USD");
    fireEvent.change(budget, { target: { value: "200" } });
    fireEvent.blur(budget);
    type("Feature", "Support bot");
    type("Model", "claude-opus-4-7");
    type("Date", "2026-11-24"); // 29 days ago
    type("Input tokens", "10000000");
    type("Output tokens", "2000000");
    const link = screen.getByRole("link", { name: "Anthropic's price page" });
    expect(link).toHaveAttribute(
      "href",
      "https://platform.claude.com/docs/en/about-claude/pricing"
    );
    expect(link.closest("p")).toHaveTextContent(
      "Prices checked on 23 December 2026 against Anthropic's price page."
    );
    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(spend()[0].costUsd).toBe(100);
    expect(banner()).toBeNull();
  });

  it("says in the notice where the numbers come from", () => {
    expect(
      screen.getByText(
        /Token counts come from the provider, prices from our table \(checked on 23 December 2026\)\./
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/not an estimate/)).toBeNull();
  });

  it("names the AI calls that add no row", () => {
    expect(screen.getByText("Live auto-tracking is on.").closest("div")).toHaveTextContent(
      "Every finished BYOK run in a tool appends a BYOK: … row here automatically, except the AI checks on the Kudos Wall."
    );
  });

  it("says that older rows keep their price, which can hold the budget warning up", () => {
    // 30 days of Opus 4.7, logged while the table had three times its price.
    const rows = Array.from({ length: 30 }, (_, i) => ({
      id: `r${i}`,
      feature: "BYOK: Retro",
      model: "claude-opus-4-7",
      date: todayLocalISO(new Date(2026, 11, 23 - i)),
      inputTokens: 333_333,
      outputTokens: 66_667,
      costUsd: 10,
    }));
    act(() => useWorkspaceStore.setState({ tokenSpend: rows }));
    const budget = screen.getByLabelText("Monthly budget USD");
    fireEvent.change(budget, { target: { value: "200" } });
    fireEvent.blur(budget);
    expect(banner()).toHaveTextContent("Projected spend $300.00 exceeds monthly budget $200.");
    expect(screen.getByText("Live auto-tracking is on.").closest("div")).toHaveTextContent(
      "prices from our table (checked on 23 December 2026). Rows logged before that day keep the price they had then."
    );
  });

  it("asks for the cost of a model its vendor gives no price for", () => {
    log("glm-4.6", "2026-12-20");
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Zhipu's price page gives no price for glm-4.6, so type the Cost in USD."
    );
    expect(screen.queryByRole("link", { name: "Zhipu's price page" })).toBeNull();
  });

  it("costs GLM-4 Air at its published price, and takes GLM-4 Flash for free", () => {
    log("glm-4-air", "2026-12-20", "6706000", "0"); // 0.5 yuan a million, 6.706 to the dollar
    log("glm-4-flash", "2026-12-20");
    expect(spend().map((x) => x.costUsd)).toEqual([expect.closeTo(0.5, 9), 0]);
    expect(screen.queryByText(/cost unknown/i)).toBeNull();
  });

  it("lets a typed cost win, and leaves rows logged earlier alone", () => {
    const old = {
      id: "old",
      feature: "Chat",
      model: "claude-opus-4-7",
      date: "2026-12-01",
      inputTokens: 10_000_000,
      outputTokens: 2_000_000,
      costUsd: 300,
    };
    act(() => useWorkspaceStore.setState({ tokenSpend: [old] }));
    type("Cost USD", "12.5");
    log("claude-opus-4-7", "2026-12-20");
    expect(spend()).toHaveLength(2);
    expect(spend()[0]).toEqual(old);
    expect(spend()[1].costUsd).toBe(12.5);
  });
});

describe("Token-Cost Tracker: which models it can cost", () => {
  it("costs the suggested Claude model at its ordinary price, however large the total", () => {
    log("claude-haiku-5-5", "2026-12-20");
    // 10M in at $0.10 and 2M out at $0.50, not the price of a 10M-token prompt.
    expect(spend()[0].costUsd).toBeCloseTo(2, 9);
  });

  it("costs a dated snapshot as its model", () => {
    log("claude-haiku-4-5-20251001", "2026-12-20", "1000000", "1000000");
    expect(spend()[0]).toMatchObject({ model: "claude-haiku-4-5-20251001", costUsd: 6 });
  });

  it("doesn't cost a snapshot that ended before its model at the model's price", () => {
    log("gpt-4o-2024-05-13", "2026-12-20");
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "OpenAI shut gpt-4o-2024-05-13 down on 23 October 2026. The price table no longer has gpt-4o-2024-05-13, so type the Cost in USD."
    );
  });

  it("uses the price of the day the tokens were used", () => {
    // Read in January: a day that hasn't come yet is refused.
    cleanup();
    vi.setSystemTime(new Date(2027, 0, 2, 12));
    render(<TokenCostTrackerClient />);
    log("gemini-3.8-flash", "2026-12-31", "1000000", "1000000");
    log("gemini-3.8-flash", "2027-01-01", "1000000", "1000000");
    expect(spend().map((x) => x.costUsd)).toEqual([4.5, 9]);
  });

  it("says a model was shut down instead of costing it", () => {
    log("gpt-5-mini", "2026-12-20");
    expect(spend()).toHaveLength(0);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "OpenAI shut gpt-5-mini down on 11 December 2026. The price table no longer has gpt-5-mini, so type the Cost in USD."
    );
    type("Cost USD", "0.45");
    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(spend()[0]).toMatchObject({ model: "gpt-5-mini", costUsd: 0.45 });
  });

  it("costs a passed-on model as the one that answers, from the day it does", () => {
    log("gemini-2.5-flash", "2026-12-01", "1000000", "1000000");
    expect(spend()[0].costUsd).toBeCloseTo(2.8, 9);
    log("gemini-2.5-flash", "2026-11-30", "1000000", "1000000");
    expect(spend()).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The price table no longer has gemini-2.5-flash"
    );
  });
});
