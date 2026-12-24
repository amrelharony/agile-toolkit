import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/** RLHF Feedback Log: the pair picker shows the saved model even when the price table no longer lists it. */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { useLlmStore } from "@/lib/stores/llm-store";

const side = (s: "A" | "B") =>
  screen.getByRole("combobox", { name: `Side ${s} provider and model` });

afterEach(() => {
  cleanup();
  useLlmStore.setState(useLlmStore.getInitialState(), true);
});

describe("RLHF pair picker", () => {
  it("shows a saved model that was shut down, and a current one beside it", () => {
    useLlmStore.setState({
      activeProvider: "openai",
      providers: { openai: { apiKey: "not-a-key", model: "gpt-5-mini" } },
    });
    render(<RlhfLogClient />);
    expect(side("A")).toHaveTextContent("gpt-5-mini");
    expect(side("B")).toHaveTextContent("GPT-6 Luna");
  });

  it("pairs the suggested model with the next one up, not the dearest", () => {
    useLlmStore.setState({
      activeProvider: "anthropic",
      providers: { anthropic: { apiKey: "not-a-key", model: "claude-haiku-5-5" } },
    });
    render(<RlhfLogClient />);
    expect(side("A")).toHaveTextContent("Claude Haiku 5.5");
    expect(side("B")).toHaveTextContent("Claude Sonnet 5.6");
  });
});
