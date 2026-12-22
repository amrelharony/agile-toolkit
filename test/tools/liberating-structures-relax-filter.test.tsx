import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useDockTimer } from "@/lib/timer/dock-timer";

/**
 * Audit V3 T072: with nothing matching, the hint to remove one filter is said
 * once, and a button removes only that filter (the others stay set).
 */

vi.mock("@/lib/utils/toast", () => ({ toast: Object.assign(vi.fn(), { dismiss: vi.fn() }) }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: vi.fn() }) }));

import { LiberatingStructuresClient } from "@/app/(tools)/liberating-structures/liberating-structures-client";
import { useLsSession } from "@/app/(tools)/liberating-structures/session";

const HINT = "No structure fits 2 people in under 15 minutes. Remove the Timing filter to see 4.";
const shownNames = () =>
  screen.queryAllByRole("button", { expanded: false }).map((b) => b.textContent ?? "");

beforeEach(() => {
  sessionStorage.clear();
  useDockTimer.setState({ timer: null });
  useLsSession.setState({ structureId: null, run: null });
  useWorkspaceStore.setState({ liberatingStructures: [], teamMembers: [] });
});

describe("Liberating Structures: nothing matches", () => {
  it("says the hint once and removes only the filter it names", async () => {
    render(
      <TooltipProvider>
        <LiberatingStructuresClient />
      </TooltipProvider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.change(screen.getByLabelText(/People/), { target: { value: "2" } });
    fireEvent.click(
      within(screen.getByRole("group", { name: "Timing" })).getByRole("button", {
        name: "Under 15 min",
      })
    );
    expect(shownNames()).toEqual([]);
    expect(screen.getAllByText(HINT)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Remove the Timing filter" }));
    expect(shownNames()).toHaveLength(4);
    // The button is gone with the empty state: focus goes to the first card, not the page.
    expect(document.activeElement).toBe(
      screen
        .getAllByRole("button", { expanded: false })
        .find((b) => b.textContent === shownNames()[0])
    );
    // The headcount stays: only Timing went.
    expect(screen.getByLabelText(/People/)).toHaveValue("2");
    expect(
      within(screen.getByRole("group", { name: "Timing" })).getByRole("button", { name: "All" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /^Remove the .* filter$/ })).toBeNull();
  });
});
