import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CoachingSession } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow/days";
import { todayIso } from "@/lib/sprints/series";
import { exampleId } from "@/lib/utils/example-id";

/**
 * The 1:1 Meeting Tracker's "From coaching" (Coaching Studio's 1:1 carry):
 * the open 1:1 offers the open actions of Coaching Studio sessions with its
 * report, matched by member id, then by name, each with its due day and
 * Add to agenda, which runs the 1:1's own add (its write and its history
 * line); a long one is cut to 200 and isn't offered again; focus moves on;
 * examples, your own sessions and done sessions are left out; and nothing
 * shows in the 1:1's example.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { OneOnOneClient } from "@/app/(tools)/one-on-one/one-on-one-client";
import { AGENDA_MAX } from "@/app/(tools)/one-on-one/agenda-item";
import { STORAGE_KEY, type Meeting } from "@/app/(tools)/one-on-one/model";
import { ONE_ON_ONE_ACTIONS } from "@/lib/history/event-actions";

const TODAY = todayIso();
const ago = (n: number) => addDays(TODAY, -n) as string;
const AT = "2026-11-20T09:00:00.000Z";

const meeting = (over: Partial<Meeting> = {}): Meeting => ({
  id: "m1",
  manager: "Mia",
  report: "Raj",
  date: ago(1),
  agenda: [],
  ...over,
});

const session = (over: Partial<CoachingSession> = {}): CoachingSession => ({
  id: "csession_1",
  model: "grow",
  title: "Leading refinement",
  self: false,
  who: "Raj",
  date: "2026-11-20",
  sections: {
    reality: [{ id: "r1", text: "Refinement runs long" }],
    will: [
      { id: "w1", text: "Run one refinement with the PO", due: "2026-12-04" },
      { id: "w2", text: "Ask the team what helps" },
    ],
  },
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const seed = (meetings: Meeting[], sessions: unknown[]) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(meetings));
  useWorkspaceStore.setState({ coachingSessions: sessions as CoachingSession[] });
};
const stored = (): Meeting[] => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <OneOnOneClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const openMeeting = (daysAgo = 1) =>
  fireEvent.click(screen.getByRole("button", { name: `Open 1:1 from ${ago(daysAgo)}` }));
const panel = () => screen.queryByRole("region", { name: "From coaching" });

beforeEach(() => {
  localStorage.clear();
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({ teamMembers: [], coachingSessions: [] });
});

describe("From coaching", () => {
  it("offers the open actions of sessions with the report, and adds one through the 1:1's own add", async () => {
    seed([meeting()], [session()]);
    renderPage();
    openMeeting();
    const region = panel()!;
    expect(
      within(region).getByText(
        "Actions from your coaching sessions with Raj. Add to agenda copies one here, where it's an agenda item like any other; a long one is cut to 200 characters."
      )
    ).toBeInTheDocument();
    expect(within(region).getByText("Run one refinement with the PO")).toBeInTheDocument();
    expect(within(region).getByText("Leading refinement · by 4 Dec 2026")).toBeInTheDocument();
    // Only the action step: Reality's line stays in the session.
    expect(within(region).queryByText("Refinement runs long")).toBeNull();

    fireEvent.click(
      within(region).getByRole("button", { name: "Add to agenda: Run one refinement with the PO" })
    );
    const [item] = stored()[0].agenda;
    expect(item).toMatchObject({ text: "Run one refinement with the PO", status: "open" });
    expect(logs).toEqual([
      {
        action: ONE_ON_ONE_ACTIONS.AGENDA_ITEM_ADDED,
        payload: { meetingId: "m1", itemId: item.id },
      },
    ]);
    // It's on the agenda now, and no longer offered; focus moves to the next one.
    expect(screen.getByRole("list", { name: "Agenda" })).toHaveTextContent(
      "Run one refinement with the PO"
    );
    const next = within(panel()!).getByRole("button", {
      name: "Add to agenda: Ask the team what helps",
    });
    await waitFor(() => expect(next).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent("Added to the agenda.")
    );

    // The last one: the panel says so and takes focus.
    fireEvent.click(next);
    const done = await screen.findByText(
      "Every open action from your coaching sessions with Raj is on this agenda."
    );
    await waitFor(() => expect(done).toHaveFocus());
    // A keyboard user sees where focus went: the house focus ring.
    expect(done).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring");
    expect(stored()[0].agenda.map((a) => a.text)).toEqual([
      "Run one refinement with the PO",
      "Ask the team what helps",
    ]);
  });

  it("matches a session by member id before the name", () => {
    seed(
      [meeting({ report: "Rajesh Kumar", reportMemberId: "mem-raj" })],
      [
        session({ who: "Raj", whoMemberId: "mem-raj" }),
        session({
          id: "csession_2",
          who: "Rajesh Kumar",
          whoMemberId: "mem-other",
          sections: { will: [{ id: "x", text: "Not for this 1:1" }] },
        }),
      ]
    );
    renderPage();
    openMeeting();
    expect(within(panel()!).getByText("Run one refinement with the PO")).toBeInTheDocument();
    expect(within(panel()!).queryByText("Not for this 1:1")).toBeNull();
  });

  it("leaves out examples, your own sessions, done sessions and other people, and hides with none", () => {
    seed(
      [meeting()],
      [
        session({ id: exampleId("raj") }),
        session({ id: "csession_self", self: true, who: undefined }),
        session({ id: "csession_done", status: "done", doneAt: AT }),
        session({ id: "csession_lee", who: "Lee" }),
      ]
    );
    renderPage();
    openMeeting();
    expect(panel()).toBeNull();
  });

  it("offers a long action once, cut to 200 on the agenda, then not again", () => {
    const long = "Pair with the PO on the backlog every week ".repeat(8).trim();
    expect(long.length).toBeGreaterThan(300);
    seed([meeting()], [session({ sections: { will: [{ id: "w1", text: long }] } })]);
    renderPage();
    openMeeting();
    fireEvent.click(within(panel()!).getByRole("button", { name: /^Add to agenda: Pair with/ }));
    const text = stored()[0].agenda[0].text;
    expect(text.length).toBeLessThanOrEqual(AGENDA_MAX);
    expect(long.startsWith(text)).toBe(true);
    expect(within(panel()!).queryByRole("button", { name: /^Add to agenda/ })).toBeNull();
    // The 1:1's own remove brings it back to the panel.
    fireEvent.click(screen.getByRole("button", { name: /^Remove agenda item: Pair with/ }));
    expect(
      within(panel()!).getByRole("button", { name: /^Add to agenda: Pair with/ })
    ).toBeInTheDocument();
  });

  it("shows nothing in the 1:1's example", () => {
    useWorkspaceStore.setState({ coachingSessions: [session()] });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Manager" }), {
      target: { value: "Mia" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Report" }), {
      target: { value: "Raj" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start meeting" }));
    expect(screen.getByRole("region", { name: "Active 1:1" })).toBeInTheDocument();
    expect(panel()).toBeNull();
  });
});
