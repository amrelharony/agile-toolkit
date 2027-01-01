/**
 * What the Cumulative Flow page draws, whichever the source: the stages in
 * board order and the counts per stage per day, with the numbers read off
 * them (WIP, throughput, Little's Law, the measured cycle time). Pure, so
 * the page, its Markdown export, the tests and tool.cumulative_flow.*
 * (which builds the same pipeline from lib/flow on the server) agree.
 *
 * Board sources are computed live from the workspace through lib/flow:
 * storyItems / cardItems → dailyCounts, one point per calendar day (a
 * weekend is a flat stretch, not a gap). Typed snapshots are read as they
 * were typed: the first column waits, the last is done, the ones between
 * are work in progress.
 */

import {
  BOARD_WORKFLOW,
  SPRINT_WORKFLOW,
  cardItems,
  cycleSummary,
  dailyCounts,
  doneOf,
  finishedItems,
  littlesLaw,
  storyItems,
  wipOf,
  type CycleSummary,
  type FinishedItem,
  type FlowDay,
  type FlowItem,
  type FlowStage,
  type FlowWorkflow,
  type LittlesLaw,
} from "@/lib/flow";
import { enoughData } from "@/lib/analytics/min-sample";
import { fmt } from "@/lib/charts/chart-text";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { KanbanBoard, KanbanCard, Sprint, Story } from "@/lib/stores/workspace-types";
import type { CfdSource, DataEntry, StatusColumn } from "./types";

export interface CfdView {
  source: CfdSource;
  workflow: FlowWorkflow;
  /** One per day (board) or per snapshot (typed), oldest first. */
  days: FlowDay[];
  /** Board items placed from their stamps because their history wasn't kept. */
  approximate: number;
  /** The board's items finished in the range, with a cycle time (empty for typed). */
  finished: FinishedItem[];
  /** How many items the board has (0 for typed). */
  itemCount: number;
}

/** The days a sprint's chart covers: its start to today, or to its end once it's over. */
export function sprintRange(
  sprint: Pick<Sprint, "startDate" | "endDate">,
  today: string
): { from: string; to: string } | null {
  const start = isoDayNumber(sprint.startDate);
  const end = isoDayNumber(sprint.endDate);
  const now = isoDayNumber(today);
  if (start === null || now === null || now < start) return null;
  const to = end !== null && end >= start && end < now ? sprint.endDate : today;
  return { from: sprint.startDate, to };
}

/**
 * The last `days` days up to today, starting no earlier than the first
 * card came onto the board (so a new board isn't a long flat run of
 * zeros). Null without any card.
 */
export function flowRange(
  items: readonly FlowItem[],
  today: string,
  days: number
): { from: string; to: string } | null {
  const now = isoDayNumber(today);
  if (now === null) return null;
  let first: number | null = null;
  for (const item of items) {
    const n = isoDayNumber(item.arrivedOn);
    if (n !== null && (first === null || n < first)) first = n;
  }
  if (first === null) return null;
  const back = now - (Math.max(1, Math.floor(days)) - 1);
  // A card dated after today (another device's clock) still charts today.
  return { from: isoFromDayNumber(Math.min(now, Math.max(back, first))), to: today };
}

/** How many days a range covers, its first and last counted; 0 without one. */
export function rangeDays(range: { from: string; to: string } | null): number {
  const from = range && isoDayNumber(range.from);
  const to = range && isoDayNumber(range.to);
  return from === null || to === null || to < from ? 0 : to - from + 1;
}

/** Days since the first card came onto the Flow board, today counted; 0 without a card. */
export function boardDays(board: Pick<KanbanBoard, "cards"> | undefined, today: string): number {
  const items = cardItems((board?.cards ?? []) as KanbanCard[]);
  return rangeDays(flowRange(items, today, Number.MAX_SAFE_INTEGER));
}

function boardView(
  source: "sprint" | "flow",
  items: FlowItem[],
  range: { from: string; to: string } | null
): CfdView {
  const workflow = source === "sprint" ? SPRINT_WORKFLOW : BOARD_WORKFLOW;
  if (!range) {
    return { source, workflow, days: [], approximate: 0, finished: [], itemCount: items.length };
  }
  const counts = dailyCounts(items, workflow, range);
  return {
    source,
    workflow,
    days: counts.days,
    approximate: counts.approximate,
    finished: finishedItems(items, range),
    itemCount: items.length,
  };
}

/** The selected sprint's board (its stories, as lib/flow places them), from its start to today. */
export function sprintView(
  stories: readonly Story[],
  sprint: Pick<Sprint, "id" | "startDate" | "endDate"> | undefined,
  today: string,
  opts: { includeExamples?: boolean } = {}
): CfdView {
  const items = sprint
    ? storyItems(stories, { sprint, includeExamples: opts.includeExamples })
    : [];
  return boardView("sprint", items, sprint && items.length ? sprintRange(sprint, today) : null);
}

/** The Flow board's cards over the last `days` days. */
export function flowView(
  board: Pick<KanbanBoard, "cards"> | undefined,
  today: string,
  days: number
): CfdView {
  const items = cardItems((board?.cards ?? []) as KanbanCard[]);
  return boardView("flow", items, flowRange(items, today, days));
}

/**
 * The typed columns as a workflow: the first waits, the last is done, the
 * ones between are work in progress. With two columns nothing is in
 * progress, so WIP reads "—", not 0.
 */
export function typedWorkflow(columns: readonly StatusColumn[]): FlowWorkflow {
  const stages: FlowStage[] = columns.map((c, i) => ({
    id: c.id,
    label: c.name,
    kind: i === columns.length - 1 ? "done" : i === 0 ? "queue" : "active",
  }));
  // The source only matters to dailyCounts, which typed snapshots don't go through.
  return { source: "flow", stages };
}

/** The snapshots by date, every column counted (one added later reads 0 before it existed). */
export function typedView(
  columns: readonly StatusColumn[],
  entries: readonly DataEntry[]
): CfdView {
  const workflow = typedWorkflow(columns);
  const days = [...entries]
    .filter((e) => isoDayNumber(e.date) !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      date: e.date,
      counts: Object.fromEntries(columns.map((c) => [c.id, e.counts[c.id] ?? 0])),
    }));
  return { source: "typed", workflow, days, approximate: 0, finished: [], itemCount: 0 };
}

/** A day of the chart with the totals read off it. */
export interface DayTotals {
  date: string;
  total: number;
  /** Null when the workflow has no in-progress stage. */
  wip: number | null;
  done: number;
}

export function dayTotals(day: FlowDay, workflow: FlowWorkflow): DayTotals {
  const total = workflow.stages.reduce((sum, s) => sum + (day.counts[s.id] ?? 0), 0);
  const active = workflow.stages.some((s) => s.kind === "active");
  return {
    date: day.date,
    total,
    wip: active ? wipOf(day, workflow) : null,
    done: doneOf(day, workflow),
  };
}

/** A fall in Done between two snapshots: Done is a running total, so it shouldn't. */
export interface DoneDrop {
  date: string;
  from: number;
  to: number;
}

export interface CfdMetrics {
  latest: DayTotals | null;
  /** WIP per point, for the control chart; empty without an in-progress stage. */
  wipSeries: { date: string; value: number }[];
  /** Points the chart has: days for a board, snapshots when typed. */
  points: number;
  /** Whether there are enough points to quote throughput and lead time (MIN_SAMPLE.average). */
  enough: boolean;
  /**
   * Little's Law over the points, by elapsed days, its lead time counted
   * like a cycle time (see `sameDayLeadTime`): null below the sample
   * floor, or when nothing was finished in the range.
   */
  littles: LittlesLaw | null;
  /** Items finished per elapsed day; 0 when enough points but nothing finished; null below the floor. */
  throughputPerDay: number | null;
  /** The measured cycle time of the board's finished items (board sources), for a cross-check. */
  measured: CycleSummary | null;
  doneDrops: DoneDrop[];
}

/**
 * Little's Law with its lead time on the toolkit's day rule (lib/flow
 * cycleDays: start and finish both counted, a same-day item is 1). WIP is
 * counted at the end of each day (or when a snapshot was typed), so an
 * item started on day s and done on day d is in it d − s times, one short
 * of its d − s + 1 days: avg WIP ÷ throughput reads a day under the
 * measured cycle time shown beside it ("≈ 0 days" for same-day work). One
 * day added puts the two on the same rule. tool.cumulative_flow.* adds it
 * the same way.
 */
export function sameDayLeadTime(law: LittlesLaw): LittlesLaw {
  return { ...law, leadTimeDays: law.leadTimeDays + 1 };
}

/**
 * What the Little's Law lead time is made of, the added day included:
 * "3 in progress on average ÷ (1 finished in 29 days), + 1 day: a same-day
 * item counts as 1". The finished count, not a rounded rate: 1 in 29 days
 * read "0.03 a day", and 3 ÷ 0.03 + 1 is 101, not the 88 shown.
 */
export function littlesLawWorking(law: LittlesLaw): string {
  const finished = Math.round(law.throughputPerDay * law.days);
  return `${fmt(law.avgWip, 2)} in progress on average ÷ (${finished} finished in ${daysText(
    law.days
  )}), + 1 day: a same-day item counts as 1`;
}

/** A positive throughput must not look like a stalled workflow. */
export function throughputText(n: number): string {
  return n > 0 && n < 0.01 ? String(Number(n.toPrecision(3))) : fmt(n, 2);
}

/** "1 day", "4.5 days": the word that goes with the number as shown. */
export function daysText(n: number): string {
  const shown = fmt(n);
  return `${shown} ${shown === "1" ? "day" : "days"}`;
}

export function cfdMetrics(view: CfdView): CfdMetrics {
  const totals = view.days.map((d) => dayTotals(d, view.workflow));
  const latest = totals[totals.length - 1] ?? null;
  const hasWip = view.workflow.stages.some((s) => s.kind === "active");
  const wipSeries = hasWip ? totals.map((t) => ({ date: t.date, value: t.wip ?? 0 })) : [];
  const points = totals.length;
  const enough = enoughData(points, "average");
  const law = enough
    ? littlesLaw(totals.map((t) => ({ date: t.date, wip: t.wip ?? 0, done: t.done })))
    : null;
  // Little's Law needs work in progress to say anything about lead time.
  const littles = law && hasWip ? sameDayLeadTime(law) : null;
  const doneDrops: DoneDrop[] = [];
  for (let i = 1; i < totals.length; i++) {
    if (totals[i].done < totals[i - 1].done) {
      doneDrops.push({ date: totals[i].date, from: totals[i - 1].done, to: totals[i].done });
    }
  }
  return {
    latest,
    wipSeries,
    points,
    enough,
    littles,
    throughputPerDay: law ? law.throughputPerDay : enough && points >= 2 ? 0 : null,
    measured: view.source === "typed" ? null : cycleSummary(view.finished.map((f) => f.days)),
    doneDrops,
  };
}

/**
 * The Flow board's WIP limit for the in-progress stages together: the sum
 * of their columns' limits, only when every one has a limit (0 means none).
 * The Sprint board shares the Flow board's limits (kanban/sprint-view
 * SPRINT_COLUMNS wipKey), In progress and Review alike.
 */
export function boardWipLimit(board: Pick<KanbanBoard, "wipLimits"> | undefined): number | null {
  const limits = board?.wipLimits;
  if (!limits) return null;
  const active = [limits.in_progress, limits.review];
  return active.every((n) => typeof n === "number" && n > 0)
    ? active.reduce((a, b) => a + b, 0)
    : null;
}

/** Which source to open on: the sprint's stories, else the Flow board's cards, else typed snapshots. */
export function autoSource(has: {
  sprint: boolean;
  flow: boolean;
  typed: boolean;
}): CfdSource | null {
  if (has.sprint) return "sprint";
  if (has.flow) return "flow";
  if (has.typed) return "typed";
  return null;
}
