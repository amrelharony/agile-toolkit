import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TEST_PYRAMID_ID } from "@/lib/quality/pyramid";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TestPyramid } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Audit V3 T067: Save counts with 0, 0 and 0 stamped "Last saved" and
 * logged the save, but the page went on saying "Not counted yet. Enter the
 * number of tests…" under it, with no Clear. Zero counts read as "not
 * counted" only on the old page's blur-written document, which has no
 * saved day; a saved count of zero tests now shows the dashboard.
 */

type Csv = { headers: string[]; rows: (string | number)[][] };
const exported = vi.hoisted(() => ({ last: null as null | { csvData?: Csv } }));
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData?: Csv }) => {
    exported.last = p;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/test-pyramid/charts", () => ({ ShapeOverTimeChart: () => null }));

import { TestPyramidClient } from "@/app/(tools)/test-pyramid/test-pyramid-client";

const TODAY = todayLocalISO();
const doc = () =>
  (useWorkspaceStore.getState().testPyramids ?? []).find((d) => d.id === TEST_PYRAMID_ID) ?? null;
const seed = (d: TestPyramid | null) => useWorkspaceStore.setState({ testPyramids: d ? [d] : [] });
const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <TestPyramidClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

beforeEach(() => {
  exported.last = null;
  seed(null);
});

describe("Test Pyramid: a saved count of zero tests (T067)", () => {
  it("shows the dashboard, not 'Not counted yet', beside Last saved", async () => {
    renderPage();
    for (const label of [/^Unit tests/, /^Integration tests/, /^End-to-end tests/]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "0" } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Save counts" }));
    await waitFor(() => expect(doc()?.updatedOn).toBe(TODAY));
    expect(screen.getByText(/^Last saved /)).toBeInTheDocument();
    expect(screen.queryByText(/Not counted yet\. Enter/)).toBeNull();
    expect(screen.getByText("Total tests")).toBeInTheDocument();
    expect(screen.getByText("No tests counted yet.")).toBeInTheDocument();
  });

  it("keeps the empty state for the old page's zeros, which were never saved", () => {
    seed({ id: TEST_PYRAMID_ID, unit: 0, integration: 0, e2e: 0 });
    renderPage();
    expect(screen.getByText(/Not counted yet\. Enter/)).toBeInTheDocument();
  });
});
