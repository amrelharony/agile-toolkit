import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { resetSelectedSprint } from "@/lib/sprints/use-selected-sprint";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint } from "@/lib/stores/workspace-types";

/**
 * The pages that say when a number changed for good (lib/analytics/changepoint),
 * each with a history that has one clear step: the sentence, its numbers and
 * where it starts. The Capacity Planner also has sprints that got shorter,
 * which isn't a team that slowed down, and a change too old to bring up.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
// Recharts has nothing to measure in jsdom; what the pages say in text is read here.
vi.mock("@/app/(tools)/cumulative-flow/charts", () => ({
  CumulativeFlowAreaChart: () => null,
  WipControlLineChart: () => null,
}));
vi.mock("@/app/(tools)/nps-csat/charts", () => ({ ScoreTrendChart: () => null }));
vi.mock("@/app/(tools)/oncall-roster/charts", () => ({ PagingFrequencyChart: () => null }));

import { CapacityPlannerClient } from "@/app/(tools)/capacity-planner/capacity-planner-client";
import { CFDClient } from "@/app/(tools)/cumulative-flow/cfd-client";
import { DEFAULT_COLUMNS } from "@/app/(tools)/cumulative-flow/constants";
import { useCFDStore } from "@/app/(tools)/cumulative-flow/use-cfd-store";
import { NpsCsatClient } from "@/app/(tools)/nps-csat/nps-csat-client";
import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";

/** Wednesday 23 December 2026, noon local. */
const NOW = new Date(2026, 11, 23, 12);
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The day `n` days before today. */
const ago = (n: number) => iso(new Date(2026, 11, 23 - n));

/** Finished sprints one after the other, the last one over yesterday; `days` long each. */
function ran(points: readonly number[], days: readonly number[] = []): Sprint[] {
  const long = points.map((_, i) => days[i] ?? 14);
  let end = 2;
  const out: Sprint[] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    out.unshift({
      id: `s${i + 1}`,
      name: `Sprint ${i + 1}`,
      startDate: ago(end + long[i] - 1),
      endDate: ago(end),
      status: "completed",
      pointsPlanned: points[i],
      pointsCompleted: points[i],
    });
    end += long[i];
  }
  return out;
}

const show = (page: ReactNode) =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>{page}</TooltipProvider>
    </LiveAnnouncerProvider>
  );
const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  window.localStorage.clear();
  resetSelectedSprint();
  useWorkspaceStore.setState({
    sprints: [],
    stories: [],
    kanbanBoards: [],
    capacityPlans: [],
    npsResponses: [],
    oncallRosters: [],
    teamMembers: [],
  });
  useCFDStore.setState({ columns: DEFAULT_COLUMNS, entries: [], wipLimit: null, source: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Capacity Planner", () => {
  /** The next sprint's plan, after the finished ones. */
  const plan = (finished: Sprint[]) => {
    useWorkspaceStore.setState({
      sprints: [
        ...finished,
        {
          id: "next",
          name: "Sprint next",
          startDate: ago(0),
          endDate: ago(-13),
          status: "planned",
          pointsPlanned: 0,
        },
      ],
      capacityPlans: [
        {
          id: "capacity-planner:sprint:next",
          sprintId: "next",
          members: [{ id: "m1", name: "Ann", role: "Developer", availability: 100, daysOff: 0 }],
          config: {
            sprintDays: 10,
            ceremonyOverhead: 15,
            focusFactor: 0.8,
            hoursPerDay: 8,
            pointsCommitted: "",
          },
        },
      ],
    });
    show(<CapacityPlannerClient />);
  };

  it("says a pace that halved four sprints ago, and reads its steadiness from those four", () => {
    plan(ran([30, 28, 31, 29, 32, 30, 28, 31, 15, 14, 16, 15]));
    expect(text()).toContain(
      "Velocity fell from about 29.9 to 15 points a sprint 4 sprints ago. The forecast averages the last 3, all of them since."
    );
    expect(text()).toContain(
      "How steady velocity has been across 4 finished sprints since it changed."
    );
  });

  it("doesn't call a move to one-week sprints a slower team", () => {
    // Three points a working day all along: 30 in two weeks, 15 in one.
    const points = [30, 31, 29, 30, 30, 31, 15, 16, 14, 15, 15, 15];
    plan(ran(points, [14, 14, 14, 14, 14, 14, 7, 7, 7, 7, 7, 7]));
    expect(text()).not.toMatch(/Velocity (fell|rose)/);
    expect(text()).toContain("No clear lasting change in velocity over 12 sprints.");
    expect(text()).toContain("How steady velocity has been across 12 finished sprints.");
  });

  it("goes by the working day when a team with shorter sprints did slow down", () => {
    const points = [30, 31, 29, 30, 30, 31, 15, 16, 8, 7, 8, 7];
    plan(ran(points, [14, 14, 14, 14, 14, 14, 7, 7, 7, 7, 7, 7]));
    expect(text()).toContain(
      "Velocity fell from about 3 to 1.5 points a working day 4 sprints ago."
    );
  });

  it("leaves a change of a year ago to the velocity checks", () => {
    const now = [30, 28, 31, 29, 32, 30, 28, 31, 29, 32, 30];
    plan(ran([15, 14, 16, 15, 16, 14, ...now]));
    const checks = screen.getByText("Velocity checks").closest("details") as HTMLElement;
    expect(checks.textContent).toContain(
      "Velocity rose from about 15 to 30 points a sprint 11 sprints ago"
    );
    expect(text().match(/Velocity rose/g)).toHaveLength(1);
  });
});

describe("On-call Roster", () => {
  it("says when pages a week went up, and by how much", () => {
    // Twelve full weeks (they start on Sunday), then the running one: 2 or 3 pages a week, then 9 or 10.
    const weekly = [2, 3, 2, 2, 3, 2, 3, 2, 9, 10, 9, 10, 4];
    const pages = weekly.flatMap((n, w) =>
      Array.from({ length: n }, (_, i) => ({
        id: `p${w}-${i}`,
        shiftId: "a",
        ts: `${ago(3 + (weekly.length - 1 - w) * 7 - (i % 3))}T10:0${i % 10}:00`,
        severity: "sev3",
      }))
    );
    useWorkspaceStore.setState({
      oncallRosters: [
        {
          id: "oncallRoster:current",
          shifts: [{ id: "a", person: "ana", startDate: ago(100), endDate: ago(0) }],
          pages,
        },
      ] as never,
    });
    show(<OncallRosterClient />);
    expect(text()).toContain(
      "Dashed lines mark lasting changes. Pages a week rose from about 2.4 to 9.5 from 11/22."
    );
  });
});

describe("NPS / CSAT", () => {
  it("says from which month the score moved, from what to what", () => {
    // Ten answers a month for ten months: 6 or 7 promoters, then 2 or 3 (the rest unhappy).
    const promoters = [6, 7, 6, 7, 6, 7, 3, 2, 3, 2];
    useWorkspaceStore.setState({
      npsResponses: promoters.flatMap((good, m) =>
        Array.from({ length: 10 }, (_, i) => ({
          id: `r${m}-${i}`,
          kind: "nps" as const,
          date: iso(new Date(2026, 2 + m, 10)),
          score: i < good ? 10 : 2,
        }))
      ),
    });
    show(<NpsCsatClient />);
    expect(text()).toContain(
      "It fell from about 30 to -50 from the 7th of those months (change-point test)."
    );
  });
});

describe("Cumulative Flow", () => {
  /** Typed snapshots a week apart: work in progress, with `done` finished each week. */
  const snapshots = (wip: readonly number[], done: number) =>
    useCFDStore.setState({
      entries: wip.map((n, i) => ({
        id: `e${i}`,
        date: ago((wip.length - 1 - i) * 7),
        counts: { "col-1": 5, "col-2": n, "col-3": 0, "col-4": (i + 1) * done },
      })),
      source: "typed",
    });

  it("says in the control chart's text when work in progress went up", () => {
    snapshots([4, 5, 4, 5, 4, 5, 4, 5, 11, 12, 11, 12], 30);
    show(<CFDClient />);
    expect(text()).toContain(
      `Marked on the chart: WIP rose from about 4.5 to 11.5 items from ${ago(21)}.`
    );
    expect(text()).not.toContain("so these read one count every");
  });

  it("reads counts further apart when items stay for weeks, and says so", () => {
    // About 8 items in progress and 4 finished a week: each stays two weeks.
    snapshots([8, 9, 8, 7, 8, 8, 9, 8, 7, 8, 8, 9], 4);
    show(<CFDClient />);
    expect(text()).toMatch(
      /Items stay about 1\d(\.\d)? days here, so these read one count every 4 weeks: closer together, they count the same items again/
    );
    // Twelve weekly counts are three that don't share items: too few for limits.
    expect(text()).toContain("counts 4 weeks apart");
  });
});
