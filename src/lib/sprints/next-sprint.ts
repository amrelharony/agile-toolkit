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
import { comparableDays, DEFAULT_CADENCE, usualSprintDays, type CeremonyCadence } from "./cadence";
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

/**
 * Suggested dates for the next sprint: the day after the latest dated
 * sprint ends, with its length; today and the team's cadence length when no
 * sprint has real dates.
 */
export function nextSprintDates(
  sprints: readonly Sprint[],
  cadenceLengthDays: number,
  today: string = todayIso()
): { start: string; lengthDays: number } {
  const latest = sprintsNewestFirst(sprints).find(
    (s) => s.status !== "cancelled" && !hasSyntheticDates(s)
  );
  if (!latest) return { start: today, lengthDays: cadenceLengthDays };
  const start = endDateFor(latest.endDate.slice(0, 10), 1);
  return { start: start || today, lengthDays: sprintLengthDays(latest) };
}
