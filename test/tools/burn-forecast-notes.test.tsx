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
 * Burndown and Burnup named different days for the same sprint once its
 * scope had moved, and first neither said so, then each did (audit V3 T014,
 * T015, J06). They carry on one pace now, so they name one day. Each chart
 * says under its tiles and in its Markdown how it is worked out and what it
 * takes the scope to do.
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
  it("Burndown: down to 0, with the points added since day 0 as more work", () => {
    const { burn, status } = exampleRead();
    expect(forecastNote(burn, status, "finish")).toBe(
      "the pace of the points done on each working day so far (a straight line fitted to them), " +
        "carried on from what is left now down to 0. It assumes no more scope is added or " +
        "removed. Points added since day 0 are more work, not a slower pace."
    );
  });

  it("Burnup: the same pace up to today's scope, so both name the same day", () => {
    const { burn, status } = exampleRead();
    expect(forecastNote(burn, status, "meet")).toBe(
      "the pace of the points done on each working day so far (a straight line fitted to them), " +
        "carried on from what is done now until it meets the current scope of 38 points. It " +
        "assumes no more scope is added or removed. Points added since day 0 are more work, not " +
        "a slower pace."
    );
    expect([burn.scopeAdded, burn.scopeRemoved]).toEqual([8, 5]);
    expect(status.projectedFinishDay).toBe(12);
    expect(status.projectedMeetDay).toBe(12);
  });

  it("says nothing about added or cut points when the scope hasn't moved", () => {
    const { burn, status } = steadyRead();
    expect(burn.scopeAdded + burn.scopeRemoved).toBe(0);
    expect(status.projectedFinishDay).toBe(status.projectedMeetDay);
    for (const kind of ["finish", "meet"] as const) {
      expect(forecastNote(burn, status, kind)).toMatch(/no more scope is added or removed\.$/);
    }
  });

  it("says that points cut from the plan count in the pace", () => {
    const days = [40, 40, 34, 34].map((scope, day) => ({ day, scope, completed: 4 * (day + 1) }));
    const burn = burnSeries({
      sprint: STEADY,
      series: { id: "s1", days },
      stories: [],
      calendar: DEFAULT_CALENDAR,
      today: "2026-10-08",
    });
    const status = burnStatus(burn, STEADY);
    expect(status.projectedFinishDay).toBe(status.projectedMeetDay);
    for (const kind of ["finish", "meet"] as const) {
      expect(forecastNote(burn, status, kind)).toMatch(
        /\. It assumes no more scope is added\. Points cut from the plan count in the pace, like points done\.$/
      );
    }
  });

  it("says why the other chart names another day: numbers typed on both that don't add up", () => {
    // 26 of 32 left on Burndown, and 5 done on Burnup.
    const left = [32, 28, 25, 26];
    const done = [0, 5, 5, 5];
    const read = (typed: { remaining?: number; completed?: number; scope?: number }[]) => {
      const sprint = { ...STEADY, pointsPlanned: 32 };
      const burn = burnSeries({
        sprint,
        series: { id: "s1", days: typed.map((t, day) => ({ day, ...t })) },
        stories: [],
        calendar: DEFAULT_CALENDAR,
        today: "2026-10-08",
      });
      return { burn, status: burnStatus(burn, sprint) };
    };
    const { burn, status } = read(
      left.map((remaining, i) => ({ remaining, completed: done[i], scope: 32 }))
    );
    const [down, up] = [status.projectedFinishDay, status.projectedMeetDay];
    expect(down).not.toBe(up);
    expect(forecastNote(burn, status, "finish")).toMatch(
      new RegExp(
        ` Burnup says day ${up}: the points left and done in the log don't add up to its scope\\.$`
      )
    );
    expect(forecastNote(burn, status, "meet")).toMatch(
      new RegExp(` Burndown says day ${down}: the points left and done in the log don't add up`)
    );
    // The same days typed on one page only.
    for (const one of [
      read(left.map((remaining) => ({ remaining }))),
      read(done.map((completed) => ({ completed, scope: 32 }))),
    ]) {
      expect(forecastNote(one.burn, one.status, "finish")).toMatch(/added or removed\.$/);
      expect(one.status.projectedFinishDay).toBe(one.status.projectedMeetDay);
    }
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
      /\*\*Projected finish:\*\* Day 12 .*\n\*\*How the finish is projected:\*\* the pace of the points done/
    );
  });

  it("Burnup names its forecast under the projected done day", () => {
    const md = burnupMarkdown(exampleRead(), new Date(2026, 11, 15));
    expect(md).toMatch(
      /\*\*Projected done:\*\* Day 12 .*\n\*\*How the done day is projected:\*\* the pace of the points done/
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

  /** The tile with this label: its value and hint. */
  const tile = (label: string) => screen.getByText(label).closest("[data-tile]") as HTMLElement;

  it("Burndown says how its finish is projected, under the tiles", () => {
    window.history.replaceState(null, "", "/burndown");
    render(
      <TooltipProvider>
        <BurndownClient />
      </TooltipProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(screen.getByText(/^How the finish is projected:/)).toHaveTextContent(
      /points done on each working day so far .*carried on from what is left now down to 0/
    );
    expect(tile("Projected finish")).toHaveTextContent("Day 12");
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
    expect(tile("Projected done")).toHaveTextContent("Day 12");
  });
});
