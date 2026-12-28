/**
 * The sprint cockpit on a page left open past midnight. It read its day once,
 * so the next morning "points left" was asked for yesterday and the number
 * typed for today replaced yesterday's reading, and the next ceremony shown
 * was one already past.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render as rtlRender, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint } from "@/lib/stores/workspace-types";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {}, toolRunId: "test" }),
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { BurndownClient } from "@/app/(tools)/burndown/burndown-client";
import { SprintCockpit } from "@/app/(tools)/sprint/cockpit";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import { NewSprintDialog } from "@/components/sprints/new-sprint-dialog";

const render = (ui: ReactElement) => rtlRender(ui, { wrapper: TooltipProvider });

const SPRINT: Sprint = {
  id: "s2",
  name: "Sprint 2",
  startDate: "2026-10-15",
  endDate: "2026-10-25",
  pointsPlanned: 30,
  status: "active",
};

const loggedOn = (day: number) =>
  useWorkspaceStore
    .getState()
    .sprintSeries?.find((s) => s.id === "s2")
    ?.days?.find((d) => d.day === day)?.remaining;

function log(label: RegExp, points: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: points } });
  fireEvent.click(screen.getByRole("button", { name: "Log" }));
}

/** The tab slept through the night: no timer ran, then somebody opens it again. */
function wakeAt(day: number, hour: number) {
  vi.setSystemTime(new Date(2026, 9, day, hour, 0, 0));
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 9, 22, 8, 0, 0)); // Thu 22 Oct: day 7 of Sprint 2
  resetSelectedSprint();
  window.localStorage.clear();
  useSprintMigrationStore.setState({ status: "done" });
  window.history.replaceState(null, "", "/sprint");
  useWorkspaceStore.setState({
    sprints: [SPRINT],
    sprintSeries: [{ id: "s2", days: [{ day: 0, remaining: 30 }] }],
    stories: [],
    impediments: [],
    teamMembers: [],
    standupEntries: [],
    retroBoards: [],
    sprintReviews: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the cockpit left open past midnight", () => {
  it("asks for the new day, and keeps what was logged the day before", () => {
    render(<SprintCockpit />);
    log(/^Points left today \(day 7\)/, "20");
    expect(loggedOn(7)).toBe(20);

    wakeAt(23, 9);
    expect(screen.getByText("Day 8 of 10")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Points left today \(day 8\)/)).toHaveValue(null);
    log(/^Points left today/, "12");
    expect(loggedOn(8)).toBe(12);
    expect(loggedOn(7)).toBe(20);
  });

  it("moves on by itself, within a minute", () => {
    vi.setSystemTime(new Date(2026, 9, 22, 23, 59, 30));
    render(<SprintCockpit />);
    expect(screen.getByLabelText(/^Points left today \(day 7\)/)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByLabelText(/^Points left today \(day 8\)/)).toBeInTheDocument();
  });

  it("keeps an earlier day picked by hand, and a number typed and not logged yet", () => {
    render(<SprintCockpit />);
    fireEvent.change(screen.getByLabelText(/^Day/), { target: { value: "5" } });
    wakeAt(23, 9);
    expect(screen.getByLabelText(/^Points left on day 5/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Day/), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText(/^Points left today/), { target: { value: "14" } });
    wakeAt(24, 9);
    expect(screen.getByLabelText(/^Points left on day 8/)).toHaveValue(14);
  });

  it("shows the next ceremony, not one already past", () => {
    render(<SprintCockpit />);
    const next = screen.getByRole("region", { name: "Next ceremony" });
    expect(next).toHaveTextContent("Daily Scrum · Today 09:30");
    // Later the same day.
    wakeAt(22, 10);
    expect(next).not.toHaveTextContent("Today 09:30");
    expect(next).toHaveTextContent("Tomorrow");
    // And the next morning.
    wakeAt(23, 8);
    expect(next).toHaveTextContent("Daily Scrum · Today 09:30");
  });
});

describe("a sprint without dates, its form left open past midnight", () => {
  const first = () => screen.getByLabelText(/^First day/);
  const last = () => screen.getByLabelText(/^Last day/);
  function openForm() {
    useWorkspaceStore.setState({
      sprints: [{ ...SPRINT, id: "v1", startDate: "2020-01-03", endDate: "", status: "planned" }],
      sprintSeries: [],
    });
    render(<BurndownClient />);
  }

  it("suggests dates from the new day", () => {
    openForm();
    expect([first(), last()].map((b) => (b as HTMLInputElement).value)).toEqual([
      "2026-10-22",
      "2026-11-05",
    ]);
    wakeAt(23, 9);
    expect(first()).toHaveValue("2026-10-23");
    expect(last()).toHaveValue("2026-11-06");
  });

  it("keeps the last day once a first day is picked by hand", () => {
    openForm();
    fireEvent.change(first(), { target: { value: "2026-10-20" } });
    wakeAt(23, 9);
    expect(first()).toHaveValue("2026-10-20");
    expect(last()).toHaveValue("2026-11-05");
  });
});

describe("the New sprint dialog left open past midnight", () => {
  it("keeps what was typed when the suggestions move on", () => {
    const props = { open: true, onOpenChange: () => {}, onCreated: () => {} };
    const { rerender } = render(<NewSprintDialog {...props} defaultPoints={20} />);
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/^Name/), { target: { value: "Checkout" } });
    const start = dialog.getByLabelText<HTMLInputElement>(/^First day/).value;
    vi.setSystemTime(new Date(2026, 9, 23, 9));
    rerender(<NewSprintDialog {...props} defaultPoints={25} />);
    expect(dialog.getByLabelText(/^First day/)).toHaveValue(start);
    expect(dialog.getByLabelText(/^Name/)).toHaveValue("Checkout");
  });
});
