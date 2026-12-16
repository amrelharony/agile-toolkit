import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * RLHF Log: the page's PII warning looked at the prompt and responses only,
 * and Log pair left the reviewer unredacted (audit E03 / T097). Both now
 * cover the reviewer and reason too, by the rule the agent's
 * record_comparison uses (lib/rlhf/redact).
 *
 * The test picks the winner itself before Log pair, so it doesn't lean on
 * whatever the winner starts at (claude/p2-untouched-defaults makes it start
 * unchosen and Log pair ask for it).
 */

beforeAll(() => {
  // Radix Select calls these; jsdom doesn't implement them.
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
});

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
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

import { RlhfLogClient } from "@/app/(tools)/rlhf-log/rlhf-log-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function chooseWinner(name: string) {
  const trigger = screen.getByRole("combobox", { name: "Winner" });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name }));
}

beforeEach(() => useWorkspaceStore.setState({ rlhfPairs: [] }));

describe("RLHF Log: redaction covers the reviewer and reason", () => {
  it("warns about PII in the reviewer or reason alone, and redacts both on save", () => {
    render(<RlhfLogClient />);
    type("Prompt", "Summarise the ticket");
    type("Response A", "Short summary");
    type("Response B", "Long summary");
    expect(screen.queryByText(/PII detected/)).not.toBeInTheDocument();

    type("Reviewer (optional)", "sam@example.com");
    expect(screen.getByText("PII detected — will be redacted on save.")).toBeInTheDocument();
    type("Reviewer (optional)", "Sam");
    expect(screen.queryByText(/PII detected/)).not.toBeInTheDocument();
    type("Reason (optional)", "Ask ana@example.com");
    expect(screen.getByText("PII detected — will be redacted on save.")).toBeInTheDocument();

    type("Reviewer (optional)", "sam@example.com");
    chooseWinner("B wins");
    fireEvent.click(screen.getByRole("button", { name: /Log pair/ }));
    expect(useWorkspaceStore.getState().rlhfPairs).toMatchObject([
      {
        prompt: "Summarise the ticket",
        winner: "B",
        reviewer: "[redacted:email]",
        reason: "Ask [redacted:email]",
      },
    ]);
  });
});
