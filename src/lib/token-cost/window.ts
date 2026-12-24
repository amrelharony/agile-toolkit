/**
 * The days the Token-Cost Tracker looks at: the last 30 for the totals and the
 * projection, the last 7 for what spend is like now. Local calendar days, today
 * included, so an entry dated in the future never counts. The page and the
 * agent's list_state share these rules.
 *
 * Pure: no store and no browser.
 */

import { formatCostUsd } from "@/lib/llm/pricing";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";
import { isCostUnknown, RUN_PREFIX } from "./spend";

export const WINDOW_DAYS = 30;
const RECENT_DAYS = 7;
/** Spend on fewer days than this doesn't make a daily rate. */
const RECENT_MIN_DAYS = 4;
/** Spend on fewer days than this can be a few invoices, not daily use. */
const DAILY_MIN_DAYS = 3;
/** How far back to look for last month's bill: months aren't equally long. */
const MONTH_AGO_DAYS = 35;

/** The first of the last `days` days. */
export function windowStart(days: number, today: string = todayLocalISO()): string {
  return isoFromDayNumber((isoDayNumber(today) ?? 0) - days + 1);
}

/** The rows of the last `days` days. */
export function rowsInWindow(
  rows: readonly TokenSpend[],
  days: number,
  today: string = todayLocalISO()
): TokenSpend[] {
  const from = windowStart(days, today);
  return rows.filter((x) => x.date >= from && x.date <= today);
}

/** What these rows cost together. */
const costOf = (rows: readonly TokenSpend[]) =>
  rows.reduce((sum, x) => sum + (Number.isFinite(x.costUsd) ? x.costUsd : 0), 0);

/** Spend counts from a tenth of what it is held against; below that it's noise. */
const isRealSpend = (cost: number, against: number) => cost > 0 && cost * 10 >= against;

/** What each day came to, oldest first. A run of unknown cost doesn't make a day. */
function costPerDay(rows: readonly TokenSpend[]): { day: number; cost: number }[] {
  const byDay = new Map<number, number>();
  for (const x of rows) {
    const day = isoDayNumber(x.date);
    if (day === null || isCostUnknown(x) || !Number.isFinite(x.costUsd)) continue;
    byDay.set(day, (byDay.get(day) ?? 0) + x.costUsd);
  }
  return Array.from(byDay, ([day, cost]) => ({ day, cost })).sort((a, b) => a.day - b.day);
}

/**
 * The first of the last 30 days that counts toward the average day, or null
 * when none of them has a known cost: the day today's use began, or the first
 * of the 30 when it began before them. Days from before there was any use hide
 * an overrun, and without the days between two invoices, one $600 invoice a
 * month is $600 a day.
 *
 * Daily use has real spend on at least 3 days, and on at least half of all days,
 * from its first day on, without a week off between them. The day it began, in a
 * new log or again after a pilot or a pause, counts when next to nothing was
 * spent before it: in the rest of the 30 days, or in the week before it when that
 * is longer, because a weekend off isn't a pause. One dear day among small runs
 * isn't the start of anything: the dearest since is left out of that comparison,
 * and when it cost more than ten times the others, it's an invoice and not use.
 * Nor are a few days that came like that a month ago too, such as three invoices
 * in a row, until there are more of them than there were then.
 *
 * Any other spend, like an invoice now and then, began before the 30 days when
 * the 30 before them cost at least a tenth of what these did. If not, the log is
 * new and began with its first entry. One or two days of next to nothing ahead
 * of the rest were tests, and aren't that first entry.
 */
export function firstDayCounted(
  rows: readonly TokenSpend[],
  today: string = todayLocalISO()
): string | null {
  const end = (isoDayNumber(today) ?? 0) + 1;
  const start = end - WINDOW_DAYS;
  const all = costPerDay(rowsInWindow(rows, 2 * WINDOW_DAYS, today));
  const days = all.filter((d) => d.day >= start);
  if (days.length === 0) return null;
  const spent = (from: number, to: number) =>
    all.reduce((sum, d) => (d.day >= from && d.day < to ? sum + d.cost : sum), 0);
  const realSince = (from: number) =>
    days.filter((d) => d.day >= from && isRealSpend(d.cost, spent(from, end) / (end - from)));

  const began = days.find(({ day }) => {
    const real = realSince(day);
    const weekOff = real.some((d, i) => i > 0 && d.day - real[i - 1].day > RECENT_DAYS);
    return (
      real[0]?.day === day &&
      real.length >= DAILY_MIN_DAYS &&
      real.length * 2 >= end - day &&
      !weekOff
    );
  })?.day;
  if (began !== undefined) {
    const costs = realSince(began).map((d) => d.cost);
    const dearest = Math.max(...costs);
    const others = costs.reduce((sum, cost) => sum + cost, -dearest) / (costs.length - 1);
    const from = Math.min(start, began - RECENT_DAYS);
    const before = spent(from, began) / (began - from);
    const since = (spent(began, end) - dearest) / (end - began);
    const monthAgo = began - MONTH_AGO_DAYS;
    const then = spent(monthAgo, began);
    const realThen = (cost: number) => isRealSpend(cost, then / MONTH_AGO_DAYS);
    const daysThen = all.filter((d) => d.day >= monthAgo && d.day < began && realThen(d.cost));
    const monthly =
      costs.length <= daysThen.length &&
      daysThen.length <= RECENT_DAYS &&
      then * 2 >= spent(began, end) &&
      // Not the last days of a daily use that stopped then.
      !realThen(spent(monthAgo - RECENT_DAYS, monthAgo) / RECENT_DAYS);
    if (isRealSpend(others, dearest) && !isRealSpend(before, since) && !monthly) {
      return isoFromDayNumber(began);
    }
  }
  if (isRealSpend(spent(start - WINDOW_DAYS, start), spent(start, end))) {
    return isoFromDayNumber(start);
  }
  // By size, whatever the sign: a refund isn't next to nothing.
  const perDay = spent(days[0].day, end) / (end - days[0].day);
  const tests = days.findIndex((d) => Math.abs(d.cost) * 10 >= perDay);
  return isoFromDayNumber(days[tests < DAILY_MIN_DAYS ? tests : 0].day);
}

export interface Projection {
  /** What the last 30 days cost. */
  spentUsd: number;
  /** The days up to today that the average is over; 0 without a known cost. */
  daysCounted: number;
  /** The average day times 30: the page's "Projected next 30d". */
  projectedUsd: number;
}

export function projectSpend(
  rows: readonly TokenSpend[],
  today: string = todayLocalISO()
): Projection {
  const spentUsd = costOf(rowsInWindow(rows, WINDOW_DAYS, today));
  const first = firstDayCounted(rows, today);
  if (first === null) return { spentUsd, daysCounted: 0, projectedUsd: spentUsd };
  const daysCounted = isoDayNumber(today)! - isoDayNumber(first)! + 1;
  // Only what those days cost: a pilot before them is spent, but isn't their rate.
  const counted = costOf(rowsInWindow(rows, daysCounted, today));
  return { spentUsd, daysCounted, projectedUsd: (counted / daysCounted) * WINDOW_DAYS };
}

/**
 * How many days hold nearly all the spend when the projection of a new log
 * rests on fewer than three of them, and null when it rests on more, on all 30
 * days, or on nothing spent. One or two can be a bill and not daily use: a $600
 * invoice typed the day it came is $600 that month, and $18,000 times 30. The
 * run panel's own rows are surely use. For typed ones nothing in the log tells
 * the two apart yet, so whoever shows the projection says both (earlyPaceText).
 */
export function fewDaysWithSpend(
  rows: readonly TokenSpend[],
  today: string = todayLocalISO()
): number | null {
  const first = firstDayCounted(rows, today);
  if (first === null || first <= windowStart(WINDOW_DAYS, today)) return null;
  const daysCounted = isoDayNumber(today)! - isoDayNumber(first)! + 1;
  const counted = rowsInWindow(rows, daysCounted, today);
  const runs = costOf(counted.filter((x) => x.feature.startsWith(RUN_PREFIX)));
  if (runs * 2 > costOf(counted)) return null;
  const days = costPerDay(counted);
  const perDay = days.reduce((sum, d) => sum + d.cost, 0) / daysCounted;
  const real = days.filter((d) => isRealSpend(d.cost, perDay)).length;
  return real > 0 && real < DAILY_MIN_DAYS ? real : null;
}

/**
 * What the last 7 days cost per day, or null when that isn't a rate: the days
 * the projection counts start among them, so it already is about them, or fewer
 * than 4 of them have spend, as with a weekly or a monthly invoice. A day has
 * spend when it holds at least a tenth of the week's average day: a few cents
 * of AI runs around a $600 invoice don't make that a daily rate either.
 */
export function recentDailySpend(
  rows: readonly TokenSpend[],
  today: string = todayLocalISO()
): number | null {
  const first = firstDayCounted(rows, today);
  if (first === null || first >= windowStart(RECENT_DAYS, today)) return null;
  const week = rowsInWindow(rows, RECENT_DAYS, today);
  const perDay = costOf(week) / RECENT_DAYS;
  if (perDay <= 0) return null;
  const byDay = new Map<string, number>();
  for (const x of week) byDay.set(x.date, (byDay.get(x.date) ?? 0) + costOf([x]));
  const daysWithSpend = Array.from(byDay.values()).filter((cost) => isRealSpend(cost, perDay));
  return daysWithSpend.length < RECENT_MIN_DAYS ? null : perDay;
}

/**
 * True when the projection is over the budget by a cent or more. The page shows
 * cents, and 500 ÷ 30 × 30 comes out a hair above 500: a month that costs what
 * the budget allows isn't over it.
 */
export function isOverBudget(projectedUsd: number, monthlyBudgetUsd: number): boolean {
  return Math.round(projectedUsd * 100) > Math.round(monthlyBudgetUsd * 100);
}

/**
 * What stands in for "exceeds the budget" while one or two days are all there is
 * to go by (fewDaysWithSpend): the month at their pace, and the month if they
 * were its bill. When even that is over the budget, only that is said.
 */
export function earlyPaceText(
  { spentUsd, projectedUsd, daysCounted }: Projection,
  daysWithSpend: number,
  monthlyBudgetUsd: number
): string {
  const spent = formatCostUsd(spentUsd);
  const budget = formatCostUsd(monthlyBudgetUsd);
  if (isOverBudget(spentUsd, monthlyBudgetUsd)) {
    return `The last ${WINDOW_DAYS} days cost ${spent}, over the ${budget} monthly budget.`;
  }
  const pace = daysCounted === 1 ? "today" : `the last ${daysCounted}`;
  const bill =
    daysWithSpend === 1
      ? "That pace comes mostly from 1 day, though: if that was a monthly bill"
      : `That pace comes mostly from ${daysWithSpend} days, though: if those were monthly bills`;
  return `If the next ${WINDOW_DAYS} days go like ${pace}, they cost ${formatCostUsd(projectedUsd)}, over the ${budget} budget. ${bill}, the month has cost ${spent} so far.`;
}

/**
 * Last week's spend beside the budget's share of a day, as a fact and not as a
 * second forecast: one $300 batch in a week says little about the month.
 */
export function recentSpendText(perDay: number, monthlyBudgetUsd: number): string {
  const allowedPerDay = monthlyBudgetUsd / WINDOW_DAYS;
  const spent = formatCostUsd(perDay);
  const allowed = formatCostUsd(allowedPerDay);
  // Two amounts that read the same aren't more than each other.
  return perDay > allowedPerDay && spent !== allowed
    ? `Last 7 days: ${spent} a day, more than the ${allowed} a day your budget allows.`
    : `Last 7 days: ${spent} a day. Your budget allows ${allowed} a day.`;
}
