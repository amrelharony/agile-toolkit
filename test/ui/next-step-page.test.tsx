import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { addDays } from "@/lib/flow";
import { todayIso } from "@/lib/sprints/series";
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
// Recharts has nothing to measure in jsdom.
vi.mock("@/app/(tools)/cycle-time/charts", () => ({
  CycleTimeHistogramChart: () => null,
  CycleTimeScatterChart: () => null,
}));

import { HealthDashboardClient } from "@/app/(tools)/health-dashboard/health-dashboard-client";
import { CycleTimeClient } from "@/app/(tools)/cycle-time/cycle-time-client";
import { useCycleTimeStore } from "@/app/(tools)/cycle-time/use-cycle-time-store";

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
  useCycleTimeStore.setState({ items: [] });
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

describe("Cycle Time's next step with items typed by hand (T018, S10)", () => {
  /**
   * Items typed on the page, started three weeks ago and taking `days` days
   * (counted inclusively): all finished in the days Cycle Time opens on,
   * whatever today is.
   */
  const started = addDays(todayIso(), -21) as string;
  const typeItems = (days: number[]) =>
    useCycleTimeStore.setState({
      items: days.map((d, i) => ({
        id: `t${i}`,
        name: `Item ${i + 1}`,
        startDate: started,
        endDate: addDays(started, d - 1) as string,
      })),
    });
  const MOVE_WORK = "Move work to Done on the board to see cycle times";

  it("five typed items show a spread, so the card never asks for board work to see one", () => {
    typeItems([1, 2, 3, 4, 5]);
    renderPage(<CycleTimeClient />);
    expect(screen.queryByText(MOVE_WORK)).not.toBeInTheDocument();
    // Nothing is ageing (no board work at all), so no step applies.
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("fewer than five: the card counts the typed ones toward the spread", () => {
    typeItems([1, 2, 3]);
    renderPage(<CycleTimeClient />);
    expect(card("Finish 2 more items to see the spread")).toHaveTextContent(
      "3 of the items you typed and 0 on your boards finished in the last 90 days; a spread needs 5."
    );
  });

  it("reads the period picked on the page, so it never asks for a spread already on screen", () => {
    const old = addDays(todayIso(), -200) as string;
    useCycleTimeStore.setState({
      items: [1, 2, 3, 4, 5].map((d) => ({
        id: `t${d}`,
        name: `Item ${d}`,
        startDate: old,
        endDate: addDays(old, d - 1) as string,
      })),
    });
    renderPage(<CycleTimeClient />);
    expect(card("Finish 5 more items to see the spread")).toHaveTextContent(
      "0 of the items you typed and 0 on your boards finished in the last 90 days"
    );
    fireEvent.change(screen.getByLabelText("Finished in"), { target: { value: "all" } });
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  const FINISH_MORE = "Finish 2 more items to see the spread";
  const go = () => within(card(FINISH_MORE)).getByRole("link", { name: /^Go/ });

  it("fewer than five: Go goes to the page's Type an item form", () => {
    typeItems([1, 2, 3]);
    renderPage(<CycleTimeClient />);
    expect(go()).toHaveAttribute("href", "/cycle-time#type-an-item");
    // The link's target holds the form, and the router can focus it after the
    // scroll, so Tab goes on into the card's controls and the form.
    const target = document.getElementById("type-an-item")!;
    expect(within(target).getByRole("textbox", { name: /^Item/ })).toBeInTheDocument();
    expect(within(target).getByRole("button", { name: "Add item" })).toBeInTheDocument();
    expect(target).toHaveAttribute("tabindex", "-1");
  });

  it("Go's target is the whole card, clear of the sticky header, and named by its title", () => {
    typeItems([1, 2, 3]);
    renderPage(<CycleTimeClient />);
    const target = document.getElementById("type-an-item")!;
    // The scroll lands on the card, so its title and what it's for show first,
    // not under the header.
    expect(within(target).getByRole("heading", { name: "Type an item" })).toBeInTheDocument();
    expect(within(target).getByText(/^For work tracked somewhere/)).toBeInTheDocument();
    // Its scroll margin is the header's height (notch included) and a gap,
    // not a fixed 96 px.
    expect(target.className).toContain("scroll-mt-[calc(var(--header-h,56px)+1rem)]");
    // Focused by the router, it says what it is.
    act(() => target.focus());
    expect(target).toHaveFocus();
    expect(screen.getByRole("group", { name: "Type an item" })).toBe(target);
  });

  it("beside the example, which hides the form, Go keeps to the board", () => {
    renderPage(<CycleTimeClient />);
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    // Items typed elsewhere (another tab) while the example shows.
    act(() => typeItems([1, 2, 3]));
    expect(card(FINISH_MORE)).toHaveTextContent(/^Next step for your own data/);
    expect(document.getElementById("type-an-item")).toBeNull();
    expect(go()).toHaveAttribute("href", "/kanban");
  });

  it("nothing typed: the board step as before, said to be for your own data beside the example", () => {
    renderPage(<CycleTimeClient />);
    expect(card(MOVE_WORK)).toHaveTextContent(/^Next stepMove work/);
    fireEvent.click(screen.getByRole("button", { name: /Load an example/ }));
    expect(card(MOVE_WORK)).toHaveTextContent(/^Next step for your own data/);
  });
});
