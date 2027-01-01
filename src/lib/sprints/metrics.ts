/**
 * The sprint metrics every tool should agree on, in one place:
 *
 *   - `velocity`      mean completed points of the latest finished sprints,
 *                     latest by end date (never the order they were stored);
 *   - `predictability` how often the latest pointed sprints met their
 *                     commitment, from the graded say/do;
 *   - `sayDoRatio`    completed vs committed, graded rather than pass/fail;
 *   - `projectFinish` where the pace so far, from today, reaches a target;
 *   - `percentile`    one method (nearest rank);
 *   - `completionPct` done as a share of the current scope;
 *   - `gap`           remaining minus ideal: positive means behind.
 *
 * `sprintStatus` builds the Sprint Metrics hub's and the Sprint Cockpit's
 * numbers for one sprint from them. Its burndown and burnup figures match the
 * `tool.burndown.compute` and `tool.burnup.compute` MCP actions (a parity
 * test keeps them equal) on the calendar-day convention the tools chart: day
 * 0 is the start date and the ideal line reaches 0 on the last day. Given a
 * working calendar, the ideal line and the projection count working days.
 *
 * Days in between logged days count as "no change" (the previous reading
 * carries forward), so a missed day doesn't read as a sudden drop.
 */

import { addPoints, roundedVelocity } from "./plan";
import { needMore } from "@/lib/analytics/min-sample";
import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";
import { isoDayNumber, type WorkingCalendar } from "./calendar";
import {
  averageRating,
  completedAt,
  dayEntry,
  elapsedWorkingDays,
  finishDayFor,
  idealRemainingAt,
  lastLoggedDay,
  loggedDayCount,
  remainingAt,
  scopeAt,
  sprintLengthDays,
  usesWorkingDays,
} from "./series";

const round1 = (n: number) => Math.round(n * 10) / 10;

/* ── Trend lines ─────────────────────────────────────────────────────── */

export interface Point {
  x: number;
  y: number;
}

/** Least-squares fit of points. Fewer than two, or all at one x: a flat line through the mean. */
export function fitPoints(points: readonly Point[]): { slope: number; intercept: number } {
  const n = points.length;
  if (n === 0) return { slope: 0, intercept: 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (const { x, y } of points) {
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  }
  const denom = n * sumXX - sumX * sumX;
  if (n < 2 || denom === 0) return { slope: 0, intercept: sumY / n };
  const slope = (n * sumXY - sumX * sumY) / denom;
  return { slope, intercept: (sumY - slope * sumX) / n };
}

/** Least-squares fit of ys against x = 0..n-1 (the MCP compute actions' fit). */
export function fitLine(ys: readonly number[]): { slope: number; intercept: number } {
  if (ys.length < 2) return { slope: 0, intercept: ys[0] ?? 0 };
  return fitPoints(ys.map((y, x) => ({ x, y })));
}

/** A pace is stalled once nothing has moved for this many days, and for half the days so far. */
const STALL_DAYS = 3;

/**
 * How long nothing has moved toward `target`, when that is long enough to
 * call the pace stalled: at least three days, and at least half of the days
 * read. Null when it hasn't stalled, is already there, or never moved.
 *
 * A straight line through 40, 4, 3, 3, 3, 3, 3, 3, 3 still slopes down, so
 * a projection from it named a finish for work nobody had finished any of
 * in six days.
 */
export function stalledFor(
  values: readonly number[] | readonly Point[],
  { target = 0 }: { target?: number } = {}
): number | null {
  const points = toPoints(values);
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const away = (p: Point) => Math.abs(p.y - target);
  if (away(last) === 0) return null;
  let moved = -1;
  for (let i = 1; i < points.length; i++) {
    if (away(points[i]) < away(points[i - 1])) moved = i;
  }
  if (moved < 0) return null;
  const still = last.x - points[moved].x;
  return still >= STALL_DAYS && still >= (last.x - points[0].x) / 2 ? round1(still) : null;
}

/**
 * Why a burn with work left names no finish day: too few days read, nothing
 * finished yet or lately, or a log nobody has kept up.
 */
export interface NoProjection {
  why: "early" | "stalled" | "unstarted" | "stale";
  /**
   * Early: days still to read. Stalled: days since anything was finished.
   * Unstarted: days so far. Stale: days since the last number.
   */
  days: number;
  /** The days are the team's working days. */
  workingDays: boolean;
}

/**
 * Whether it is too soon to name a finish day, or the pace has stalled.
 *
 * Too soon: fewer days behind us than a forecast takes anywhere else in the
 * app (MIN_SAMPLE.forecast). A line through one day's burn named day 5, or day
 * 64; over simulated sprints one through the first two days was right about
 * "inside or late" no more often than always giving the commoner answer.
 */
export function noProjectionYet(
  points: readonly Point[],
  { target = 0, workingDays = false }: { target?: number; workingDays?: boolean } = {}
): NoProjection | null {
  // Four readings a day apart are three days behind us, however many of
  // them were logged.
  const span = points.length < 2 ? 0 : points[points.length - 1].x - points[0].x;
  const early = Math.ceil(needMore(span + 1, "forecast"));
  if (early > 0) return { why: "early", days: early, workingDays };
  const still = stalledFor(points, { target });
  if (still !== null) return { why: "stalled", days: Math.floor(still), workingDays };
  const away = (p: Point) => Math.abs(p.y - target);
  const moved = points.some((p, i) => i > 0 && away(p) < away(points[i - 1]));
  return moved ? null : { why: "unstarted", days: Math.floor(span), workingDays };
}

/** A missing finish day in words: a tile's value and hint, and how a sentence ends. */
export function noProjectionWords(n: NoProjection): {
  value: string;
  hint: string;
  clause: string;
  /** It says something about the work, not about the readings. */
  warn: boolean;
} {
  const unit = `${n.workingDays ? "working " : ""}${n.days === 1 ? "day" : "days"}`;
  switch (n.why) {
    case "early":
      return {
        value: "Too early to say",
        hint: `Needs ${n.days} more ${unit}`,
        clause: `it's too early to project a finish (${n.days} more ${unit} to go)`,
        warn: false,
      };
    case "stale":
      return {
        value: "Log is behind",
        hint: `Nothing logged for ${n.days} ${unit}`,
        clause: `nothing has been logged for ${n.days} ${unit}, so log where it stands today to project a finish`,
        warn: false,
      };
    case "unstarted":
      return {
        value: "Nothing finished yet",
        hint: `${n.days} ${unit} in`,
        clause: `nothing has been finished yet, so there's no pace to project from`,
        warn: true,
      };
    default:
      return {
        value: "Stalled",
        hint: `Nothing finished for ${n.days} ${unit}`,
        clause: `nothing has been finished for ${n.days} ${unit}, so there's no pace to project from`,
        warn: true,
      };
  }
}

/** The projection's tile once a sprint is over with work left: there is nothing to project. */
export function endedWords(left: number): { value: string; hint: string } {
  const n = left;
  return { value: "Not finished", hint: `${n} ${n === 1 ? "point" : "points"} left at the end` };
}

function toPoints(values: readonly number[] | readonly Point[]): Point[] {
  const points = (values as readonly (number | Point)[]).map((v, i) =>
    typeof v === "number" ? { x: i, y: v } : v
  );
  return points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}

/**
 * `n` rounded up to a tenth. The nudge keeps float noise (3.3000000000000003)
 * from tipping a value already on a tenth up to the next one.
 */
const ceil1 = (n: number) => Math.ceil(n * 10 - 1e-9) / 10;

/**
 * The x at which the least-squares trend of `values` reaches `target`
 * (default 0: points left running out), rounded up to a tenth. A plain
 * array is read as one value per day from x = 0. Already there (the latest
 * value has reached the target): the latest x. Null with fewer than two
 * points, a flat trend, or a trend heading away from the target.
 *
 * Up, never to the nearest: a crossing at 10.03 of 10 working days is past
 * the last day, and rounded to 10.0 it read as finishing on it (audit V3
 * T014, J06). Rounded up, `finish <= lastDay` (every caller's "on time")
 * compares the same as the unrounded crossing would, and the day a
 * projection names (Math.ceil, a working day counted up) is never before
 * the trend gets there.
 */
export function projectFinish(
  values: readonly number[] | readonly Point[],
  { target = 0, from }: { target?: number; from?: Point } = {}
): number | null {
  const points = toPoints(values);
  if (points.length < 2) return null;
  const first = points[0].y;
  const last = from ?? points[points.length - 1];
  const down = first > target;
  if (down ? last.y <= target : first < target ? last.y >= target : last.y === target) {
    return last.x;
  }
  if (stalledFor(from ? [...points, from] : points, { target }) !== null) return null;
  const { slope } = fitPoints(points);
  // The pace carried on from the latest reading (`from`, when it is not one
  // of the days the pace is read off), not along the fitted line: that line
  // can meet the target before today while points are still left.
  // Today is used up as far as a day's work was done in it, so an ordinary
  // day leaves the finish where it was instead of bringing it a day closer.
  const closed = points[points.length - 1];
  const today = from && from.x === closed.x ? (down ? closed.y - from.y : from.y - closed.y) : 0;
  const used = slope === 0 ? 0 : Math.min(1, Math.max(0, today) / Math.abs(slope));
  const intercept = last.y - slope * (last.x + used);
  if (slope === 0 || !Number.isFinite(slope)) return null;
  if (first === target || (down ? slope > 0 : slope < 0)) return null;
  return ceil1((target - intercept) / slope);
}

/**
 * The scope a past day counts with in the pace: today's (`now`), or what the
 * `plan` still held that day, if that is more.
 *
 * Points added since are more to do, not slower work, so every day counts
 * them. Points cut from the plan, and not put back, are out of the way like
 * points done. In 7,000 simulated two-week sprints the day named this way
 * was on the right side of the last day on 4 to 12 more mornings in every
 * hundred than with all of the scope's moves read as pace, wherever points
 * were added, and on as many elsewhere. With cuts left out of the pace too,
 * it was right less often after a cut.
 */
export function paceScope(scope: number, plan: number, now: number): number {
  return Math.max(now, Math.min(plan, scope));
}

/** Where a sprint stood at the end of a day, in points; null where nobody recorded it. */
export interface DayReading {
  remaining: number | null;
  done: number | null;
  scope: number | null;
  /** `done` was typed on Burnup, not worked out from the points left. */
  doneTyped?: boolean;
}

/**
 * Whether a log's pace starts from the plan. Not when the first points left
 * (`typed`, not worked out from the points done) are above it, with nothing
 * to say how much was done by then: the work grew before anyone logged it,
 * or no commitment is recorded. Counted in, 40 points planned, 45 left on
 * the first evening and 4 done every day after read "day 43", not day 16.
 */
export function startsFromPlan(first: DayReading, typed: boolean, planned: number): boolean {
  const left = first.remaining ?? 0;
  return !typed || left <= planned || left < (first.scope ?? 0);
}

/**
 * The points done as the pace reads them: below 0 while a log has more left
 * than its scope. They read 0 there whatever was finished, and "nothing has
 * been finished yet" was said of points left that went from 36 to 16. A 0
 * that was typed is what it says.
 */
export function doneForPace({ remaining, done, scope, doneTyped }: DayReading): number | null {
  if (doneTyped || done !== 0 || remaining === null || scope === null) return done;
  return Math.min(0, addPoints(scope, -remaining));
}

/* ── Single numbers ──────────────────────────────────────────────────── */

/**
 * The p-th percentile (0–100) by nearest rank: the smallest value with at
 * least p% of the values at or below it, so "85% finish within N days"
 * holds for the data. Unsorted input is fine; non-numbers are ignored and p
 * is clamped to 0–100. Null when there are no values or p isn't a number.
 */
export function percentile(values: readonly number[], p: number): number | null {
  if (!Number.isFinite(p)) return null;
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const pct = Math.min(100, Math.max(0, p));
  const rank = Math.ceil((pct / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** Done as a whole percentage (0–100) of the current scope; null without a scope. */
export function completionPct(done: number, scope: number): number | null {
  if (!Number.isFinite(done) || !Number.isFinite(scope) || scope <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((done / scope) * 100)));
}

/** Remaining minus ideal remaining, to one decimal: positive is behind, negative ahead. */
export function gap(remaining: number, idealRemaining: number): number {
  const g = round1(remaining - idealRemaining);
  return Object.is(g, -0) ? 0 : g;
}

/** "Behind by 3 points", "Ahead by 1.5 points" or "On the ideal line". */
export function gapLabel(value: number, unit: { one: string; many: string } = POINTS): string {
  const n = Math.abs(round1(value));
  if (n === 0) return "On the ideal line";
  return `${value > 0 ? "Behind" : "Ahead"} by ${n} ${n === 1 ? unit.one : unit.many}`;
}

const POINTS = { one: "point", many: "points" };

/* ── Say/do ──────────────────────────────────────────────────────────── */

/**
 * How a sprint's delivery compares with its commitment:
 *   met    90–110% of the commitment;
 *   close  70% up to 90%;
 *   missed under 70%;
 *   over   over 110% (the team said less than it could do).
 */
export type SayDoGrade = "met" | "close" | "missed" | "over";

export const SAY_DO_GRADE_LABEL: Record<SayDoGrade, string> = {
  met: "Met the commitment",
  close: "Close to the commitment",
  missed: "Missed the commitment",
  over: "Did more than committed",
};

export interface SayDo {
  /** Completed ÷ committed. */
  ratio: number;
  /** The ratio as a whole percentage. */
  pct: number;
  grade: SayDoGrade;
  /** 0–1, how close delivery came to the commitment either way (1 = exactly). */
  score: number;
}

/** Say/do for one sprint; null without a positive commitment or a completed number. */
export function sayDoRatio(committed: number, completed: number | null | undefined): SayDo | null {
  if (!Number.isFinite(committed) || committed <= 0) return null;
  if (typeof completed !== "number" || !Number.isFinite(completed)) return null;
  const ratio = Math.max(0, completed) / committed;
  const grade: SayDoGrade =
    ratio > 1.1 ? "over" : ratio >= 0.9 ? "met" : ratio >= 0.7 ? "close" : "missed";
  return {
    ratio,
    pct: Math.round(ratio * 100),
    grade,
    score: Math.max(0, Math.min(1, 1 - Math.abs(1 - ratio))),
  };
}

/* ── Velocity ────────────────────────────────────────────────────────── */

/** How many finished sprints a velocity averages unless told otherwise. */
export const DEFAULT_VELOCITY_WINDOW = 3;

export interface VelocityOptions {
  /** How many of the latest finished sprints to average (default 3; Infinity for all). */
  window?: number;
  /** Which date orders the sprints (default the end date). */
  by?: "endDate" | "startDate";
}

export interface Velocity {
  /** Mean completed points, retaining the sample precision. Null without a sprint. */
  average: number | null;
  /** How many sprints went into it. */
  count: number;
  /** Their completed points, oldest first. */
  points: number[];
  /** Their ids, oldest first. */
  sprintIds: string[];
  /** With no average: how many sprints were closed with no points planned or done, if any. */
  unpointed?: number;
}

/**
 * Why there is no velocity, for wherever one would stand: a team that doesn't
 * estimate has finished sprints, only none with points.
 */
export function noVelocityReason({ unpointed = 0 }: Pick<Velocity, "unpointed">): string {
  if (unpointed === 0) return "No finished sprints yet";
  return `${
    unpointed === 1 ? "The finished sprint was" : `The ${unpointed} finished sprints were`
  } closed with no points planned or done`;
}

function sortDay(s: Sprint, by: "endDate" | "startDate"): number {
  const primary = by === "endDate" ? s.endDate : s.startDate;
  const fallback = by === "endDate" ? s.startDate : s.endDate;
  return isoDayNumber(primary) ?? isoDayNumber(fallback) ?? Number.NEGATIVE_INFINITY;
}

/**
 * Sprints oldest first by `by` (the end date unless told otherwise): the
 * order velocity, trends and charts share. Undated sprints count as the
 * oldest; ties keep their stored order.
 */
export function sprintsByEndDate<T extends Sprint>(
  sprints: readonly T[],
  by: "endDate" | "startDate" = "endDate"
): T[] {
  return sprints
    .map((s, i) => ({ s, i, day: sortDay(s, by) }))
    .sort((a, b) => (a.day === b.day ? a.i - b.i : a.day - b.day))
    .map(({ s }) => s);
}

/**
 * A finished sprint: closed, with a completed number, 0 included. What the
 * team carried over or changed mid-sprint is read from every one of them,
 * also from those of a team that doesn't estimate and closes each at 0 of 0.
 */
export function isClosedSprint(s: Pick<Sprint, "status" | "pointsCompleted">): boolean {
  return (
    s.status === "completed" &&
    typeof s.pointsCompleted === "number" &&
    Number.isFinite(s.pointsCompleted)
  );
}

/**
 * A finished sprint velocity counts: one with a completed number. One closed
 * with nothing planned and nothing done (a shutdown week, a placeholder, a
 * team that doesn't estimate) says nothing about pace, so it isn't a 0:
 * counted, a single one pulled a steady 30 down to 20, and a team without
 * estimates was told to expect 0 points. 20 planned and 0 done is a real 0.
 */
export function countsForVelocity(
  s: Pick<Sprint, "status" | "pointsPlanned" | "pointsCompleted">
): boolean {
  return (
    isClosedSprint(s) &&
    (s.pointsCompleted !== 0 || (Number.isFinite(s.pointsPlanned) && s.pointsPlanned > 0))
  );
}

/**
 * A finished sprint the team pointed: a positive commitment and a completed
 * number. A sprint closed with 0 committed points (a team that doesn't
 * estimate, or a placeholder) would read as 0% predictable or skew a
 * per-person rate, so trends and the health dashboard leave it out.
 */
export function isPointedSprint(s: Sprint): boolean {
  return countsForVelocity(s) && Number.isFinite(s.pointsPlanned) && s.pointsPlanned > 0;
}

/** Under this share of its commitment, a sprint fell well short of it. */
export const SHORT_OF_PLAN = 0.85;

/**
 * The last three pointed sprints, when each of them finished under 85% of
 * its commitment; null otherwise. One rule for the alert that says so and
 * for the Team Dashboard's Predictability light, which was green beside it.
 */
export function threeShortSprints(sprints: readonly Sprint[]): Sprint[] | null {
  const finished = sprintsByEndDate(sprints.filter((s) => s.status === "completed"));
  const last3 = finished.filter(isPointedSprint).slice(-3);
  return last3.length === 3 &&
    // A team that no longer commits to points isn't warned about old sprints.
    last3[2] === finished[finished.length - 1] &&
    last3.every((s) => (s.pointsCompleted as number) / s.pointsPlanned < SHORT_OF_PLAN)
    ? last3
    : null;
}

function windowOf(requested: number | undefined, fallback: number): number {
  if (requested === Number.POSITIVE_INFINITY) return requested;
  return typeof requested === "number" && Number.isFinite(requested) && requested >= 1
    ? Math.floor(requested)
    : fallback;
}

/**
 * Velocity over the latest `window` completed sprints that have completed
 * points, latest by `by` (undated sprints count as the oldest; ties keep
 * their stored order).
 */
export function velocity(sprints: readonly Sprint[], options: VelocityOptions = {}): Velocity {
  const { window: requested = DEFAULT_VELOCITY_WINDOW, by = "endDate" } = options;
  const window = windowOf(requested, DEFAULT_VELOCITY_WINDOW);
  const finished = sprintsByEndDate(sprints.filter(countsForVelocity), by);
  const used = window === Number.POSITIVE_INFINITY ? finished : finished.slice(-window);
  const points = used.map((s) => s.pointsCompleted as number);
  const unpointed = finished.length === 0 ? sprints.filter(isClosedSprint).length : 0;
  return {
    average:
      points.length === 0
        ? null
        : roundedVelocity(points.reduce((a, b) => a + b, 0) / points.length, points),
    count: points.length,
    points,
    sprintIds: used.map((s) => s.id),
    ...(unpointed > 0 ? { unpointed } : {}),
  };
}

/**
 * The velocity as it stood after each finished sprint, oldest first: the
 * mean of that sprint and the `window - 1` finished before it (fewer at the
 * start). For a rolling-average line on a velocity chart.
 */
export function rollingVelocity(
  sprints: readonly Sprint[],
  window: number = DEFAULT_VELOCITY_WINDOW,
  by: "endDate" | "startDate" = "endDate"
): { sprintId: string; average: number }[] {
  const w = windowOf(window, DEFAULT_VELOCITY_WINDOW);
  const finished = sprintsByEndDate(sprints.filter(countsForVelocity), by);
  return finished.map((s, i) => {
    const used = finished.slice(w === Number.POSITIVE_INFINITY ? 0 : Math.max(0, i - w + 1), i + 1);
    const points = used.map((x) => x.pointsCompleted as number);
    const sum = points.reduce((a, x) => a + x, 0);
    return { sprintId: s.id, average: roundedVelocity(sum / used.length, points) };
  });
}

/* ── Predictability ──────────────────────────────────────────────────── */

/** How many pointed sprints predictability looks at unless told otherwise. */
export const DEFAULT_PREDICTABILITY_WINDOW = 6;

export interface SprintSayDo extends SayDo {
  sprintId: string;
  name: string;
  endDate: string;
}

/**
 * How far from its commitment a sprint can land while the plan still told
 * the team what to expect: 70–130% of it. A steady team's velocity varies by
 * 15–20% from sprint to sprint, and its plan with it, so about half its
 * sprints land outside 90–110%.
 */
export const NEAR_PLAN = 0.3;

export interface Predictability {
  /** % of the window's pointed sprints that met their commitment (90–110%); null with none. */
  pct: number | null;
  /** % of them that landed within NEAR_PLAN of it (70–130%); null with none. */
  nearPct: number | null;
  /** Everything they completed ÷ everything they committed, as a %; null with none. */
  totalPct: number | null;
  /** Mean say/do % across them; null with none. */
  meanSayDoPct: number | null;
  /** Pointed sprints it looked at. */
  count: number;
  byGrade: Record<SayDoGrade, number>;
  /** The sprints, oldest first by end date. */
  sprints: SprintSayDo[];
}

/**
 * How predictable the team is: of the latest `window` pointed sprints
 * (default 6), how many met their commitment, how many landed near it, and
 * how much of it all they delivered together, with the graded say/do of
 * each. Unpointed sprints are left out (see `isPointedSprint`). Quote a
 * trend in it only from MIN_SAMPLE.trend sprints.
 */
export function predictability(
  sprints: readonly Sprint[],
  { window, by = "endDate" }: { window?: number; by?: "endDate" | "startDate" } = {}
): Predictability {
  const w = windowOf(window, DEFAULT_PREDICTABILITY_WINDOW);
  const pointed = sprintsByEndDate(sprints.filter(isPointedSprint), by);
  const used = w === Number.POSITIVE_INFINITY ? pointed : pointed.slice(-w);
  const byGrade: Record<SayDoGrade, number> = { met: 0, close: 0, missed: 0, over: 0 };
  const rows: SprintSayDo[] = [];
  let near = 0;
  let committed = 0;
  let completed = 0;
  for (const s of used) {
    const sd = sayDoRatio(s.pointsPlanned, s.pointsCompleted);
    if (!sd) continue;
    byGrade[sd.grade]++;
    // 7 of 10 is 70% exactly, which 1 - 0.7 isn't in binary.
    if (Math.abs(sd.ratio - 1) <= NEAR_PLAN + 1e-9) near++;
    committed += s.pointsPlanned;
    completed += sd.ratio * s.pointsPlanned;
    rows.push({ ...sd, sprintId: s.id, name: s.name, endDate: s.endDate });
  }
  const count = rows.length;
  return {
    pct: count === 0 ? null : Math.round((byGrade.met / count) * 100),
    nearPct: count === 0 ? null : Math.round((near / count) * 100),
    totalPct: count === 0 ? null : Math.round((completed / committed) * 100),
    meanSayDoPct: count === 0 ? null : Math.round(rows.reduce((a, r) => a + r.pct, 0) / count),
    count,
    byGrade,
    sprints: rows,
  };
}

/* ── One sprint's status ─────────────────────────────────────────────── */

/**
 * Remaining, completed and scope for days 0..last logged day, carrying the
 * previous reading over days with no entry. Empty when nothing is logged.
 */
export function denseSeries(
  sprint: Pick<Sprint, "pointsPlanned">,
  series: SprintSeries | undefined
): { remaining: number[]; completed: number[]; scope: number[] } {
  const last = lastLoggedDay(series);
  const out = { remaining: [] as number[], completed: [] as number[], scope: [] as number[] };
  if (last === null) return out;
  let rem: number = sprint.pointsPlanned || scopeAt(sprint, series, 0);
  let done = 0;
  for (let day = 0; day <= last; day++) {
    const r = remainingAt(sprint, series, day);
    const c = completedAt(sprint, series, day);
    if (r !== null) rem = r;
    if (c !== null) done = c;
    out.remaining.push(rem);
    out.completed.push(done);
    out.scope.push(scopeAt(sprint, series, day));
  }
  return out;
}

export interface SprintStatus {
  /** Days from start to end; the ideal line reaches 0 on this day. */
  lengthDays: number;
  /** Last day with a reading, or null when nothing is logged yet. */
  lastDay: number | null;
  loggedDays: number;
  committed: number;
  scopeNow: number;
  /** Scope now minus the plan, or without one the starting scope (positive: scope was added). */
  scopeChange: number;
  done: number | null;
  remaining: number | null;
  percentDone: number | null;
  /** Where the ideal line is on the last logged day. */
  idealRemaining: number | null;
  /** Remaining minus ideal (positive: behind). */
  gap: number | null;
  onTrack: boolean | null;
  /** Day the last of the work is done on at this pace; null if it isn't going down, or the sprint is closed. */
  projectedFinishDay: number | null;
  /** Why there is no finish day while points are left, when there is a reason to give. */
  noProjection: NoProjection | null;
  willFinishOnTime: boolean | null;
  averageRating: number | null;
}

export interface SprintStatusOptions {
  /** Count the ideal line and the projection in working days. */
  calendar?: WorkingCalendar;
}

/** The hub's numbers for one sprint. */
export function sprintStatus(
  sprint: Sprint,
  series: SprintSeries | undefined,
  { calendar }: SprintStatusOptions = {}
): SprintStatus {
  const lengthDays = sprintLengthDays(sprint);
  const dense = denseSeries(sprint, series);
  const lastDay = dense.remaining.length > 0 ? dense.remaining.length - 1 : null;
  const committed = sprint.pointsPlanned;
  const scopeNow = lastDay === null ? committed : dense.scope[lastDay];
  // Without a commitment the sprint is held to the scope it started with (./burn idealBase).
  const base = committed > 0 || lastDay === null ? committed : dense.scope[0];

  let idealRemaining: number | null = null;
  let behind: number | null = null;
  let projectedFinishDay: number | null = null;
  let noProjection: NoProjection | null = null;
  let willFinishOnTime: boolean | null = null;
  let remaining: number | null = null;
  let done: number | null = null;
  if (lastDay !== null) {
    remaining = dense.remaining[lastDay];
    done = dense.completed[lastDay];
    // tool.burndown.compute with sprintDays = lengthDays + 1: the ideal line
    // runs from the plan (or that scope) on day 0 to 0 on day lengthDays.
    idealRemaining = idealRemainingAt(sprint, base, lastDay, calendar);
    behind = gap(remaining, idealRemaining);
    // One reading a working day, and only real ones: neither a weekend nor a
    // day nobody logged is a day without progress. Each is the end of its
    // day, with the plan before the first (lib/sprints/burn trendPoints),
    // and what is left counts today's scope (its paceLeft).
    const plan = scopeAt(sprint, series, 0);
    const counted = (scope: number) => paceScope(scope, plan, scopeNow);
    const leftBy = new Map<number, number>();
    const doneBy = new Map<number, number>();
    for (let d = 0; d <= lastDay; d++) {
      const x = elapsedWorkingDays(sprint, d + 1, calendar);
      const y = remainingAt(sprint, series, d);
      const scope = scopeAt(sprint, series, d);
      if (y === null) continue;
      const entry = dayEntry(series, d);
      const doneTyped = entry?.completed != null;
      const at = { remaining: y, done: completedAt(sprint, series, d), scope, doneTyped };
      const typed = entry?.remaining != null;
      if (leftBy.size === 0 && startsFromPlan(at, typed, committed)) {
        leftBy.set(0, counted(plan));
        doneBy.set(0, 0);
      }
      leftBy.set(x, addPoints(y, addPoints(counted(scope), -scope)));
      doneBy.set(x, doneForPace(at) ?? 0);
    }
    const pointsOf = (by: Map<number, number>) => Array.from(by, ([x, y]) => ({ x, y }));
    if (remaining <= 0) {
      projectedFinishDay = lastDay;
      willFinishOnTime = lastDay <= lengthDays;
    } else if (sprint.status === "completed" || sprint.status === "cancelled") {
      // Over: there is nothing left to project.
      willFinishOnTime = sprint.status === "completed" ? false : null;
    } else {
      // Off the points done, so scope added along the way is not a stall.
      noProjection = noProjectionYet(pointsOf(doneBy), {
        target: Math.max(scopeNow, done + 1),
        workingDays: usesWorkingDays(sprint, calendar),
      });
      const finish = noProjection ? null : projectFinish(pointsOf(leftBy));
      if (finish !== null) {
        projectedFinishDay = finishDayFor(sprint, finish, calendar);
        willFinishOnTime = projectedFinishDay <= lengthDays;
      }
    }
  }

  return {
    lengthDays,
    lastDay,
    loggedDays: loggedDayCount(series),
    committed,
    scopeNow,
    scopeChange: addPoints(scopeNow, -base),
    done,
    remaining,
    percentDone: done === null ? null : completionPct(done, scopeNow),
    idealRemaining: idealRemaining === null ? null : round1(idealRemaining),
    gap: behind,
    onTrack: behind === null ? null : behind <= 0,
    projectedFinishDay,
    noProjection,
    willFinishOnTime,
    averageRating: averageRating(series),
  };
}
