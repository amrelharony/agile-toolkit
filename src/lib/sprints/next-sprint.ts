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
 * a mean of three. Those 6 are put on the next sprint's length whenever they
 * differ, also when the last 3 don't: three sprints after a team moved from
 * two weeks to one, 31, 28, 32, 15, 16 and 14 points gave "between 1 and
 * 30". On 6,000 simulated histories each of a steady, a climbing, a
 * wandering and a lumpy team the next sprint fell inside 78 to 81% of the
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
  pickedSprintLength,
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

type Cadence = Pick<
  CeremonyCadence,
  "sprintLengthDays" | "sprintLengthSet" | "workingDays" | "holidays"
>;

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
  const dated = lengths.filter((d): d is number => d !== null);
  const used = lengths.slice(-count).filter((d): d is number => d !== null);
  // One without real dates can't be put on a pace: then they are averaged as they are.
  const known = used.length === count;
  const days = known ? (measured.sprint?.full ?? usualOf(used, dated, cadence)) : null;
  const longest = Math.max(...used);
  const shortest = Math.min(...used);
  const differ = days !== null && spreadOf([...used, days]) > SAME_LENGTH;
  const rangeDiffers = days !== null && spreadOf([...dated, days]) > SAME_LENGTH;

  /** A sprint's points at the next one's length. */
  const scaled = recent.points.map((p, i) => {
    const length = lengths[i];
    return rangeDiffers && days !== null && length !== null ? (p * days) / length : p;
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

/**
 * No dates given: the length the team picked, else the one the sprints
 * averaged share, else the middle one of all that were looked at.
 */
function usualOf(used: readonly number[], dated: readonly number[], cadence: Cadence): number {
  if (pickedSprintLength(cadence) !== null) return usualSprintDays(cadence);
  if (spreadOf(used) <= SAME_LENGTH) return used[used.length - 1];
  return enoughData(dated.length, "average") ? lowerMedian(dated) : usualSprintDays(cadence);
}

function lowerMedian(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
}

/**
 * Finished sprints' points, fit to compare with each other: as they are when
 * the sprints are about as long, else points per working day. In points
 * alone a steady team that moves to shorter sprints reads as one slowing
 * down. `sprints` is every sprint, for the ones that follow each other.
 */
export function comparablePoints(
  finished: readonly Sprint[],
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE
): { values: number[]; perDay: boolean } {
  const points = finished.map((s) => s.pointsCompleted ?? 0);
  const days = comparableDays({ past: finished, sprints }, cadence).past.map((d) => d?.full ?? 0);
  const known = days.length > 0 && days.every((d) => d > 0);
  if (!known || spreadOf(days) <= SAME_LENGTH) return { values: points, perDay: false };
  return { values: points.map((p, i) => Math.round((p / days[i]) * 100) / 100), perDay: true };
}

const n1 = (n: number) => `${round1(n)}`;
const workingDays = (n: number) => `${n1(n)} working ${n === 1 ? "day" : "days"}`;

/**
 * Where the number comes from when lengths differ: "3 points a working day
 * over sprints of 5 to 10 working days, times the next one's 5." Null when
 * they don't. `whose` is "this one's" on the page of the sprint itself.
 */
export function byLengthText({ byLength }: NextSprint, whose = "the next one's"): string | null {
  if (!byLength) return null;
  const { perDay, days, shortest, longest } = byLength;
  const pace = Math.round(perDay * 100) / 100;
  const over =
    shortest === longest
      ? `sprints of ${workingDays(longest)}`
      : `sprints of ${n1(shortest)} to ${workingDays(longest)}`;
  return `${pace} ${pace === 1 ? "point" : "points"} a working day over ${over}, times ${whose} ${n1(days)}`;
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

/** Days from each dated sprint's start to the next one's, oldest sprint first. */
function cyclesOf(sprints: readonly SprintDates[], calendar: WorkingCalendar): number[] {
  const run = sprints
    .flatMap((s) => {
      const span = spanOf(s);
      return span ? [{ ...span, next: isoDayNumber(startAfter(s, calendar)) as number }] : [];
    })
    .sort((a, b) => a.first - b.first);
  return run.map(({ first, last, next }) => {
    const after = run.find((s) => s.first >= last && s.first <= last + MAX_BREAK);
    return (after?.first ?? next) - first;
  });
}

/** In whole weeks when it is a day off one: the app itself used to space two-week sprints 15 days apart. */
function wholeWeeks(days: number): number {
  const weeks = Math.round(days / 7) * 7;
  return weeks > 0 && Math.abs(days - weeks) <= 1 ? weeks : days;
}

/** Sprints read for the team's rhythm: the last 8. */
const CYCLE_SPRINTS = 8;
/** The longest break between two sprints that still follow each other (Thursday to Monday). */
const MAX_BREAK = 4;

/**
 * The days from one sprint's start to the next, as the team has run them:
 * the median over its last 8 sprints that have finished or are running. A
 * sprint counts to the start of the one that follows it, or to the next
 * weekday the team works when none does. Null under 3 dated sprints.
 */
export function sprintCycleDays(
  sprints: readonly Sprint[],
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): number | null {
  const cycles = cyclesOf(
    sprints.filter((s) => s.status === "completed" || s.status === "active"),
    calendar
  );
  return enoughData(cycles.length, "average")
    ? wholeWeeks(lowerMedian(cycles.slice(-CYCLE_SPRINTS)))
    : null;
}

/** Planned, never started, and over: it isn't the next sprint, and says nothing about the rhythm. */
const neverRan = (s: Sprint, today: string) =>
  s.status === "planned" && s.endDate.slice(0, 10) < today;

/**
 * The days from one start to the next for a sprint nobody has dated yet: the
 * length the team picked; else what its last two sprints took, when they are
 * alike (a team that changes its length shows it in two); else its usual one.
 *
 * It was the last sprint's own, always. After a Christmas week the sprint
 * that followed was dated for a week too, and a team that finishes 30 points
 * in two weeks was told to expect 15.
 */
export function teamCycleDays(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): number {
  const picked = pickedSprintLength(cadence);
  if (picked !== null) return picked;
  const calendar = cadenceCalendar(cadence);
  const cycles = cyclesOf(
    sprints.filter((s) => s.status !== "cancelled" && !neverRan(s, today)),
    calendar
  );
  const [before, latest] = cycles.length > 1 ? cycles.slice(-2) : [undefined, cycles[0]];
  if (latest === undefined) return cadence.sprintLengthDays;
  if (before === undefined || Math.abs(latest - before) <= 1) return wholeWeeks(latest);
  return sprintCycleDays(sprints, calendar) ?? cadence.sprintLengthDays;
}

/**
 * The dates the app gives the sprint after `sprint`, wherever it is created:
 * the team's weekday (`startAfter`) and rhythm (`teamCycleDays`). Set up
 * late, it starts on that weekday nearest today: after a sprint that ended
 * on Friday, Tuesday still gives this Monday, and a month's break gives this
 * week's or the next, not a sprint long over. Null without real dates.
 */
export function sprintAfter(
  sprint: SprintDates,
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): { startDate: string; endDate: string } | null {
  const dates = datesAfter(sprint, {
    cycleDays: teamCycleDays(sprints, cadence, today),
    calendar: cadenceCalendar(cadence),
  });
  if (!dates) return null;
  const start = isoDayNumber(dates.startDate) as number;
  const late = (isoDayNumber(today) ?? start) - start;
  const weeks = 7 * Math.max(0, Math.round(late / 7));
  return {
    startDate: isoFromDayNumber(start + weeks),
    endDate: isoFromDayNumber((isoDayNumber(dates.endDate) as number) + weeks),
  };
}

/**
 * Suggested dates for the next sprint: after the latest dated one
 * (`sprintAfter`); today and the team's cadence length when no sprint has
 * real dates.
 */
export function nextSprintDates(
  sprints: readonly Sprint[],
  cadence: Cadence,
  today: string = todayIso()
): { start: string; lengthDays: number } {
  const latest = sprintsNewestFirst(sprints).find(
    (s) => s.status !== "cancelled" && !hasSyntheticDates(s) && !neverRan(s, today)
  );
  const dates = latest && sprintAfter(latest, sprints, cadence, today);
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
 * The sprint that comes next: the first one planned that isn't over already,
 * else the dates the app would give a new one (nextSprintDates).
 */
export function comingSprint(
  sprints: readonly Sprint[],
  cadence: Cadence = DEFAULT_CADENCE,
  today: string = todayIso()
): ComingSprint {
  const [sprint] = sprints
    .filter((s) => s.status === "planned" && !hasSyntheticDates(s) && !neverRan(s, today))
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
