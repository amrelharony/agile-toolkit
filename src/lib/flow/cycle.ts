/**
 * Cycle time: how long finished work took, and how old the work still in
 * progress is. One day convention for every tool and agent action: whole
 * local calendar days with the start day and the finish day both counted,
 * so an item started and finished on the same day took 1 day, not a made-up
 * 0. The Flow board (lib/kanban/flow cycleStats), Cycle Time, the Team
 * Dashboard and DORA lead time all count this way.
 *
 * One period too: how long work takes *now* is read from the items finished
 * in the last CYCLE_WINDOW_DAYS days, or the days the team set on the Team
 * Dashboard (lib/health-dashboard/settings cycleWindowDaysOf). A year of
 * history gives another P85 than the last quarter, so the tools that quote
 * the team's P85 take `cycleWindow` and say its days.
 */

import { percentile } from "@/lib/sprints/metrics";
import { localDay } from "@/lib/sprints/series";
import { addDays, dayNumber } from "./days";
import { stageKind, stageOf, workflowOf } from "./workflows";
import type { FlowItem } from "./types";

/**
 * Whole local calendar days from `start` to `end`, both counted: a same-day
 * item is 1. Null when either is missing or not a date, or `end` comes
 * before `start`. Days are local because stamps are UTC timestamps: an
 * evening's finish east of UTC would otherwise land on the next day.
 */
export function cycleDays(
  start: string | null | undefined,
  end: string | null | undefined
): number | null {
  const a = dayNumber(start);
  const b = dayNumber(end);
  if (a === null || b === null || b < a) return null;
  return b - a + 1;
}

/** The days of finished work a team's current cycle time reads, unless it set its own. */
export const CYCLE_WINDOW_DAYS = 90;

/** Local days, both included; an end left out is open. */
export interface DayRange {
  from?: string;
  to?: string;
}

/** The last `days` local days, `today` included. */
export function cycleWindow(
  today: string,
  days: number = CYCLE_WINDOW_DAYS
): { from: string; to: string } {
  return { from: addDays(today, -(days - 1)) ?? today, to: today };
}

/** "the last 90 days", for the sentence that quotes a windowed number. */
export const lastDaysText = (days: number): string =>
  days === 1 ? "the last day" : `the last ${days} days`;

/** Whether a stamp's local day falls in `range`; a missing day is in no range. */
export function inDayRange(value: string | null | undefined, range: DayRange): boolean {
  const day = dayNumber(value);
  if (day === null) return false;
  const from = range.from ? dayNumber(range.from) : null;
  const to = range.to ? dayNumber(range.to) : null;
  return (from === null || day >= from) && (to === null || day <= to);
}

/** A finished item with its cycle time. "typed" is Cycle Time's own typed item. */
export interface FinishedItem {
  id: string;
  title: string;
  kind: "story" | "card" | "typed";
  /** Local "YYYY-MM-DD". */
  startedOn: string;
  /** Local "YYYY-MM-DD". */
  doneOn: string;
  /** `cycleDays(startedOn, doneOn)`. */
  days: number;
}

/**
 * The items finished (in done, with a done day) that have a start too,
 * oldest finish first, optionally only those done from `range.from` to
 * `range.to` (both included). An item without a start, such as a card
 * dropped straight into Done, has no cycle time rather than a made-up one;
 * it still counts as throughput (pass the FlowItems to ./throughput).
 */
export function finishedItems(items: readonly FlowItem[], range: DayRange = {}): FinishedItem[] {
  const out: FinishedItem[] = [];
  for (const item of items) {
    const days = cycleDays(item.startedOn, item.doneOn);
    if (days === null || !item.startedOn || !item.doneOn) continue;
    if (!inDayRange(item.doneOn, range)) continue;
    out.push({
      id: item.id,
      title: item.title,
      kind: item.kind,
      startedOn: localDay(item.startedOn) as string,
      doneOn: localDay(item.doneOn) as string,
      days,
    });
  }
  // Stable: items done on the same day keep the order they came in.
  return out.sort((a, b) => (a.doneOn < b.doneOn ? -1 : a.doneOn > b.doneOn ? 1 : 0));
}

/**
 * Cycle-time statistics over some days. The values are raw: callers quote
 * the average from MIN_SAMPLE.average items and the median, percentiles and
 * spread from MIN_SAMPLE.distribution (lib/analytics/min-sample), showing
 * NotEnoughData below that, as lib/kanban/flow CycleStats documents.
 */
export interface CycleSummary {
  count: number;
  /** Mean days; null without any. */
  average: number | null;
  /** 50% finished within this many days (nearest rank, like the percentiles). */
  median: number | null;
  /** 85% finished within this many days: the usual service-level expectation. */
  p85: number | null;
  p95: number | null;
  /** Population standard deviation in days. */
  spread: number | null;
}

/**
 * Count, mean, nearest-rank percentiles (the shared lib/sprints/metrics
 * `percentile`, so the page and the agent agree to the day) and the
 * population spread of `days`. Values that aren't finite numbers are left out.
 */
export function cycleSummary(days: readonly number[]): CycleSummary {
  const xs = days.filter((d) => Number.isFinite(d));
  const count = xs.length;
  if (count === 0) {
    return { count, average: null, median: null, p85: null, p95: null, spread: null };
  }
  const average = xs.reduce((a, b) => a + b, 0) / count;
  const variance = xs.reduce((sum, d) => sum + (d - average) ** 2, 0) / count;
  return {
    count,
    average,
    median: percentile(xs, 50),
    p85: percentile(xs, 85),
    p95: percentile(xs, 95),
    spread: Math.sqrt(variance),
  };
}

/** An item in progress and how long it has been worked on. */
export interface AgeingItem {
  id: string;
  title: string;
  kind: "story" | "card";
  stage: string;
  /** Only a known start can be compared to a cycle-time percentile. */
  startedOn: string | null;
  ageDays: number | null;
  /** Supporting evidence when the actual start is unavailable. Never a measured age. */
  evidence?: {
    basis: "observed" | "arrival" | "missing";
    date: string | null;
    days: number | null;
  };
  /** Older than the finished items' P85; null without a P85 to compare with. */
  overP85: boolean | null;
  blocked: boolean;
  owner?: string;
}

/** A first observation establishes a lower bound while work stays active.
 * A queue or completed interval breaks that chain, including reopened work.
 */
function workDates(
  item: FlowItem,
  today: string
): Pick<AgeingItem, "startedOn" | "ageDays" | "evidence"> {
  const stamp = localDay(item.startedOn);
  if (stamp) return { startedOn: stamp, ageDays: cycleDays(stamp, today) ?? 1 };
  const workflow = workflowOf(item);
  let observed: string | null = null;
  let transition: string | null = null;
  for (const m of item.moves) {
    const date = localDay(m.at);
    if (stageOf(workflow, m.to)?.kind !== "active") {
      observed = transition = null;
      continue;
    }
    if (!date || date > today) continue;
    const from = m.from && stageOf(workflow, m.from)?.kind;
    if (from === "queue" || from === "done") {
      observed = null;
      transition = m.seen ? null : date;
    }
    observed ??= date;
  }
  const startedOn = transition;
  if (startedOn) return { startedOn, ageDays: cycleDays(startedOn, today) ?? 1 };
  const arrival = localDay(item.arrivedOn);
  const date = observed ?? (arrival && arrival <= today ? arrival : null);
  return {
    startedOn: null,
    ageDays: null,
    evidence: {
      basis: observed ? "observed" : date ? "arrival" : "missing",
      date,
      days: date ? cycleDays(date, today) : null,
    },
  };
}
export function ageText(a: Pick<AgeingItem, "ageDays" | "evidence">): string {
  const days = (n: number) => (n === 1 ? "1 day" : String(n) + " days");
  if (a.ageDays !== null) return days(a.ageDays);
  const proof = a.evidence;
  if (proof?.days && proof.basis === "observed")
    return "At least " + days(proof.days) + " observed. Start unknown";
  if (proof?.days && proof.basis === "arrival")
    return "Age unknown. Arrived " + proof.date + " (" + days(proof.days) + " including today)";
  return "Age unknown. No verified start";
}

/** Oldest verified work first, then active items with unknown starts. */
export function ageingWip(
  items: readonly FlowItem[],
  today: string,
  p85: number | null
): AgeingItem[] {
  if (dayNumber(today) === null) return [];
  const limit = p85 !== null && Number.isFinite(p85) ? p85 : null;
  const out: AgeingItem[] = [];
  for (const item of items) {
    if (stageKind(item) !== "active" || item.leftOn) continue;
    const dates = workDates(item, today);
    out.push({
      id: item.id,
      title: item.title,
      kind: item.kind,
      stage: item.stage,
      ...dates,
      overP85: limit === null || dates.ageDays === null ? null : dates.ageDays > limit,
      blocked: item.blocked,
      ...(item.owner ? { owner: item.owner } : {}),
    });
  }
  return out.sort((a, b) => (b.ageDays ?? 0) - (a.ageDays ?? 0));
}
