import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 T010: Decide order's Agreement column says "Agree" or "Methods
 * disagree" from a cutoff the page never explained. The step's note now
 * says what Agreement measures, where the cutoff is (over 50% of the list
 * apart, DISAGREE_SPREAD) and what "One method" means.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { PrioritizerClient } from "@/app/(tools)/prioritizer/prioritizer-client";
import { buildExample } from "@/app/(tools)/prioritizer/example";
import { DISAGREE_SPREAD } from "@/app/(tools)/prioritizer/verdict";

beforeEach(() => {
  useWorkspaceStore.setState({
    backlogItems: buildExample("2026-10-26T09:00:00.000Z"),
    prioritizations: [],
    stories: [],
  });
});

describe("Decide order explains Agreement (T010)", () => {
  it("names the cutoff and what One method means", () => {
    render(
      <TooltipProvider>
        <PrioritizerClient />
      </TooltipProvider>
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Decide order" }), { button: 0 });
    expect(DISAGREE_SPREAD).toBe(0.5);
    const note = screen.getByText(/^Each method's place for the items it scored/);
    expect(note.textContent).toContain(
      "Agreement is how far apart its best and worst places are, as a share of the list: over 50% apart, the methods disagree."
    );
    expect(note.textContent).toContain(
      "One method means only one scored it, so there is nothing to compare yet."
    );
  });
});
