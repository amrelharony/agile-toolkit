import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TestSession } from "@/lib/stores/workspace-types";
import { countdown, useDockTimer } from "@/lib/timer/dock-timer";

/**
 * Test Sessions (audit V3 T137): another page's docked timer that has run
 * out is not called running, and the session's card offers to close it and
 * start, in one click. A timer still running is left alone, as before.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/test-sessions",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: () => {} }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { TestSessionsClient } from "@/app/(tools)/test-sessions/test-sessions-client";
import { dockBusyText } from "@/app/(tools)/test-sessions/timer";

const AT = new Date(Date.now() - 30 * 60_000).toISOString();
const session = (over: Partial<TestSession> = {}): TestSession => ({
  id: "tsess_a",
  charter: { target: "Saved addresses", using: "a slow network", toLearn: "what fails" },
  minutes: 60,
  status: "planned",
  notes: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const dock = () => useDockTimer.getState().timer;
/** Six Hats' timer, published two minutes ago for one, and run out. */
function runOutSixHats() {
  const start = Date.now() - 120_000;
  useDockTimer
    .getState()
    .publish({ ...countdown("Six Hats", "/six-hats", 60), endsAt: start + 60_000 });
  useDockTimer.getState().expire(Date.now());
}
const card = () => document.querySelector('[data-session="tsess_a"]') as HTMLElement;

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <TestSessionsClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

beforeEach(() => {
  localStorage.clear();
  useDockTimer.setState({ timer: null });
  window.history.replaceState(null, "", "/test-sessions");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    testSessions: [session()],
    bugReports: [],
    stories: [],
    sprints: [],
  });
});

describe("Test Sessions: another page's timer that has run out", () => {
  it("says it has run out, or is paused, and running only while it runs", () => {
    const now = Date.now();
    const t = countdown("Six Hats", "/six-hats", 60);
    expect(dockBusyText({ ...t, endsAt: now + 60_000 }, now)).toBe(
      "The Six Hats timer is running: stop it first."
    );
    expect(dockBusyText({ ...t, endsAt: null, pausedRemaining: 30 }, now)).toBe(
      "The Six Hats timer is paused: stop it first."
    );
    expect(dockBusyText({ ...t, endsAt: null, pausedRemaining: 0, endedAt: now }, now)).toBe(
      "The Six Hats timer has run out: close it to start this one."
    );
  });

  it("offers to close it and start, in one click", async () => {
    act(() => runOutSixHats());
    renderPage();
    await waitFor(() => expect(card()).not.toBeNull());
    fireEvent.click(within(card()).getByRole("button", { name: "Start" }));
    expect(
      within(card()).getByText("The Six Hats timer has run out: close it to start this one.")
    ).toBeInTheDocument();
    expect(useWorkspaceStore.getState().testSessions?.[0].status).toBe("planned");

    fireEvent.click(
      within(card()).getByRole("button", { name: "Close the Six Hats timer and start" })
    );
    expect(dock()?.href).toBe("/test-sessions");
    expect(useWorkspaceStore.getState().testSessions?.[0].status).toBe("running");
  });

  it("restarts a running session's timer in one click, and keeps focus on the session", async () => {
    useWorkspaceStore.setState({
      testSessions: [session({ status: "running", startedAt: new Date().toISOString() })],
    });
    act(() => runOutSixHats());
    renderPage();
    await waitFor(() => expect(card()).not.toBeNull());
    fireEvent.click(within(card()).getByRole("button", { name: "Restart the timer" }));
    const close = within(card()).getByRole("button", {
      name: "Close the Six Hats timer and restart",
    });
    close.focus();
    fireEvent.click(close);
    expect(dock()?.href).toBe("/test-sessions");
    await waitFor(() => expect(document.activeElement).toBe(within(card()).getByRole("heading")));
  });

  it("offers no close for a timer that is still running", async () => {
    act(() =>
      useDockTimer
        .getState()
        .publish({ ...countdown("Six Hats", "/six-hats", 600), endsAt: Date.now() + 600_000 })
    );
    renderPage();
    await waitFor(() => expect(card()).not.toBeNull());
    fireEvent.click(within(card()).getByRole("button", { name: "Start" }));
    expect(
      within(card()).getByText("The Six Hats timer is running: stop it first.")
    ).toBeInTheDocument();
    expect(within(card()).queryByRole("button", { name: /^Close the Six Hats timer/ })).toBeNull();
    expect(dock()?.href).toBe("/six-hats");
  });
});
