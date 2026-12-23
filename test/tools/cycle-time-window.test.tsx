import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  HEALTH_DASHBOARD_ID,
  KANBAN_BOARD_ID,
  type KanbanCard,
  type Story,
} from "@/lib/stores/workspace-types";
import { registry } from "@/lib/actions/registry";
import { addDays, cardItems, cycleWindow, storyItems } from "@/lib/flow";
import { dashboardKpis } from "@/lib/health-dashboard/kpis";
import { cycleWindowDaysOf } from "@/lib/health-dashboard/settings";
import { cycleStats as boardStats } from "@/lib/kanban/flow";
import { sleFromHistory } from "@/lib/kanban/workflow";
import { todayIso } from "@/lib/sprints/series";
import { getNextStepRule } from "@/lib/tools/next-steps";
import "@/lib/actions/tools/cycle-time";
import "@/lib/actions/tools/kanban";

/**
 * One period for the team's P85. Cycle Time opens on the days the Team
 * Dashboard reads (90, or the team's own setting), so the page, its export,
 * the dashboard, the Flow board, the SLE suggested on Kanban, Amr's actions
 * and the next-step card quote one number; another period is a choice made
 * on the page, and the page says so.
 */

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: vi.fn() }) }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, jsonData }: { markdown?: string; jsonData?: unknown }) => (
    <>
      <pre data-testid="export-markdown">{markdown}</pre>
      <pre data-testid="export-json">{JSON.stringify(jsonData)}</pre>
    </>
  ),
}));
vi.mock("@/app/(tools)/cycle-time/charts", () => ({
  CycleTimeHistogramChart: () => null,
  CycleTimeScatterChart: () => null,
}));

import { CycleTimeClient } from "@/app/(tools)/cycle-time/cycle-time-client";
import { useCycleTimeStore } from "@/app/(tools)/cycle-time/use-cycle-time-store";
import {
  cycleStats,
  periodOptions,
  periodRange,
  trendNeedsLongerPeriod,
} from "@/app/(tools)/cycle-time/helpers";
import { cycleTimeVerdict } from "@/app/(tools)/cycle-time/verdict";

const TODAY = todayIso();
const day = (n: number) => addDays(TODAY, -n) as string;
const at = (n: number) => new Date(`${day(n)}T12:00:00`).toISOString();

/** A story that took `took` days (both ends counted) and finished `ago` days ago. */
const story = (id: string, took: number, ago: number): Story => ({
  id,
  title: id,
  status: "done",
  startedAt: at(ago + took - 1),
  doneAt: at(ago),
  statusHistory: [
    { status: "in_progress", from: "todo", at: at(ago + took - 1) },
    { status: "done", from: "in_progress", at: at(ago) },
  ],
});
const card = (id: string, took: number, ago: number): KanbanCard => ({
  id,
  title: id,
  column: "done",
  class: "standard",
  createdAt: at(ago + took),
  startedAt: at(ago + took - 1),
  completedAt: at(ago),
});
const board = (cards: KanbanCard[]) => ({
  id: KANBAN_BOARD_ID,
  cards,
  wipLimits: { backlog: 0, ready: 0, in_progress: 0, review: 0, done: 0 },
});

/** Six quick items this quarter (P85 8 days), six slow ones before it. */
const STORIES = [story("n1", 2, 3), story("n2", 3, 10), story("n3", 8, 89)].concat(
  story("o1", 20, 90),
  story("o2", 25, 120),
  story("o3", 30, 150)
);
const CARDS = [card("k1", 4, 5), card("k2", 5, 20), card("k3", 3, 40)].concat(
  card("p1", 21, 100),
  card("p2", 26, 130),
  card("p3", 31, 160)
);

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const agent = async <T,>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx)) as T;
const dashboardP85 = () => {
  const s = useWorkspaceStore.getState();
  return dashboardKpis({
    today: TODAY,
    stories: s.stories,
    kanbanBoards: s.kanbanBoards,
    config: s.healthDashboards?.[0],
  }).find((k) => k.id === "cycle-time-p85")!;
};

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <CycleTimeClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const period = () => screen.getByLabelText("Finished in") as HTMLSelectElement;
const pick = (value: string) => fireEvent.change(period(), { target: { value } });
/** The P85 tile's own number: the label holds an 8 and a 5 of its own. */
const p85Tile = () => {
  const label = screen.getByText("85th percentile");
  const tile = label.parentElement!.cloneNode(true) as HTMLElement;
  within(tile).getByText("85th percentile").remove();
  return /[\d.]+|—/.exec(tile.textContent ?? "")?.[0];
};
const note = () => document.querySelector('[data-field="period-note"]')!;
const markdown = () => screen.getByTestId("export-markdown").textContent!;

beforeEach(() => {
  useWorkspaceStore.setState({
    stories: STORIES,
    kanbanBoards: [board(CARDS)],
    healthDashboards: [],
    sprints: [],
    impediments: [],
    workflowDefinitions: [],
  });
  useCycleTimeStore.setState({ items: [], targetPct: 85, sleTargetDays: null });
});

describe("one P85 everywhere", () => {
  it.each([
    ["the default 90 days", undefined, 90, 6, 8],
    ["the team's own 180 days", 180, 180, 12, 30],
  ])("on %s", async (_name, set, days, count, p85) => {
    if (set)
      useWorkspaceStore.setState({
        healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: set }],
      });
    const { stories, healthDashboards } = useWorkspaceStore.getState();
    expect(cycleWindowDaysOf(healthDashboards)).toBe(days);

    const kpi = dashboardP85();
    expect([kpi.n, kpi.value]).toEqual([count, p85]);

    renderPage();
    expect(period()).toHaveValue(String(days));
    expect(p85Tile()).toBe(String(p85));
    expect(
      screen.getByText(
        `85% of items finish within ${p85} days (${count} finished in the last ${days} days).`
      )
    ).toBeInTheDocument();

    expect(await agent("tool.cycle_time.list_state")).toMatchObject({ count, p85 });

    const range = cycleWindow(TODAY, days);
    const items = [...storyItems(stories), ...cardItems(CARDS)];
    expect(sleFromHistory(items, 85, range)).toEqual({ days: p85, pct: 85, sample: count });
  });

  it("the Flow board and its action, on the board's own cards", async () => {
    // Five recent cards, so the board alone has a P85.
    const cards = [...CARDS, card("k4", 6, 7), card("k5", 7, 8)];
    useWorkspaceStore.setState({ stories: [], kanbanBoards: [board(cards)] });
    const stats = boardStats(cards, cycleWindow(TODAY));
    expect(stats).toMatchObject({ count: 5, p85: 7 });
    expect(dashboardP85().value).toBe(7);
    expect(await agent("tool.kanban.list_state")).toMatchObject({
      p85CycleTimeDays: 7,
      cycleTimeSample: 5,
      cycleTimeWindowDays: 90,
    });
  });

  it("the next-step card flags work by the P85 the page shows", () => {
    // 12 days in work: old against this quarter's 8 days, not against all history's 30.
    const open: Story = {
      id: "w",
      title: "w",
      status: "in_progress",
      startedAt: at(11),
      statusHistory: [{ status: "in_progress", from: "todo", at: at(11) }],
    };
    useWorkspaceStore.setState({ stories: [...STORIES, open] });
    const rule = getNextStepRule("cycle-time")!;
    const [step] = rule.steps(rule.select(useWorkspaceStore.getState()));
    expect(step).toMatchObject({ id: "cycle-time-ageing" });
    expect(step.detail).toContain("85% of the work finished in the last 90 days took (8 days)");
    renderPage();
    expect(
      screen.getByText(/8 days \(6 finished in the last 90 days\); 1 item in progress is already/, {
        selector: "p",
      })
    ).toBeInTheDocument();
  });
});

describe("the pace of work in progress", () => {
  it("is read from the same period as the P85, on the page and by the agent", async () => {
    const started = at(4);
    useWorkspaceStore.setState({
      kanbanBoards: [],
      stories: [
        ...[2, 2, 3, 3, 3].map((took, i) => story(`new${i}`, took, 5 + i)),
        ...[20, 22, 24, 26, 28].map((took, i) => story(`old${i}`, took, 100 + i * 10)),
        {
          id: "wip",
          title: "wip",
          status: "in_progress",
          startedAt: started,
          statusHistory: [{ status: "in_progress", from: "todo", at: started }],
        },
      ],
    });
    type Paces = {
      ageing: { stagePace: { band: string; exit: { items: number; p85: number } } | null }[];
    };
    const paceOf = async (params?: Record<string, unknown>) =>
      (await agent<Paces>("tool.cycle_time.list_state", params)).ageing[0].stagePace;

    renderPage();
    // Day 5, when this quarter's work had moved on by day 3.
    expect(markdown()).toContain(
      "| 5 days | Yes | Behind: 85% had left In progress by day 3 | No, already past it |"
    );
    expect(await paceOf()).toMatchObject({ band: "behind", exit: { items: 5, p85: 3 } });

    pick("all");
    expect(markdown()).toContain(
      "| 5 days | No | Slower than half: 50% had left In progress by day 3 | 4 of 5 that got this old did |"
    );
    expect(await paceOf({ allTime: true })).toMatchObject({
      band: "slow",
      exit: { items: 10, p85: 26 },
    });
  });
});

describe("trendNeedsLongerPeriod", () => {
  it("is for a period too short, or one that leaves enough weeks out", () => {
    // 36 days always touch six ISO weeks; 35 can touch five.
    expect(trendNeedsLongerPeriod(35, 0)).toBe(true);
    expect(trendNeedsLongerPeriod(36, 5)).toBe(false);
    expect(trendNeedsLongerPeriod(90, 6)).toBe(true);
    expect(trendNeedsLongerPeriod("all", 2)).toBe(false);
  });
});

describe("the period control", () => {
  it("offers the usual periods and the team's own, shortest first", () => {
    expect(periodOptions(90)).toEqual([30, 90, 180, 365, "all"]);
    expect(periodOptions(45)).toEqual([30, 45, 90, 180, 365, "all"]);
    // The one on screen stays on offer, or the select would show another.
    expect(periodOptions(60, 45)).toEqual([30, 45, 60, 90, 180, 365, "all"]);
    expect(periodOptions(60, "all")).toEqual([30, 60, 90, 180, 365, "all"]);
    expect(periodRange(30, "2026-12-22")).toEqual({ from: "2026-11-23", to: "2026-12-22" });
    expect(periodRange("all", "2026-12-22")).toEqual({ to: "2026-12-22" });
  });

  it("moves every figure, the chips and the export, and says when it isn't the dashboard's", () => {
    renderPage();
    expect(note()).toHaveTextContent("The same 90 days as Team Dashboard.");
    expect(within(note() as HTMLElement).getByRole("link")).toHaveAttribute(
      "href",
      "/health-dashboard"
    );
    expect(markdown()).toContain("Items finished in the last 90 days (6 earlier items left out).");
    expect(markdown()).not.toContain("o3");

    pick("all");
    expect(p85Tile()).toBe("30");
    expect(note()).toHaveTextContent(
      "Team Dashboard reads the last 90 days, so its figures can differ."
    );
    expect(
      screen.getByRole("button", { name: "Sprint board stories, 6 finished" })
    ).toBeInTheDocument();
    expect(
      screen.getByText("85% of items finish within 30 days (12 finished).")
    ).toBeInTheDocument();
    expect(markdown()).toContain("Every finished item.");
    expect(markdown()).toContain("o3");
    const json = () => JSON.parse(screen.getByTestId("export-json").textContent!);
    expect(json().period).toEqual({ days: null, to: TODAY });

    pick("30");
    expect(
      screen.getByRole("button", { name: "Sprint board stories, 2 finished" })
    ).toBeInTheDocument();
    expect(json().period).toEqual({ days: 30, from: day(29), to: TODAY });
    expect(json().timeInStatus.items).toHaveLength(2);
    expect(
      screen.getByText(
        "Finish 1 more item to set a service-level expectation (it needs 5 in the last 30 days), or pick a longer period: 8 items finished before that."
      )
    ).toBeInTheDocument();
  });

  it("follows the dashboard's setting until a period is picked here", () => {
    renderPage();
    const set = (cycleWindowDays: number) =>
      act(() =>
        useWorkspaceStore.setState({
          healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays }],
        })
      );
    set(45);
    expect(period()).toHaveValue("45");
    expect(note()).toHaveTextContent("The same 45 days as Team Dashboard.");
    pick("180");
    set(60);
    expect(period()).toHaveValue("180");
    expect(note()).toHaveTextContent("Team Dashboard reads the last 60 days");
    // Picked while it was the team's own, and still shown once it isn't.
    pick("60");
    set(75);
    expect(period()).toHaveValue("60");
    expect(note()).toHaveTextContent("Team Dashboard reads the last 75 days");
  });

  it("counts work finished after midnight on a page left open", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      const evening = new Date(`${TODAY}T23:58:00`);
      vi.setSystemTime(evening);
      useWorkspaceStore.setState({ stories: [], kanbanBoards: [] });
      renderPage();
      vi.setSystemTime(new Date(evening.getTime() + 5 * 60_000));
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      act(() => useWorkspaceStore.setState({ stories: [...STORIES, story("late", 3, -1)] }));
      // n3 finished 89 days before yesterday: the window moved on past it.
      expect(
        screen.getByRole("button", { name: "Sprint board stories, 3 finished" })
      ).toBeInTheDocument();
      expect(markdown()).toContain("late");
      expect(markdown()).not.toContain("n3");
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for a longer period, not more weeks, when that is what the trend needs", () => {
    // One item a week for eight weeks: enough for a trend test, but not in 30 days.
    useWorkspaceStore.setState({
      stories: Array.from({ length: 8 }, (_, i) => story(`w${i}`, 2 + (i % 3), 1 + 7 * i)),
      kanbanBoards: [],
    });
    renderPage();
    const needs = () => document.querySelector('[data-field="trend-needs"]')?.textContent;
    expect(needs()).toBeUndefined();
    expect(screen.getByText(/Mann-Kendall/)).toBeInTheDocument();
    pick("30");
    expect(needs()).toBe(
      "A trend test needs 6 weeks with a finish, and this period has 5: pick a longer one."
    );
    // Two weeks of work in all: only waiting helps, whatever the period.
    act(() =>
      useWorkspaceStore.setState({
        stories: [1, 2, 3, 8, 9].map((ago) => story(`t${ago}`, 2, ago)),
      })
    );
    pick("90");
    expect(needs()).toBeUndefined();
    expect(
      screen.getByText(/^Wait for \d more weeks? with a finish to see a trend test\.$/)
    ).toBeInTheDocument();
  });

  it("keeps the page after a quiet quarter, and points to a longer period", () => {
    useWorkspaceStore.setState({
      stories: STORIES.slice(3),
      kanbanBoards: [board(CARDS.slice(3))],
    });
    renderPage();
    expect(screen.queryByText(/No finished work yet/)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Nothing with a start date finished in the last 90 days. Pick a longer period to read the 6 items finished before that."
      )
    ).toBeInTheDocument();
    pick("all");
    expect(p85Tile()).toBe("31");
  });

  it("reads a typed item by its finish, and keeps an older one in reach to edit", () => {
    useCycleTimeStore.setState({
      items: [
        { id: "t-new", name: "New one", startDate: day(5), endDate: day(4) },
        { id: "t-old", name: "Old one", startDate: day(205), endDate: day(200) },
      ],
    });
    renderPage();
    expect(screen.getByRole("button", { name: "Typed, 1 finished" })).toBeInTheDocument();
    expect(note()).toHaveTextContent(
      "The same 90 days as Team Dashboard, which leaves typed items out."
    );
    expect(screen.getAllByDisplayValue("Old one").length).toBeGreaterThan(0);
    const outside = "Finished outside this period, so not counted";
    // One per layout of the table (cards on a phone, rows on a desktop).
    const flags = screen.getAllByText(outside).length;
    expect(flags).toBe(screen.getAllByDisplayValue("Old one").length);
    pick("365");
    expect(screen.queryByText(outside)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Typed, 2 finished" })).toBeInTheDocument();
  });

  it("opens the example on its own days, whatever the team's window, and forgets its pick", () => {
    useWorkspaceStore.setState({
      stories: [],
      kanbanBoards: [],
      healthDashboards: [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 7 }],
    });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(period()).toHaveValue("90");
    expect(note()).toBeNull();
    pick("30");
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    act(() => useWorkspaceStore.setState({ stories: STORIES }));
    expect(period()).toHaveValue("7");
  });
});

describe("the sentence", () => {
  const none = cycleStats([]);
  const sle = { pct: 85, days: null };
  it("tells a quiet period from an empty history", () => {
    expect(cycleTimeVerdict(none, [], sle, { period: 90, earlier: 0 })).toBe(
      "No finished items yet."
    );
    expect(cycleTimeVerdict(none, [], sle, { period: 30, earlier: 1 })).toBe(
      "Nothing with a start date finished in the last 30 days. Pick a longer period to read the 1 item finished before that."
    );
  });

  it("offers a longer period only when it would be enough", () => {
    const rows = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        id: `r${i}`,
        title: `r${i}`,
        source: "story" as const,
        startedOn: day(5),
        doneOn: day(4),
        days: 2,
      }));
    const read = (n: number, earlier: number) =>
      cycleTimeVerdict(cycleStats(rows(n)), [], sle, { period: 90, earlier });
    const more = "to set a service-level expectation (it needs 5 in the last 90 days)";
    // Two now and one before: three in all, still short of five.
    expect(read(2, 1)).toBe(`Finish 3 more items ${more}.`);
    expect(read(2, 3)).toBe(
      `Finish 3 more items ${more}, or pick a longer period: 3 items finished before that.`
    );
    expect(read(2, 0)).toBe(`Finish 3 more items ${more}.`);
  });
});
