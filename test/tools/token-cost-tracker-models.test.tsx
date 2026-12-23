import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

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

describe("Token-Cost Tracker: which models it can cost", () => {
  it("costs the suggested Claude model at its ordinary price, however large the total", () => {
    log("claude-haiku-5-5", "2026-12-20");
    // 10M in at $0.10 and 2M out at $0.50, not the price of a 10M-token prompt.
    expect(spend()[0].costUsd).toBeCloseTo(2, 9);
  });

  it("uses the price of the day the tokens were used", () => {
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
