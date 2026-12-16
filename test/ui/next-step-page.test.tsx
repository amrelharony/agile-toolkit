import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * A tool's "Next step" card fed what its page shows: the page hands
 * `<ToolPageWrapper nextStep>` what its rule can't read from the
 * workspace, and the card under the page uses it. Here the wrapper is
 * reduced to the page and the real card, given the props the page passed.
 */

vi.mock("@/components/layout/tool-page-wrapper", async () => {
  const { NextStepCard } = await import("@/components/tool-frame/next-step");
  return {
    ToolPageWrapper: ({
      toolId,
      nextStep,
      children,
    }: {
      toolId?: string;
      nextStep?: NextStepPage;
      children: ReactNode;
    }) => (
      <div>
        {children}
        {toolId && <NextStepCard toolId={toolId} page={nextStep} />}
      </div>
    ),
  };
});
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
// The insights band has its own tests; it reads every tool.
vi.mock("@/app/(tools)/health-dashboard/components/full-insights-panel", () => ({
  FullInsightsPanel: () => null,
}));

import { HealthDashboardClient } from "@/app/(tools)/health-dashboard/health-dashboard-client";

const renderPage = (page: ReactNode) =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>{page}</TooltipProvider>
    </LiveAnnouncerProvider>
  );

/** The card under the page, by its step's label. */
const card = (label: string) => screen.getByRole("complementary", { name: label });

beforeEach(() => {
  window.localStorage.clear();
  useWorkspaceStore.setState({
    sprints: [],
    stories: [],
    kanbanBoards: [],
    healthChecks: [],
    impediments: [],
    standupEntries: [],
    asyncUpdates: [],
    healthDashboards: [],
  });
});

describe("Team Dashboard's next step beside its example (T020)", () => {
  it("says it is for your own data while the example shows its saved health check", () => {
    renderPage(<HealthDashboardClient />);
    // Nobody's health check is saved: the step says so, plainly.
    expect(card("Run a squad health check")).toHaveTextContent(/^Next stepRun a squad/);

    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // The example reads a saved check; the step is about the empty workspace, and says so.
    const step = card("Run a squad health check");
    expect(step).toHaveTextContent(/^Next step for your own data/);
    expect(step).toHaveTextContent("This step reads what you've saved, not the example.");

    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(card("Run a squad health check")).not.toHaveTextContent(/not the example/);
  });
});
