import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * Audit V3 R05: the line under a WSJF picker shows the ranking's extra
 * places (standing), but the announcement after a pick in Score by column
 * used WSJF's own 2, so a new 1.1538… was announced "WSJF 1.15" beside a
 * 1.15 already in the list. Both now read the places the list reads.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn() }),
}));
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

import { WsjfClient } from "@/app/(tools)/wsjf/wsjf-client";

const row = (id: string, title: string, fields: Record<string, number>): PrioritizationItem => ({
  id,
  framework: "wsjf",
  title,
  fields,
  status: "open",
  updatedAt: "2026-12-01T09:00:00.000Z",
});

beforeEach(() => {
  useWorkspaceStore.setState({
    backlogItems: [],
    prioritizations: [
      // 23 ÷ 20 = 1.15
      {
        ...row("a", "Alpha", { businessValue: 1, timeCriticality: 2, rrOe: 20, jobSize: 20 }),
        status: "scored",
        score: 1.15,
      },
      // Job size 13 makes 15 ÷ 13 = 1.1538…, also "1.15" at 2 places.
      row("b", "Bravo", { businessValue: 1, timeCriticality: 1, rrOe: 13 }),
    ],
  });
});

describe("R05: a pick in Score by column announces the places the list reads", () => {
  it("says WSJF 1.154 beside a 1.15, as the line under the picker does", async () => {
    render(
      <LiveAnnouncerProvider>
        <WsjfClient />
      </LiveAnnouncerProvider>
    );
    expect(screen.getByRole("heading", { name: "Column 4 of 4: Job size" })).toBeVisible();
    const group = screen.getByRole("radiogroup", { name: "Bravo" });
    fireEvent.click(within(group).getByRole("radio", { name: "13" }));

    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Bravo: Job size 13. WSJF 1.154.")
    );
    expect(screen.getAllByText(/WSJF 1\.154/).length).toBeGreaterThan(1);
  });
});
