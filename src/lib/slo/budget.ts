/**
 * SLO error budgets over a rolling window of whole days: how much of the
 * budget is used, how fast it is going, and when it runs out or comes back.
 * The SLO Builder page and tool.slo_builder read the same numbers here.
 *
 * - The budget is the window's minutes × (1 − target).
 * - What is used is the error minutes logged in the window's days, today
 *   included. Old errors leave as the window rolls, so budget comes back.
 * - The burn rate is how fast the budget is going against the pace that
 *   would use exactly all of it in one window: 1× lasts the window, 2× half
 *   of it (Google's SRE Workbook, "Alerting on SLOs"). It is read over days,
 *   because errors are logged by day: this can't stand in for the workbook's
 *   1-hour and 6-hour paging alerts.
 * - A day with nothing logged counts as a day without errors.
 *
 * The outlook steps the window forward a day at a time, adding a pace of new
 * errors and dropping the old ones that leave. It replaces a forecast that
 * read each logged incident as one day's errors, so four 4-minute incidents
 * in three weeks were projected as 4 minutes every day.
 *
 * Pure and server-safe.
 */

import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { enoughData } from "@/lib/analytics/min-sample";
import { mannKendall } from "@/lib/analytics/trend-test";
import type { SloBurn, SloDefinition } from "@/lib/stores/workspace-types";

/** The recent stretch a burn rate is read over, in days (a shorter window reads all of it). */
export const RECENT_DAYS = 7;
export const MINUTES_IN_DAY = 24 * 60;
export function fitsDailyBudget(
  burn: Pick<SloBurn, "date" | "sloId" | "errorMinutes">,
  burns: readonly SloBurn[]
) {
  let total = burn.errorMinutes;
  if (!Number.isFinite(total) || total < 0 || total > MINUTES_IN_DAY) return false;
  for (const entry of burns) {
    if (
      entry.sloId === burn.sloId &&
      entry.date.slice(0, 10) === burn.date.slice(0, 10) &&
      entry.errorMinutes > 0
    )
      total += entry.errorMinutes;
  }
  return total <= MINUTES_IN_DAY + 1e-9;
}
/**
 * The share of a budget, in %, from which one incident is worth a review of
 * its own, whatever the pace: Google's error budget policy asks for one when
 * a single incident takes more than 20% of it
 * (sre.google/workbook/error-budget-policy).
 */
export const BIG_INCIDENT_PCT = 20;
/** The most days the budget chart goes back. */
export const HISTORY_DAYS_MAX = 90;
/** The most weeks the weekly trend reads. */
const TREND_WEEKS_MAX = 26;
/**
 * The longest window, ten years. The outlook steps through it day by day: a
 * window of 99,999,999 days froze the page, and then ran past the last date
 * there is and took the page down.
 */
export const WINDOW_DAYS_MAX = 3650;

type SloTerms = Pick<SloDefinition, "target" | "windowDays">;

/** The window in whole days, up to WINDOW_DAYS_MAX; 0 when the stored value isn't usable. */
export function windowOf(slo: Pick<SloTerms, "windowDays">): number {
  return Number.isFinite(slo.windowDays) && slo.windowDays >= 1
    ? Math.min(WINDOW_DAYS_MAX, Math.floor(slo.windowDays))
    : 0;
}

/** The error minutes the target allows in one window: 99.9% over 30 days is 43.2. */
export function budgetMinutes(slo: SloTerms): number {
  if (!Number.isFinite(slo.target)) return 0;
  const target = Math.max(0, Math.min(1, slo.target));
  return windowOf(slo) * 24 * 60 * (1 - target);
}

/** Used up, allowing for float noise: 43.2 logged against 43.20000000000004 is all of it. */
const usedUp = (used: number, budget: number) => used >= budget * (1 - 1e-9);

/**
 * Error minutes by day number, up to today. One dated tomorrow counts as
 * today's (another time zone's "today"); later dates are typos and left out.
 */
function minutesByDay(
  sloId: string,
  burns: readonly SloBurn[],
  today: number,
  excess?: Set<number>
) {
  const days = new Map<number, number>();
  for (const b of burns) {
    if (b.sloId !== sloId || !(b.errorMinutes > 0) || !Number.isFinite(b.errorMinutes)) continue;
    const day = isoDayNumber(b.date?.slice(0, 10));
    if (day === null || day > today + 1) continue;
    const at = Math.min(day, today);
    // An older log may contain overlapping or multi-day events. Retain
    // the original entries for correction, but never charge a 25th hour.
    const sum = (days.get(at) ?? 0) + b.errorMinutes;
    if (sum > MINUTES_IN_DAY + 1e-9) excess?.add(at);
    days.set(at, Math.min(sum, MINUTES_IN_DAY));
  }
  return days;
}

/** Minutes logged in the `length` days up to and including `end`. */
function sumTo(days: ReadonlyMap<number, number>, end: number, length: number): number {
  let sum = 0;
  days.forEach((minutes, day) => {
    if (day > end - length && day <= end) sum += minutes;
  });
  return sum;
}

export interface BurnPace {
  /** The days it was read over. */
  days: number;
  minutesPerDay: number;
  /** Against the pace that uses the whole budget in one window; null without a budget. */
  rate: number | null;
}

export interface BudgetState {
  cappedDays: string[];
  budget: number;
  /** Error minutes in the window. */
  used: number;
  /** Error minutes ever logged. */
  usedAllTime: number;
  /** Budget − used: below 0 when overspent. */
  left: number;
  /** 0–100. */
  leftPct: number;
  /** The whole budget is used, or any error is logged against a budget of 0. */
  burned: boolean;
  /** The target allows no errors at all, and none are in the window. */
  noBudget: boolean;
  /** The last RECENT_DAYS days. */
  recent: BurnPace;
  /** The whole window. */
  average: BurnPace;
  /** The first day the budget is used up if the recent pace holds; null when it lasts, or is used up now. */
  runsOutOn: string | null;
  /** Burned: the first day it is back inside the budget if nothing new is logged. */
  recoversOn: string | null;
  /** The next errors to leave the window, and when. */
  nextBack: { on: string; minutes: number } | null;
  /** The largest single entry in the window, and its share of the budget in %; null without a budget. */
  biggest: { on: string; pct: number } | null;
}

/** An SLO's budget on `today` ("YYYY-MM-DD"). */
export function budgetState(
  slo: SloDefinition,
  burns: readonly SloBurn[],
  today: string
): BudgetState {
  const now = isoDayNumber(today) ?? 0;
  const length = windowOf(slo);
  const budget = budgetMinutes(slo);
  const capped = new Set<number>();
  const days = minutesByDay(slo.id, burns, now, capped);
  const used = sumTo(days, now, length);
  let usedAllTime = 0;
  days.forEach((m) => (usedAllTime += m));
  const burned = used > 0 && usedUp(used, budget);

  const pace = (over: number): BurnPace => {
    const read = Math.max(1, Math.min(over, length));
    const minutesPerDay = sumTo(days, now, read) / read;
    return {
      days: read,
      minutesPerDay,
      rate: budget > 0 ? minutesPerDay / (budget / length) : null,
    };
  };
  const recent = pace(RECENT_DAYS);

  let runsOutOn: string | null = null;
  if (budget > 0 && !burned && recent.minutesPerDay > 0) {
    // The recent days are read as spread evenly at their pace, so below 1×
    // the pace alone never fills a window, whichever day an incident was on.
    // Older errors count until they leave, by the end of one window.
    for (let k = 1; k <= length && runsOutOn === null; k++) {
      const older = sumTo(days, now - recent.days, length - recent.days - k);
      const atPace = recent.minutesPerDay * Math.min(length, recent.days + k);
      if (usedUp(older + atPace, budget)) runsOutOn = isoFromDayNumber(now + k);
    }
  }

  let recoversOn: string | null = null;
  if (burned && budget > 0) {
    for (let k = 1; k <= length && recoversOn === null; k++) {
      if (!usedUp(sumTo(days, now + k, length), budget)) recoversOn = isoFromDayNumber(now + k);
    }
  }
  let oldest: number | null = null;
  days.forEach((_, day) => {
    if (day > now - length && (oldest === null || day < oldest)) oldest = day;
  });

  let biggest: BudgetState["biggest"] = null;
  if (budget > 0) {
    for (const b of burns) {
      // Read by itself: the same checks as every other number here.
      minutesByDay(slo.id, [b], now).forEach((minutes, day) => {
        const pct = (minutes / budget) * 100;
        if (day > now - length && pct > (biggest?.pct ?? 0)) {
          biggest = { on: isoFromDayNumber(day), pct };
        }
      });
    }
  }

  return {
    cappedDays: Array.from(capped).map(isoFromDayNumber).sort(),
    budget,
    used,
    usedAllTime,
    left: budget - used,
    leftPct: budget > 0 && !burned ? Math.max(0, ((budget - used) / budget) * 100) : 0,
    burned,
    noBudget: budget === 0 && !burned,
    recent,
    average: pace(length),
    runsOutOn,
    recoversOn,
    nextBack:
      oldest === null
        ? null
        : { on: isoFromDayNumber(oldest + length), minutes: days.get(oldest) as number },
    biggest,
  };
}

export interface BudgetStatus {
  label: "No error budget" | "Budget burned" | "At risk" | "Under half left" | "Healthy";
  /** danger: red; warning: amber; good: green; neutral: no colour. */
  tone: "danger" | "warning" | "good" | "neutral";
  /** Whether the page raises it above the list. */
  alert: boolean;
}

/**
 * An SLO's one label, with its colour and whether it raises an alert. "At
 * risk" is what `outlookText` calls running out: it used to be anything
 * under half left, so a red alert stood beside "the budget lasts", and an
 * SLO with 51% left read Healthy beside "it runs out around 31 Dec". Under
 * half left with a budget that lasts is said, without a colour or an alert.
 */
export function budgetStatus(s: BudgetState): BudgetStatus {
  if (s.burned) return { label: "Budget burned", tone: "danger", alert: true };
  if (s.noBudget) return { label: "No error budget", tone: "warning", alert: true };
  if (s.runsOutOn) return { label: "At risk", tone: "warning", alert: true };
  if (s.leftPct < 50) return { label: "Under half left", tone: "neutral", alert: false };
  return { label: "Healthy", tone: "good", alert: false };
}

/** Whether the largest incident alone took enough of the budget to review it. */
export const worthReview = (s: BudgetState): boolean =>
  s.biggest !== null && s.biggest.pct >= BIG_INCIDENT_PCT;

/**
 * The largest incident in the window, when it alone took BIG_INCIDENT_PCT of
 * the budget or more: "One incident, on 5 Dec, used 49% of the budget:
 * review it." Null otherwise. `day` writes a date.
 */
export function incidentText(s: BudgetState, day: (iso: string) => string): string | null {
  if (!s.biggest || !worthReview(s)) return null;
  return `One incident, on ${day(s.biggest.on)}, used ${Math.round(s.biggest.pct)}% of the budget: review it.`;
}

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/**
 * A target's percentage (0.99999 → 99.999): four decimals drop the float
 * noise and keep the nines, so it never reads as 100, which allows no errors.
 */
export const targetPercent = (target: number) => Number((target * 100).toFixed(4));

/** Minutes for people: "12.5 min", and "under 0.1 min" for a little that would print as 0. */
export const minutesText = (n: number) => (n > 0 && n < 0.05 ? "under 0.1 min" : `${one(n)} min`);

/** A burn rate: "0.4×", "under 0.1×", "0×". */
export function rateText(rate: number | null): string {
  if (rate === null) return "—";
  if (rate === 0) return "0×";
  return rate < 0.05 ? "under 0.1×" : `${one(rate)}×`;
}

const daysText = (n: number) => (n === 1 ? "today" : `the last ${n} days`);

/**
 * What the budget does next, in a sentence or two. `day` writes a date. Null
 * without a budget to read, or before anything is logged in the window.
 */
export function outlookText(s: BudgetState, day: (iso: string) => string): string | null {
  if (s.budget === 0 || s.used === 0) return null;
  if (s.burned) {
    const over = s.used - s.budget;
    const head = over >= 0.05 ? `Over budget by ${minutesText(over)}.` : "All of it is used.";
    return s.recoversOn
      ? `${head} With no new errors, there is budget again on ${day(s.recoversOn)}.`
      : head;
  }
  const { recent } = s;
  if (recent.minutesPerDay === 0) {
    return s.nextBack
      ? `No errors logged in ${daysText(recent.days)}. ${minutesText(s.nextBack.minutes)} comes back on ${day(s.nextBack.on)}, when older errors leave the window.`
      : null;
  }
  return s.runsOutOn
    ? `At the pace of ${daysText(recent.days)}, it runs out around ${day(s.runsOutOn)}.`
    : `At the pace of ${daysText(recent.days)}, the budget lasts.`;
}

/** One day on the budget chart: the share of each SLO's budget used in the window ending then. */
export interface BudgetDay {
  date: string;
  /** Percent used by SLO id, one decimal; can pass 100. */
  used: Record<string, number>;
}

/**
 * The share of each budget used, day by day up to today: from the first
 * logged error, over the longest window at most (and HISTORY_DAYS_MAX).
 * SLOs with a budget of 0 have no share and are left out.
 */
export function budgetHistory(
  slos: readonly SloDefinition[],
  burns: readonly SloBurn[],
  today: string
): BudgetDay[] {
  const now = isoDayNumber(today);
  if (now === null) return [];
  const read = slos
    .filter((s) => budgetMinutes(s) > 0)
    .map((s) => ({
      id: s.id,
      budget: budgetMinutes(s),
      length: windowOf(s),
      days: minutesByDay(s.id, burns, now),
    }));
  let first = Infinity;
  for (const s of read) s.days.forEach((_, day) => (first = Math.min(first, day)));
  if (!Number.isFinite(first)) return [];
  const span = Math.min(HISTORY_DAYS_MAX, Math.max(...read.map((s) => s.length)));
  const out: BudgetDay[] = [];
  for (let d = Math.max(first, now - span + 1); d <= now; d++) {
    const used: Record<string, number> = {};
    for (const s of read) {
      used[s.id] = Math.round((sumTo(s.days, d, s.length) / s.budget) * 1000) / 10;
    }
    out.push({ date: isoFromDayNumber(d), used });
  }
  return out;
}

/**
 * Whether an SLO's error minutes per week are rising or falling
 * (Mann-Kendall): the 7-day weeks ending today, back to the one with the
 * first error, quiet weeks as 0. Null below MIN_SAMPLE.trend weeks or
 * without a clear trend.
 */
export function weeklyTrend(
  sloId: string,
  burns: readonly SloBurn[],
  today: string
): "up" | "down" | null {
  const now = isoDayNumber(today);
  if (now === null) return null;
  const days = minutesByDay(sloId, burns, now);
  let first = Infinity;
  days.forEach((_, day) => (first = Math.min(first, day)));
  if (!Number.isFinite(first)) return null;
  const weeks = Math.min(TREND_WEEKS_MAX, Math.floor((now - first) / 7) + 1);
  if (!enoughData(weeks, "trend")) return null;
  const totals: number[] = [];
  for (let k = weeks - 1; k >= 0; k--) totals.push(sumTo(days, now - 7 * k, 7));
  const t = mannKendall(totals);
  return t.significant && t.trend !== "none" ? t.trend : null;
}
