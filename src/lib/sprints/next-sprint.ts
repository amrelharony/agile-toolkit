/**
 * What the next sprint is likely to finish: one number and one range, the
 * same on every page that plans on velocity.
 *
 * The number is the velocity, what the last 3 finished sprints averaged.
 * When those sprints, or the one being planned, differ in length by more
 * than a tenth, it is their points per working day times the next sprint's
 * working days instead: 30, 30 and 15 points in two weeks, two weeks and one
 * is a single pace, and the plain average (25) suits neither length. Sprints
 * of one length keep the plain average, to the digit.
 *
 * The range holds the next sprint about 4 times in 5. It is centred on that
 * number and as wide as the last 6 sprints at most were spread, from 4 on
 * (MIN_SAMPLE.forecast): t · s · √(1 + 1/3), the prediction interval around
 * a mean of three. On 6,000 simulated histories each of a steady, a climbing,
 * a wandering and a lumpy team the next sprint fell inside 78 to 81% of the
 * time. The page used to forecast the mean of the last 6 here and plan on
 * the mean of the last 3: two answers to one question.
 */

import { NEXT_VALUE_WINDOW, t80 } from "@/lib/analytics/next-value";
import { enoughData } from "@/lib/analytics/min-sample";
import type { Sprint } from "@/lib/stores/workspace-types";
import {
  DEFAULT_CALENDAR,
  isoDayNumber,
  isoFromDayNumber,
  isWorkingDay,
  type WorkingCalendar,
} from "./calendar";
import {
  cadenceCalendar,
  comparableDays,
  DEFAULT_CADENCE,
  usualSprintDays,
  type CeremonyCadence,
} from "./cadence";
import { DEFAULT_VELOCITY_WINDOW, velocity } from "./metrics";
import {
  endDateFor,
  hasSyntheticDates,
  sprintLengthDays,
  sprintsNewestFirst,
  todayIso,
} from "./series";

/** Lengths this close count as one: a holiday in a two-week sprint changes nothing. */
export const SAME_LENGTH = 0.1;

type Cadence = Pick<CeremonyCadence, "sprintLengthDays" | "workingDays" | "holidays">;

export interface NextSprint {
  /** Points, to one decimal. */
  points: number;
  /** The 80% range, never below 0, to one decimal; null under 4 finished sprints. */
  low80: number | null;
  high80: number | null;
  /** The finished sprints the number averages. */
  count: number;
  /** The finished sprints the range is read from; 0 without a range. */
  rangeCount: number;
  /** Set when the sprints' lengths changed the number. */
  byLength: {
    /** Points per working day over those sprints. */
    perDay: number;
    /** The next sprint's working days. */
    days: number;
    /** The shortest and longest of the sprints averaged, in working days. */
    shortest: number;
    longest: number;
  } | null;
}

export interface NextSprintOptions {
  /** The sprint being planned, by its dates. Without it (or real dates), the team's usual length. */
  next?: Pick<Sprint, "startDate" | "endDate">;
  /** The team's cadence: its working week, holidays and usual sprint. */
  cadence?: Cadence;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const sum = (values: readonly number[]) => values.reduce((a, v) => a + v, 0);

/**
 * Finished sprints' points at one length: each one's points per working day
 * times `days`. `at` is null, and the points as they are, when the lengths
 * and `days` are within a tenth of each other or a sprint has no real dates.
 */
export function pointsAtLength(
  sampled: readonly { points: number; days: number | null }[],
  days: number
): { points: number[]; at: { days: number; shortest: number; longest: number } | null } {
  const lengths = sampled.flatMap((s) => (s.days === null ? [] : [s.days]));
  const same = { points: sampled.map((s) => s.points), at: null };
  if (lengths.length < sampled.length || lengths.length === 0) return same;
  if (spreadOf([...lengths, days]) <= SAME_LENGTH) return same;
  return {
    points: sampled.map((s) => round1((s.points * days) / (s.days as number))),
    at: { days, shortest: Math.min(...lengths), longest: Math.max(...lengths) },
  };
}

/** Null without a finished sprint. `sprints` in any order; the ones that count are velocity's. */
export function nextSprint(
  sprints: readonly Sprint[],
  { next, cadence = DEFAULT_CADENCE }: NextSprintOptions = {}
): NextSprint | null {
  const recent = velocity(sprints, { window: NEXT_VALUE_WINDOW });
  const count = Math.min(recent.count, DEFAULT_VELOCITY_WINDOW);
  if (count === 0) return null;

  const byId = new Map(sprints.map((s) => [s.id, s]));
  const measured = comparableDays(
    { sprint: next, past: recent.sprintIds.map((id) => byId.get(id)), sprints },
    cadence
  );
  const lengths = measured.past.map((d) => d?.full ?? null);
  const used = lengths.slice(-count).filter((d): d is number => d !== null);
  // One without real dates can't be put on a pace: then they are averaged as they are.
  const known = used.length === count;
  const days = known ? (measured.sprint?.full ?? usualOf(used, cadence)) : null;
  const longest = Math.max(...used);
  const shortest = Math.min(...used);
  const differ = days !== null && spreadOf([...used, days]) > SAME_LENGTH;

  /** A sprint's points at the next one's length. */
  const scaled = recent.points.map((p, i) => {
    const length = lengths[i];
    return differ && days !== null && length !== null ? (p * days) / length : p;
  });
  const total = sum(recent.points.slice(-count));
  const value = differ && days !== null ? (total / sum(used)) * days : total / count;

  let half: number | null = null;
  if (enoughData(recent.count, "forecast")) {
    const mean = sum(scaled) / scaled.length;
    const s = Math.sqrt(sum(scaled.map((p) => (p - mean) ** 2)) / (scaled.length - 1));
    half = t80(scaled.length - 1) * s * Math.sqrt(1 + 1 / count);
  }
  return {
    points: round1(value),
    low80: half === null ? null : round1(Math.max(0, value - half)),
    high80: half === null ? null : round1(value + half),
    count,
    rangeCount: half === null ? 0 : recent.count,
    byLength:
      differ && days !== null ? { perDay: total / sum(used), days, shortest, longest } : null,
  };
}

/** (longest − shortest) ÷ longest. */
function spreadOf(days: readonly number[]): number {
  const longest = Math.max(...days);
  return longest > 0 ? (longest - Math.min(...days)) / longest : 0;
}

/** Nothing planned yet: the length they share, else the cadence's sprint. */
function usualOf(used: readonly number[], cadence: Cadence): number {
  return spreadOf(used) > SAME_LENGTH ? usualSprintDays(cadence) : used[used.length - 1];
}

const n1 = (n: number) => `${round1(n)}`;
const workingDays = (n: number) => `${n1(n)} working ${n === 1 ? "day" : "days"}`;

/**
 * Where the number comes from when lengths differ: "3 points a working day
 * over sprints of 5 to 10 working days, times this one's 5." Null when they
 * don't.
 */
export function byLengthText({ byLength }: NextSprint): string | null {
  if (!byLength) return null;
  const { perDay, days, shortest, longest } = byLength;
  const pace = Math.round(perDay * 100) / 100;
  const over =
    shortest === longest
      ? `sprints of ${workingDays(longest)}`
      : `sprints of ${n1(shortest)} to ${workingDays(longest)}`;
  return `${pace} ${pace === 1 ? "point" : "points"} a working day over ${over}, times the next one's ${n1(days)}`;
}

/** "between 24 and 36 about 4 times in 5", or null without a range. Whole points. */
export function rangeText({ low80, high80 }: Pick<NextSprint, "low80" | "high80">): string | null {
  if (low80 === null || high80 === null) return null;
  const low = Math.round(low80);
  const high = Math.round(high80);
  return low === high ? null : `between ${low} and ${high} about 4 times in 5`;
}

/* ── Its dates ───────────────────────────────────────────────────────── */

type SprintDates = Pick<Sprint, "startDate" | "endDate">;

/** The first day and the last of a sprint with real dates, as day numbers. */
function spanOf(sprint: SprintDates): { first: number; last: number } | null {
  if (hasSyntheticDates(sprint)) return null;
  const first = isoDayNumber(sprint.startDate);
  const last = isoDayNumber(sprint.endDate);
  return first !== null && last !== null && last > first ? { first, last } : null;
}

/**
 * The first day of the sprint after this one. One that ends on the weekday
 * it began (Monday 4 to Monday 18 January, as New sprint suggests) hands
 * that day over: the next starts on it. After any other it is the next
 * weekday the team works. Null without real dates.
 *
 * It was the day after, always. Two-week sprints then came 15 days apart, a
 * weekday later each time, and after a sprint that ended on a Friday the
 * next one started on the Saturday.
 */
export function startAfter(
  sprint: SprintDates,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): string | null {
  const span = spanOf(sprint);
  if (!span) return null;
  if ((span.last - span.first) % 7 === 0) return isoFromDayNumber(span.last);
  // Holidays are left in: a bank holiday on Monday doesn't move the team's Mondays.
  const week = { ...calendar, holidays: [] };
  let day = span.last + 1;
  while (!isWorkingDay(isoFromDayNumber(day), week)) day++;
  return isoFromDayNumber(day);
}

/**
 * The sprint after this one, on the same rhythm: `startAfter` for its first
 * day, and a last day that leaves the same gap before the one after it. So a
 * Monday-to-Friday sprint is followed by another. `cycleDays` is the days
 * from one start to the next (the cadence's sprint length); this sprint's
 * own when left out.
 */
export function datesAfter(
  sprint: SprintDates,
  { cycleDays, calendar }: { cycleDays?: number; calendar?: WorkingCalendar } = {}
): { startDate: string; endDate: string } | null {
  const span = spanOf(sprint);
  const startDate = startAfter(sprint, calendar);
  if (!span || startDate === null) return null;
  const start = isoDayNumber(startDate) as number;
  const cycle = cycleDays ?? start - span.first;
  const end = start + Math.max(1, cycle - (start - span.last));
  return { startDate, endDate: isoFromDayNumber(end) };
}

/** Sprints read for the team's rhythm: the last 8. */
const CYCLE_SPRINTS = 8;
/** The longest break between two sprints that still follow each other (Thursday to Monday). */
const MAX_BREAK = 4;

/**
 * The days from one sprint's start to the next, as the team has run them:
 * the median over its last 8 sprints that have finished or are running. A
 * sprint counts to the start of the one that follows it, or to the next
 * weekday the team works when none does. In whole weeks when it is a day
 * off one, since the app itself used to space two-week sprints 15 days
 * apart. Null under 3 dated sprints.
 */
export function sprintCycleDays(
  sprints: readonly Sprint[],
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): number | null {
  const run = sprints
    .filter((s) => s.status === "completed" || s.status === "active")
    .flatMap((s) => {
      const span = spanOf(s);
      return span ? [{ ...span, next: isoDayNumber(startAfter(s, calendar)) as number }] : [];
    })
    .sort((a, b) => a.first - b.first);
  if (!enoughData(run.length, "average")) return null;
  const cycles = run
    .slice(-CYCLE_SPRINTS)
    .map(({ first, last, next }) => {
      const after = run.find((s) => s.first >= last && s.first <= last + MAX_BREAK);
      return (after?.first ?? next) - first;
    })
    .sort((a, b) => a - b);
  const median = cycles[Math.floor((cycles.length - 1) / 2)];
  const weeks = Math.round(median / 7) * 7;
  return weeks > 0 && Math.abs(median - weeks) <= 1 ? weeks : median;
}

/**
 * Suggested dates for the next sprint: after the latest dated one, on its
 * rhythm; today and the team's cadence length when no sprint has real dates.
 */
export function nextSprintDates(
  sprints: readonly Sprint[],
  cadence: Cadence,
  today: string = todayIso()
): { start: string; lengthDays: number } {
  const latest = sprintsNewestFirst(sprints).find(
    (s) => s.status !== "cancelled" && !hasSyntheticDates(s)
  );
  const dates = latest && datesAfter(latest, { calendar: cadenceCalendar(cadence) });
  if (!dates) return { start: today, lengthDays: cadence.sprintLengthDays };
  return { start: dates.startDate, lengthDays: sprintLengthDays(dates) };
}

/** The sprint that comes next: its dates, and the sprint itself once it is created. */
export interface ComingSprint {
  startDate: string;
  endDate: string;
  sprint?: Sprint;
}

/**
 * The sprint that comes next: the first one planned that hasn't started,
 * else the dates the app would give a new one (nextSprintDates).
 */
export function comingSprint(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today?: string
): ComingSprint {
  const [sprint] = sprints
    .filter((s) => s.status === "planned" && !hasSyntheticDates(s))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (sprint) return { startDate: sprint.startDate, endDate: sprint.endDate, sprint };
  const { start, lengthDays } = nextSprintDates(sprints, cadence, today);
  return { startDate: start, endDate: endDateFor(start, lengthDays) };
}

/**
 * `nextSprint` for the one that comes next, the team's holidays taken out.
 * Every page that forecasts "the next sprint" without one picked calls this:
 * the Velocity page took out a Christmas week (9 points) while the card on
 * Home, and the one above Velocity's own chart, still said 31.
 */
export function forecastNextSprint(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today?: string
): NextSprint | null {
  return nextSprint(sprints, { next: comingSprint(sprints, cadence, today), cadence });
}
