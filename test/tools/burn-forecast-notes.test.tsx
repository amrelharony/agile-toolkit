import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { burnSeries, burnStatus, forecastNote } from "@/lib/sprints/burn";
import { seriesFor } from "@/lib/sprints/series";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useSprintMigrationStore } from "@/lib/sprints/migration-status";
import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";
import { exampleBurndown } from "@/app/(tools)/burndown/example";
import { burndownMarkdown } from "@/app/(tools)/burndown/markdown";
import { burnupMarkdown } from "@/app/(tools)/burnup/markdown";

/**
 * Burndown and Burnup project different days for the same sprint once its
 * scope has moved, by design: Burndown carries on the pace of the points
 * left, scope changes included; Burnup carries on the pace of the points done
 * until it meets today's scope, held fixed. Neither said so (audit V3 T014, T015, J06). Each chart now
 * names its forecast and its scope assumption under its tiles and in its
 * Markdown, and says the other's day can differ when the scope moved.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/sonification/use-sonification", () => ({
  useToolSonification: () => () => {},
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

import { BurndownClient } from "@/app/(tools)/burndown/burndown-client";
import { BurnupClient } from "@/app/(tools)/burnup/burnup-client";

const TODAY = "2026-12-15";

function exampleRead() {
  const ex = exampleBurndown(TODAY);
  const sprint = ex.current;
  const burn = burnSeries({
    sprint,
    series: seriesFor(ex.series, sprint.id),
    stories: ex.stories,
    calendar: DEFAULT_CALENDAR,
    today: TODAY,
  });
  return { sprint, burn, status: burnStatus(burn, sprint) };
}

/** Mon 5 → Mon 19 Oct 2026, a typed log with the scope unchanged. */
const STEADY: Sprint = {
  id: "s1",
  name: "Sprint 7",
  startDate: "2026-10-05",
  endDate: "2026-10-19",
  pointsPlanned: 40,
  status: "active",
};
const STEADY_LOG: SprintSeries = {
  id: "s1",
  days: [
    { day: 0, remaining: 40 },
    { day: 1, remaining: 36 },
    { day: 2, remaining: 33 },
    { day: 3, remaining: 29 },
  ],
};
function steadyRead() {
  const burn = burnSeries({
    sprint: STEADY,
    series: STEADY_LOG,
    stories: [],
    calendar: DEFAULT_CALENDAR,
    today: "2026-10-08",
  });
  return { sprint: STEADY, burn, status: burnStatus(burn, STEADY) };
}

describe("forecastNote", () => {
  it("Burndown: the pace of the points left to 0, with the scope's moves so far in it", () => {
    const { burn, status } = exampleRead();
    expect(forecastNote(burn, status, "finish")).toBe(
      "the pace of the points left on each working day so far (a straight line fitted to them), " +
        "carried on from what is left now down to 0. Any scope added or removed is part of that " +
        "pace, so it assumes the scope keeps moving as it has so far. Burnup holds the current " +
        "scope of 38 points fixed instead, so its day can differ."
    );
  });

  it("Burnup: the pace of the points done until it meets today's scope, held as it is", () => {
    const { burn, status } = exampleRead();
    expect(forecastNote(burn, status, "meet")).toBe(
      "the pace of the points done on each working day so far (a straight line fitted to them), " +
        "carried on from what is done now until it meets the current scope of 38 points. It " +
        "assumes no more scope is added or removed. Burndown counts the scope's moves so far in " +
        "its pace instead, so its day can differ."
    );
  });

  it("leaves out the other chart when the scope hasn't moved: both then name the same day", () => {
    const { burn, status } = steadyRead();
    expect(burn.scopeAdded + burn.scopeRemoved).toBe(0);
    expect(status.projectedFinishDay).toBe(status.projectedMeetDay);
    expect(forecastNote(burn, status, "finish")).not.toMatch(/Burnup/);
    expect(forecastNote(burn, status, "meet")).not.toMatch(/Burndown/);
  });

  it("names the day of the typed log's last reading when it isn't today", () => {
    // The log stops at day 3 (Thursday); today is Friday, day 4.
    const burn = burnSeries({
      sprint: STEADY,
      series: STEADY_LOG,
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today: "2026-10-09",
    });
    const status = burnStatus(burn, STEADY);
    expect(burn.lastDay).toBe(3);
    expect(forecastNote(burn, status, "meet")).toMatch(
      /carried on from what is done now until it meets the scope of 40 points logged on day 3\. /
    );
  });

  it("says nothing when there is no projection to explain", () => {
    const burn = burnSeries({
      sprint: STEADY,
      series: { id: "s1", days: [{ day: 0, remaining: 40 }] },
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today: "2026-10-05",
    });
    const status = burnStatus(burn, STEADY);
    expect(status.projectedFinishDay).toBeNull();
    expect(forecastNote(burn, status, "finish")).toBeNull();
    expect(forecastNote(burn, status, "meet")).toBeNull();
  });
});

describe("the Markdown exports", () => {
  it("Burndown names its forecast under the projected finish", () => {
    const md = burndownMarkdown(exampleRead(), new Date(2026, 11, 15));
    expect(md).toMatch(
      /\*\*Projected finish:\*\* .*\n\*\*How the finish is projected:\*\* the pace of the points left/
    );
  });

  it("Burnup names its forecast under the projected done day", () => {
    const md = burnupMarkdown(exampleRead(), new Date(2026, 11, 15));
    expect(md).toMatch(
      /\*\*Projected done:\*\* .*\n\*\*How the done day is projected:\*\* the pace of the points done/
    );
  });
});

describe("the pages", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15, 12));
    resetSelectedSprint();
    window.localStorage.clear();
    useSprintMigrationStore.setState({ status: "idle" });
    useWorkspaceStore.setState({ sprints: [], sprintSeries: [], stories: [] });
    return () => vi.useRealTimers();
  });

  it("Burndown says how its finish is projected, under the tiles", () => {
    window.history.replaceState(null, "", "/burndown");
    render(
      <TooltipProvider>
        <BurndownClient />
      </TooltipProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText(/^How the finish is projected:/)).toHaveTextContent(
      /points left on each working day so far .*carried on from what is left now down to 0/
    );
  });

  it("Burnup says how its done day is projected, under the tiles", () => {
    window.history.replaceState(null, "", "/burnup");
    render(
      <TooltipProvider>
        <BurnupClient />
      </TooltipProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText(/^How the done day is projected:/)).toHaveTextContent(
      /meets the current scope of 38 points/
    );
  });
});
