/**
 * A card that has been in work for far longer than usual. "Refund by card"
 * was in progress for 24 days beside ten finished cards of 2 to 5, and the
 * headline said cards take 3.1 days on average; on the Sprint board its badge
 * was the same grey "24d" as any other.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  HEALTH_DASHBOARD_ID,
  WORKFLOW_DEFINITION_ID,
  type KanbanCard,
  type Sprint,
  type Story,
  type WorkflowDefinition,
} from "@/lib/stores/workspace-types";
import { cardItems, storyItems } from "@/lib/flow/items";
import { lateClause, lateMark, lateNote, lateWork } from "@/lib/kanban/late";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { sprintBoardMarkdown } from "@/app/(tools)/kanban/markdown";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { KanbanClient } from "@/app/(tools)/kanban/kanban-client";

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 23, 12);
const TODAY = "2026-12-23";
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
const LIMITS = { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 };

const card = (title: string, over: Partial<KanbanCard>): KanbanCard => ({
  id: title,
  title,
  column: "in_progress",
  class: "standard",
  createdAt: ago(60),
  ...over,
});
/** Ten finished cards of 2 to 5 days, both ends counted: 85% took 4 at most. */
const FINISHED = [2, 2, 3, 3, 3, 3, 3, 4, 4, 5].map((days, i) =>
  card(`Done ${i}`, {
    column: "done",
    startedAt: ago(20 + days - 1),
    completedAt: ago(20),
  })
);
/** 24 days in work with today, though it only reached Review yesterday. */
const REFUND = card("Refund by card", {
  column: "review",
  startedAt: ago(23),
  columnSince: ago(1),
});
const RECEIPT = card("Receipt email", { startedAt: ago(1), columnSince: ago(1) });

const sprint: Sprint = {
  id: "s7",
  name: "Sprint 7",
  startDate: "2026-12-14",
  endDate: "2026-12-25",
  pointsPlanned: 10,
  status: "active",
};
const story = (title: string, over: Partial<Story>): Story => ({
  id: title,
  title,
  status: "in_progress",
  sprintId: "s7",
  points: 3,
  ...over,
});
const TEAM: Story[] = [
  ...FINISHED.map((c, i) =>
    story(`Story ${i}`, {
      sprintId: "s6",
      status: "done",
      startedAt: c.startedAt,
      doneAt: c.completedAt,
    })
  ),
  story("Refund by card", { startedAt: ago(23) }),
  story("Receipt email", { startedAt: ago(1) }),
];
const workflow = (board: "flow" | "sprint", days: number) =>
  ({ id: WORKFLOW_DEFINITION_ID, board, sle: { pct: 85, days } }) as unknown as WorkflowDefinition;

function Providers({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider>
      <LiveAnnouncerProvider>{children}</LiveAnnouncerProvider>
    </TooltipProvider>
  );
}
const open = (state: object) => {
  useWorkspaceStore.setState({
    sprints: [],
    stories: [],
    teamMembers: [],
    kanbanBoards: [],
    workflowDefinitions: [],
    healthDashboards: [],
    ...state,
  });
  return render(<KanbanClient />, { wrapper: Providers });
};
const board = (cards: KanbanCard[]) => [{ id: "kanban:current", cards, wipLimits: LIMITS }];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  resetSelectedSprint();
  window.history.replaceState(null, "", "/kanban");
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("the mark", () => {
  const items = cardItems([...FINISHED, REFUND, RECEIPT]);

  it("is the board's SLE, else what 85% of its finished items took, from five of them", () => {
    expect(lateMark(undefined, items, TODAY)).toEqual({ days: 4, sle: false, lastDays: 90 });
    expect(lateMark({ pct: 85, days: 5 }, items, TODAY)).toEqual({ days: 5, sle: true });
    expect(lateMark(undefined, cardItems([...FINISHED.slice(0, 4), REFUND]), TODAY)).toBeNull();
    expect(lateMark(undefined, [], TODAY)).toBeNull();
    // An SLE needs no history.
    expect(lateMark({ pct: 85, days: 5 }, [], TODAY)).toEqual({ days: 5, sle: true });
  });

  it("goes by what was finished lately, as Cycle Time does", () => {
    // Five cards of 30 days, finished four months ago.
    const slow = FINISHED.slice(0, 5).map((c) =>
      card(`Old ${c.title}`, { column: "done", startedAt: ago(149), completedAt: ago(120) })
    );
    const all = cardItems([...FINISHED, ...slow, REFUND]);
    expect(lateMark(undefined, all, TODAY)).toEqual({ days: 4, sle: false, lastDays: 90 });
    expect(lateMark(undefined, all, TODAY, 180)).toEqual({ days: 30, sle: false, lastDays: 180 });
    // Too few of them lately to go by.
    expect(lateMark(undefined, all, TODAY, 14)).toBeNull();
  });

  it("is passed by days in work, not days in the column", () => {
    const mark = { days: 4, sle: false, lastDays: 90 } as const;
    expect(lateWork(items, TODAY, mark).map((i) => [i.title, i.ageDays])).toEqual([
      ["Refund by card", 24],
    ]);
    // Exactly on it isn't late.
    expect(lateWork(items, TODAY, { days: 24, sle: true })).toEqual([]);
    expect(lateWork(items, TODAY, null)).toEqual([]);
  });

  it("is said in words", () => {
    expect(lateNote(6, { days: 5, sle: true }, "cards")).toBe(
      "6 days in work, past the SLE of 5 days"
    );
    const old = card("Exports", { startedAt: ago(9) });
    const late = lateWork(cardItems([REFUND, old, card("Audit", { startedAt: ago(7) })]), TODAY, {
      days: 1,
      sle: true,
    });
    expect(lateClause(late, { days: 1, sle: true }, "cards")).toBe(
      "“Refund by card” has been in work for 24 days, past the SLE of 1 day, and 2 more are late too"
    );
    expect(lateClause([], { days: 1, sle: true }, "cards")).toBeNull();
  });
});

describe("the Flow board", () => {
  it("names the late card before the averages, and marks it in words", () => {
    open({ kanbanBoards: board([...FINISHED, REFUND, RECEIPT]) });
    expect(
      screen.getByText(
        "“Refund by card” has been in work for 24 days, longer than 85% of the cards finished in the last 90 days took (4 days): ask what it is waiting for."
      )
    ).toBeInTheDocument();
    // On screen too, not only for a screen reader.
    expect(
      screen.getByText(
        "· 24 days in work, longer than 85% of the cards finished in the last 90 days took (4 days)",
        { exact: false, selector: "span.font-sans" }
      )
    ).toBeInTheDocument();
    expect(screen.getByText("1 day in In progress")).toBeInTheDocument();
  });

  it("goes by the period the team set for its cycle time, as the P85 beside it does", () => {
    const two = (days: number) => ({
      kanbanBoards: board([...FINISHED, REFUND]),
      healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: days }],
    });
    const { unmount } = open(two(60));
    expect(
      screen.getByText(/longer than 85% of the cards finished in the last 60 days took \(4 days\):/)
    ).toBeInTheDocument();
    unmount();
    // All ten were finished 20 days ago: with 14 days there is nothing to go by.
    open(two(14));
    expect(screen.queryByText(/ask what it is waiting for/)).toBeNull();
  });

  it("still says blocked work and a full column first, and the averages when nothing is late", () => {
    const { unmount } = open({
      kanbanBoards: board([...FINISHED, REFUND, { ...RECEIPT, blocked: true }]),
    });
    expect(screen.getByText(/^1 of 2 cards in progress is blocked/)).toBeInTheDocument();
    unmount();
    open({ kanbanBoards: board([...FINISHED, RECEIPT]) });
    expect(
      screen.getByText(/^Cards finished in the last 90 days took 3\.2 days on average/)
    ).toBeInTheDocument();
  });

  it("reads the team's own SLE when the board has one", () => {
    open({
      kanbanBoards: board([REFUND, RECEIPT]),
      workflowDefinitions: [workflow("flow", 5)],
    });
    expect(
      screen.getByText(/has been in work for 24 days, past the SLE of 5 days: ask what/)
    ).toBeInTheDocument();
  });
});

describe("the Sprint board", () => {
  it("flags the old story against the team's finished ones, in the header and on its card", () => {
    open({ sprints: [sprint], stories: TEAM });
    const text =
      "“Refund by card” has been in work for 24 days, longer than 85% of the stories finished in the last 90 days took (4 days), so ask what it is waiting for.";
    expect(screen.getByText(`0 of 6 points done (0%); ${text}`)).toBeInTheDocument();
    expect(
      screen.getByText(
        "24 days in work, longer than 85% of the stories finished in the last 90 days took (4 days)",
        { exact: false, selector: "span.font-sans" }
      )
    ).toBeInTheDocument();
    const file = { sprint, stories: TEAM, wipLimits: LIMITS };
    expect(sprintBoardMarkdown(file, NOW)).toContain(text);
    expect(sprintBoardMarkdown({ ...file, windowDays: 60 }, NOW)).toContain(
      "longer than 85% of the stories finished in the last 60 days took (4 days)"
    );
  });

  it("goes by the period the team set for its cycle time", () => {
    const { unmount } = open({
      sprints: [sprint],
      stories: TEAM,
      healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 60 }],
    });
    expect(
      screen.getByText(
        /longer than 85% of the stories finished in the last 60 days took \(4 days\),/
      )
    ).toBeInTheDocument();
    unmount();
    open({
      sprints: [sprint],
      stories: TEAM,
      healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 14 }],
    });
    expect(screen.queryByText(/ask what it is waiting for/)).toBeNull();
  });

  it("says nothing on a closed sprint, or without enough to compare with", () => {
    const { unmount } = open({
      sprints: [{ ...sprint, status: "completed", pointsCompleted: 0 }],
      stories: TEAM,
    });
    expect(screen.queryByText(/ask what it is waiting for/)).toBeNull();
    unmount();
    open({ sprints: [sprint], stories: TEAM.slice(7) });
    expect(screen.queryByText(/ask what it is waiting for/)).toBeNull();
    expect(lateMark(undefined, storyItems(TEAM.slice(7)), TODAY)).toBeNull();
  });
});
