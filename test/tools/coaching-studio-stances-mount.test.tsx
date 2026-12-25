import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Coaching Studio keeps the Stances tab, and the team round in it, mounted
 * once it has been shown, so switching to another tab never ends an open
 * room, nor loses the points and the slips counted so far when there is
 * none. The team round itself is a stand-in here (its room is tested
 * in coaching-studio-stances.test.tsx): it keeps a count, which a remount
 * would lose, and reports the room opening and closing as the vote kit
 * does.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), error: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined, toolRunId: "t" }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/coaching-studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/hooks/use-client-today", () => ({ useClientToday: () => "2026-12-01" }));
vi.mock("@/app/(tools)/coaching-studio/team-round", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  type Room = { minN: number; unsaved: boolean } | null;
  function TeamRound({ onLiveChange }: { onLiveChange: (room: Room) => void }) {
    const [n, setN] = React.useState(0);
    return (
      <div data-testid="team-round">
        <p>Counted {n}</p>
        <button type="button" onClick={() => setN((x) => x + 1)}>
          Count one
        </button>
        <button type="button" onClick={() => onLiveChange({ minN: 5, unsaved: false })}>
          Open the room
        </button>
        <button type="button" onClick={() => onLiveChange({ minN: 5, unsaved: true })}>
          Show results
        </button>
        <button type="button" onClick={() => onLiveChange(null)}>
          Close the room
        </button>
      </div>
    );
  }
  return { TeamRound };
});

import { CoachingStudioClient } from "@/app/(tools)/coaching-studio/coaching-studio-client";

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <CoachingStudioClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );
const openTab = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

beforeEach(() => {
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    coachingSessions: [],
    coachingAgreements: [],
    stanceReadings: [],
    practicePlans: [],
    teamMembers: [],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function askTheTeam() {
  openTab("Stances");
  fireEvent.click(await screen.findByRole("button", { name: "Ask the team" }));
  await screen.findByTestId("team-round");
  fireEvent.click(screen.getByRole("button", { name: "Count one" }));
  expect(screen.getByText("Counted 1")).toBeInTheDocument();
}

describe("the Stances tab while another shows", () => {
  it("stays mounted, hidden, with its live round, which it can't hide", async () => {
    renderPage();
    await askTheTeam();
    fireEvent.click(screen.getByRole("button", { name: "Open the room" }));
    expect(screen.getByRole("button", { name: "Hide the team round" })).toBeDisabled();

    for (const other of ["Sessions", "Practise", "Agreements"]) {
      openTab(other);
      await waitFor(() =>
        expect(screen.getByRole("tab", { name: other })).toHaveAttribute("data-state", "active")
      );
      // Still there, with its count, just not shown.
      expect(screen.getByTestId("team-round")).not.toBeVisible();
      expect(screen.getByText("Counted 1")).toBeInTheDocument();
    }
    // Results not saved yet: still live.
    fireEvent.click(screen.getByRole("button", { name: "Show results", hidden: true }));
    openTab("Stances");
    expect(screen.getByTestId("team-round")).toBeVisible();
    expect(screen.getByText("Counted 1")).toBeInTheDocument();
  });

  it("keeps what was counted once the room has closed", async () => {
    renderPage();
    await askTheTeam();
    fireEvent.click(screen.getByRole("button", { name: "Open the room" }));
    fireEvent.click(screen.getByRole("button", { name: "Close the room" }));
    expect(screen.getByRole("button", { name: "Hide the team round" })).toBeEnabled();
    openTab("Sessions");
    expect(screen.getByTestId("team-round")).not.toBeVisible();
    openTab("Stances");
    expect(screen.getByTestId("team-round")).toBeVisible();
    expect(screen.getByText("Counted 1")).toBeInTheDocument();
  });

  it("keeps what was counted, and the points spread, when no room was opened", async () => {
    renderPage();
    await askTheTeam();
    fireEvent.click(screen.getByRole("button", { name: "Add a point to Coach" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a point to Coach" }));
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "A quiet week" },
    });
    expect(screen.getByText("18 points left to spread.")).toBeInTheDocument();
    openTab("Agreements");
    expect(screen.getByTestId("team-round")).not.toBeVisible();
    openTab("Stances");
    expect(screen.getByText("Counted 1")).toBeVisible();
    expect(screen.getByText("18 points left to spread.")).toBeVisible();
    expect(screen.getByLabelText("Note (optional)")).toHaveValue("A quiet week");
  });
});
