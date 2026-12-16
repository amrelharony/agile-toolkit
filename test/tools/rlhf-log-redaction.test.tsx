import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * RLHF Log: the page's PII warning looked at the prompt and responses only,
 * and Log pair left the reviewer unredacted (audit E03 / T097). Both now
 * cover the reviewer and reason too, by the rule the agent's
 * record_comparison uses (lib/rlhf/redact).
 */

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
    fireEvent.click(screen.getByRole("button", { name: /Log pair/ }));
    expect(useWorkspaceStore.getState().rlhfPairs).toMatchObject([
      {
        prompt: "Summarise the ticket",
        reviewer: "[redacted:email]",
        reason: "Ask [redacted:email]",
      },
    ]);
  });
});
