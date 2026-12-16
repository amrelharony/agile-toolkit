import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { NextStepPage } from "@/components/tool-frame/next-step-page";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { STORY_MAP_ID, type Sprint, type StoryMap } from "@/lib/stores/workspace-types";

/**
 * Release Planner's one "Next step" (J02, T013). The page's own rule
 * (release-planner/next-step) reads the scope source, the velocities typed
 * or sampled and the target date; the workspace's rule under the page
 * reads only the backlog and the closed sprints. Both used to show: two
 * "Close sprints" cards with no history, and after four typed velocities
 * the card under the page still said the forecast "needs at least 4; it
 * has 0". The page now hands its step to the card under it, which shows
 * that step or none.
 *
 * The wrapper is reduced to the page and the real card, given the props
 * the page passed, as in production.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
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
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

import { ReleasePlannerClient } from "@/app/(tools)/release-planner/release-planner-client";
import { EMPTY_CONFIG, useReleasePlannerStore } from "@/app/(tools)/release-planner/store";

/** A slice of 8 points in 2 cards, so the scope is set and only the velocities vary. */
const MAP: StoryMap = {
  id: STORY_MAP_ID,
  steps: [{ id: "st", name: "Checkout" }],
  slices: [
    {
      id: "rel-a",
      name: "Release A",
      cards: {
        st: [
          { id: "a1", title: "Pay", description: "", color: "#00f0ff", estimate: "3" },
          { id: "a2", title: "Receipt", description: "", color: "#00f0ff", estimate: "5" },
        ],
      },
    },
  ],
};

const completed = (n: number): Sprint => ({
  id: `s${n}`,
  name: `Sprint ${n}`,
  startDate: `2026-0${n}-01`,
  endDate: `2026-0${n}-14`,
  pointsPlanned: 4,
  pointsCompleted: 4,
  status: "completed",
});

/** Every "Next step" card on the page, by its step's label. */
const cards = () =>
  Array.from(document.querySelectorAll('[data-chrome="next-step"]')).map(
    (c) => c.querySelector("h2")?.textContent
  );
const verdict = () => screen.getByTestId("release-verdict").textContent;

beforeEach(() => {
  window.localStorage.clear();
  useReleasePlannerStore.setState({ config: EMPTY_CONFIG });
  useWorkspaceStore.setState({ sprints: [], stories: [], storyMaps: [MAP], ceremonyCadences: [] });
  window.history.replaceState(null, "", "/release-planner?slice=rel-a");
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("Release Planner's next step", () => {
  it("asks once for closed sprints when the forecast samples them and there are none", async () => {
    render(<ReleasePlannerClient />);
    await screen.findByText(/in 2 cards\.$/);
    expect(cards()).toEqual(["Close sprints with their points"]);
    expect(screen.getByText(/needs at least 4; it has 0\.$/)).toBeInTheDocument();
  });

  it("asks for nothing once four velocities are typed, after a reload too, and asks again on the way back", async () => {
    useReleasePlannerStore.setState({
      config: { ...EMPTY_CONFIG, velocitySource: "manual", velocityInput: "4,4,4,4" },
    });
    const first = render(<ReleasePlannerClient />);
    await screen.findByText(/in 2 cards\.$/);
    expect(verdict()).toMatch(/\(2 sprints\)/);
    expect(cards()).toEqual([]);

    // A reload reads the saved choice again.
    first.unmount();
    render(<ReleasePlannerClient />);
    await screen.findByText(/in 2 cards\.$/);
    expect(cards()).toEqual([]);

    fireEvent.click(screen.getByRole("radio", { name: "From completed sprints" }));
    expect(cards()).toEqual(["Close sprints with their points"]);
  });

  it("never asks for history the forecast already has", async () => {
    useWorkspaceStore.setState({ sprints: [1, 2, 3, 4].map(completed) });
    render(<ReleasePlannerClient />);
    await screen.findByText(/in 2 cards\.$/);
    expect(cards()).toEqual([]);
  });

  it("asks to size the backlog only when the backlog is the scope", async () => {
    window.history.replaceState(null, "", "/release-planner");
    useWorkspaceStore.setState({
      sprints: [1, 2, 3, 4].map(completed),
      stories: [
        { id: "a", title: "a", status: "backlog", points: 5 },
        { id: "b", title: "b", status: "backlog" },
      ],
    });
    render(<ReleasePlannerClient />);
    expect(screen.getByRole("radio", { name: "Backlog" })).toHaveAttribute("aria-checked", "true");
    expect(cards()).toEqual(["Estimate the unsized stories"]);

    // A slice or a typed number is the scope: the unsized backlog story isn't in it.
    fireEvent.click(screen.getByRole("radio", { name: "Story-map slice" }));
    fireEvent.change(screen.getByLabelText("Story-map slice"), { target: { value: "rel-a" } });
    expect(screen.getByText(/in 2 cards\.$/)).toBeInTheDocument();
    expect(cards()).toEqual([]);
    fireEvent.click(screen.getByRole("radio", { name: "Type it" }));
    expect(cards()).toEqual([]);
  });

  it("asks for nothing in the item count mode, whose forecast says what it needs", async () => {
    render(<ReleasePlannerClient />);
    await screen.findByText(/in 2 cards\.$/);
    expect(cards()).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: "Item count" }));
    expect(cards()).toEqual([]);
  });
});
