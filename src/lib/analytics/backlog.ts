/**
 * A backlog of dated items that get fixed (vulnerabilities, accessibility
 * issues), read three ways. The tools that keep one share these:
 *
 *   - fixTime: how long a fix takes, counting the ones still open. An average
 *     over closed items alone leaves out the slowest, the ones nobody has
 *     fixed yet, so it looks best when the old ones are ignored. This is the
 *     Kaplan-Meier median: an open item counts as "not fixed by day n" for as
 *     long as it has been open;
 *   - recentFlow: what came in and what was fixed lately, which says whether
 *     the pile grows. A trend test on the number open can't: each day's pile
 *     is mostly the day before's, so its points aren't separate observations;
 *   - openOverTime: how many were open, at even steps.
 *
 * Days are local calendar days; the day found is day 0.
 */

import { enoughData } from "@/lib/analytics/min-sample";
import { addDays, dayNumber } from "@/lib/flow/days";

export interface BacklogItem {
  status: string;
  openedAt: string;
  /** A reopened item may keep an old one, so the status says whether it is fixed. */
  resolvedAt?: string;
}

/** Status, not the date, says an item is closed: a reopened one may keep an old date. */
export const isResolved = (i: Pick<BacklogItem, "status">): boolean => i.status === "resolved";

/** Days from the day found to the fix, or to today. 0 when a date can't be read. */
export function ageDays(i: BacklogItem, today: string): number {
  const from = dayNumber(i.openedAt);
  const to = dayNumber(isResolved(i) && i.resolvedAt ? i.resolvedAt : today);
  return from === null || to === null ? 0 : Math.max(0, to - from);
}

export interface FixTime {
  /** Items read, and how many of them are fixed. */
  read: number;
  fixed: number;
  /** Half are fixed within this many days; null below 5 read, or while over half may still be open. */
  medianDays: number | null;
}

export function fixTime(items: readonly BacklogItem[], today: string): FixTime {
  const times = items
    .filter((i) => dayNumber(i.openedAt) !== null)
    .map((i) => ({ days: ageDays(i, today), fixed: isResolved(i) }))
    .sort((a, b) => a.days - b.days);
  const fixed = times.filter((t) => t.fixed).length;
  let medianDays: number | null = null;
  if (enoughData(times.length, "distribution")) {
    let open = 1;
    for (let i = 0; i < times.length && medianDays === null; ) {
      const day = times[i].days;
      const atRisk = times.length - i;
      let fixes = 0;
      while (i < times.length && times[i].days === day) if (times[i++].fixed) fixes++;
      open *= 1 - fixes / atRisk;
      // A hair of slack: 1/2 reached through thirds and quarters is still half.
      if (open <= 0.5 + 1e-9) medianDays = day;
    }
  }
  return { read: times.length, fixed, medianDays };
}

/** The days the in-and-out count reads. */
export const RECENT_DAYS = 28;

export interface RecentFlow {
  found: number;
  fixed: number;
}

/** Found and fixed in the last RECENT_DAYS days, today included. */
export function recentFlow(items: readonly BacklogItem[], today: string): RecentFlow {
  const now = dayNumber(today);
  const recent = (day: string | undefined) => {
    const n = dayNumber(day);
    return n !== null && now !== null && n <= now && n > now - RECENT_DAYS;
  };
  return {
    found: items.filter((i) => recent(i.openedAt)).length,
    fixed: items.filter((i) => isResolved(i) && recent(i.resolvedAt)).length,
  };
}

/** "In the last 4 weeks 6 came in and 2 were fixed, so the pile is growing."; "" with neither. */
export function recentFlowText({ found, fixed }: RecentFlow): string {
  if (found === 0 && fixed === 0) return "";
  const way =
    found > fixed ? "the pile is growing" : found < fixed ? "the pile is shrinking" : "it is level";
  return `In the last ${RECENT_DAYS / 7} weeks ${found} came in and ${fixed} ${fixed === 1 ? "was" : "were"} fixed, so ${way}.`;
}

export type OpenRow<L extends string> = { date: string; total: number } & Record<L, number>;

/** Longer histories are read once a week, so the chart stays readable. */
const DAILY_UP_TO = 42;
/** The chart's reach, in days (two years). */
const CHART_DAYS = 728;

/**
 * Items open at the end of each day, or of each week over a longer history,
 * up to today, by level. The steps are even: with one point per change, a
 * quiet month is as wide as a busy day.
 */
export function openOverTime<L extends string>(
  items: readonly (BacklogItem & { severity: L })[],
  today: string,
  levels: readonly L[]
): OpenRow<L>[] {
  const end = dayNumber(today);
  const counted = items.filter((i) => dayNumber(i.openedAt) !== null);
  if (end === null || counted.length === 0) return [];
  const first = Math.min(end, ...counted.map((i) => dayNumber(i.openedAt) as number));
  const span = Math.min(CHART_DAYS, end - first);
  const step = span > DAILY_UP_TO ? 7 : 1;
  const out: OpenRow<L>[] = [];
  for (let back = Math.ceil(span / step) * step; back >= 0; back -= step) {
    const n = end - back;
    const open = counted.filter((i) => {
      const closed = isResolved(i) ? dayNumber(i.resolvedAt) : null;
      return (dayNumber(i.openedAt) as number) <= n && (closed === null || closed > n);
    });
    out.push({
      ...Object.fromEntries(levels.map((l) => [l, open.filter((i) => i.severity === l).length])),
      date: addDays(today, -back) as string,
      total: open.length,
    } as OpenRow<L>);
  }
  return out;
}
