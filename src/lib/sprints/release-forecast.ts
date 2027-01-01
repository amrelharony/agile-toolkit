/**
 * The Release Planner's Monte Carlo and the two questions it answers:
 *
 *   - "When will it be done?"  sprints needed per run, as P50/P75/P85/P95;
 *   - "By <date>?"             the chance of finishing by then, and the
 *                              scope the team can count on by then (P50
 *                              and P85).
 *
 * Each run replays the team's history: it draws a past sprint's points at
 * random, sprint after sprint, until the scope is covered. A sprint that
 * delivered 0 is drawn like any other (the shared `runMonteCarlo` drops
 * zero draws, which is right for throughput counts but makes a release
 * forecast optimistic), so this module runs its own loop.
 *
 * A sprint ahead that loses days to the team's holidays delivers that much
 * less of what was drawn (`periodShares`). Past ones are put on a full
 * sprint (next-sprint's pointsAtLength), so without it a closure before the
 * target cost the team in its history and nothing in its plan: with 24
 * December to 1 January off, 200 points at 30 a sprint were "very likely" by
 * a Friday that no run can make.
 *
 * Shared by the Release Planner and tool.release_planner.forecast, so an
 * agent gets the page's numbers.
 *
 * The generator is seeded, so the same inputs give the same numbers on
 * every render: an unrelated edit no longer nudges the dates by a sprint.
 * Percentiles use the nearest-rank rule of `percentile` in
 * lib/sprints/metrics; a run that never finishes ranks after every run
 * that does, instead of being dropped.
 */

import { format } from "date-fns";
import { normalizedPoints } from "./plan";
import { listAnd, plural } from "@/lib/charts/chart-text";
import {
  DEFAULT_CALENDAR,
  countWorkingDays,
  holidayBreaks,
  isWorkingDay,
  isoDayNumber,
  isoFromDayNumber,
  normalizeHolidays,
  type WorkingCalendar,
} from "@/lib/sprints/calendar";

export const ITERATIONS = 10_000;
/** A run still short of the scope after this many sprints counts as never finishing. */
export const MAX_SPRINTS = 500;

/*
 * What a forecast takes, for the page's fields (release-planner/validate)
 * and tool.release_planner.forecast's schema alike, so an agent can ask for
 * every forecast the page shows and none it refuses. The sample's minimum
 * is MIN_SAMPLE.forecast (lib/analytics/min-sample) on both.
 */
/** Days per sprint: whole days, 1 to 90. */
export const SPRINT_LENGTH_DAYS = { min: 1, max: 90 } as const;
/** The expected scope change, in percent: −90 (a cut) to +300. */
export const SCOPE_CHANGE_PCT = { min: -90, max: 300 } as const;
const SEED = 0x5eed;

export interface SimulationOptions {
  iterations?: number;
  seed?: number;
  maxSprints?: number;
  /** How much of a full sprint each one ahead is (`periodShares`); whole without it, and past its end. */
  shares?: readonly number[];
  /**
   * How often each past sprint is drawn: its working days, when lengths
   * differ. Three days stretched to ten say less about a sprint than ten did.
   * All alike without it.
   */
  weights?: readonly number[];
}

/**
 * Each run gets a fixed block of the seeded mulberry32 sequence. The
 * scope forecast can stop as soon as the work is done, while the target
 * forecast always draws to the deadline. Starting the next run at the same
 * place keeps their histories identical, even when the scope changes.
 */
function seeded(seed: number, run: number, maxSprints: number): () => number {
  const step = 0x6d2b79f5;
  const offset = run * Math.max(MAX_SPRINTS, maxSprints);
  let a = ((seed >>> 0 || 0x9e3779b9) + Math.imul(step, offset)) | 0;
  return () => {
    a = (a + step) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Nearest rank on an ascending list: the smallest value with at least p% at or below it. */
function rankAt(sorted: ArrayLike<number>, p: number): number {
  const rank = Math.ceil((Math.min(100, Math.max(0, p)) / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** What a run draws its sprints from: 0 or more points each, as often as they weigh. */
function drawsFrom(
  samples: readonly number[],
  weights?: readonly number[]
): { values: number[]; draw: (rng: () => number) => number } {
  const values: number[] = [];
  const upTo: number[] = [];
  let total = 0;
  samples.forEach((v, i) => {
    const weight = weights?.[i] ?? 1;
    if (!(Number.isFinite(v) && v >= 0 && weight > 0)) return;
    values.push(v);
    total += weight;
    upTo.push(total);
  });
  const even = upTo.every((t, i) => t === upTo[0] * (i + 1));
  return {
    values,
    draw: (rng) => {
      if (even) return values[Math.floor(rng() * values.length)];
      const at = rng() * total;
      let i = 0;
      while (i < values.length - 1 && upTo[i] <= at) i++;
      return values[i];
    },
  };
}

/**
 * What still counts as scope left over in a run: more than a billionth of
 * the scope. Decimal points don't add up exactly in floating point (101
 * minus ten draws of 10.1 leaves 1e-14), and a residue like that used to
 * count as one more sprint in every run that landed on the scope. The
 * rounding error of 500 sprints' draws stays far below this margin, and a
 * real remainder (a tenth of a point, say) far above it.
 */
const leftOver = (scope: number) => scope * 1e-9;

/**
 * The scope a forecast runs on: the points after the expected change (a
 * percent of them, negative for a cut). Preserve fractions when deciding
 * whether another sprint is needed. The page and forecast action accept
 * any positive scope, including a fraction smaller than one tenth.
 */
export function effectiveScope(
  points: number | null,
  changePct: number | null | undefined
): number | null {
  if (points === null || !Number.isFinite(points) || points <= 0) return null;
  const pct = changePct != null && Number.isFinite(changePct) ? changePct : 0;
  if (pct === 0) return points;
  const adjusted = normalizedPoints((points * (100 + pct)) / 100);
  return adjusted > 0 ? adjusted : null;
}

export interface SprintForecast {
  scope: number;
  iterations: number;
  /** Runs per sprint count, ascending; runs that never finished are left out. */
  histogram: { sprints: number; count: number }[];
  /** Sprints needed at each confidence; null when that many runs never finish. */
  p50: number | null;
  p75: number | null;
  p85: number | null;
  p95: number | null;
  /** Runs still short of the scope after `maxSprints`. */
  unfinished: number;
  /** Sprints needed per run, ascending (Infinity for a run that never finished). */
  runs: Float64Array;
}

/**
 * Sprints needed to deliver `scope`, over `iterations` runs. Null without a
 * scope or without a sample. When every sampled sprint delivered 0, every
 * run is unfinished and the percentiles are null.
 */
export function simulateRelease(
  scope: number,
  samples: readonly number[],
  {
    iterations = ITERATIONS,
    seed = SEED,
    maxSprints = MAX_SPRINTS,
    shares = [],
    weights,
  }: SimulationOptions = {}
): SprintForecast | null {
  const { values, draw } = drawsFrom(samples, weights);
  if (!(scope > 0) || values.length === 0 || iterations < 1) return null;
  const runs = new Float64Array(iterations);
  let unfinished = 0;
  const neverDone = values.every((v) => v === 0);
  const margin = leftOver(scope);
  for (let i = 0; i < iterations; i++) {
    if (neverDone) {
      runs[i] = Number.POSITIVE_INFINITY;
      unfinished++;
      continue;
    }
    const rng = seeded(seed, i, maxSprints);
    let left = scope;
    let sprints = 0;
    while (left > margin && sprints < maxSprints) {
      left -= draw(rng) * (shares[sprints] ?? 1);
      sprints++;
    }
    if (left > margin) {
      runs[i] = Number.POSITIVE_INFINITY;
      unfinished++;
    } else {
      runs[i] = sprints;
    }
  }
  runs.sort();

  const counts = new Map<number, number>();
  for (let i = 0; i < runs.length; i++) {
    if (Number.isFinite(runs[i])) counts.set(runs[i], (counts.get(runs[i]) ?? 0) + 1);
  }
  const at = (p: number) => {
    const v = rankAt(runs, p);
    return Number.isFinite(v) ? v : null;
  };
  return {
    scope,
    iterations,
    histogram: Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([sprints, count]) => ({ sprints, count })),
    p50: at(50),
    p75: at(75),
    p85: at(85),
    p95: at(95),
    unfinished,
    runs,
  };
}

/** Share of runs (0–1) done within `sprints` sprints. */
export function chanceWithin(forecast: SprintForecast, sprints: number): number {
  if (forecast.iterations === 0 || !(sprints >= 1)) return 0;
  // Runs are ascending, so count until the first one that takes longer.
  let done = 0;
  while (done < forecast.runs.length && forecast.runs[done] <= sprints) done++;
  return done / forecast.iterations;
}

export interface Deliverable {
  /** Points delivered in at least half the runs. */
  p50: number;
  /** Points delivered in at least 85% of the runs: the amount to promise. */
  p85: number;
  /**
   * Set when the date is more than MAX_SPRINTS sprints away: the runs stop
   * there, so these are the points of that many sprints, not all of them.
   */
  cappedAt?: number;
}

/** Points the team delivers in `sprints` sprints; null without a sample or a sprint. */
export function deliverableIn(
  samples: readonly number[],
  sprints: number,
  {
    iterations = ITERATIONS,
    seed = SEED,
    maxSprints = MAX_SPRINTS,
    shares = [],
    weights,
  }: SimulationOptions = {}
): Deliverable | null {
  const { values, draw } = drawsFrom(samples, weights);
  const asked = Math.floor(sprints);
  const n = Math.min(asked, maxSprints);
  if (values.length === 0 || !(n >= 1) || iterations < 1) return null;
  const sums = new Float64Array(iterations);
  for (let i = 0; i < iterations; i++) {
    const rng = seeded(seed, i, maxSprints);
    // Compensate for addition error over long horizons. Only the two
    // reported totals need formatting, never the individual sprint draws.
    let sum = 0;
    let correction = 0;
    for (let s = 0; s < n; s++) {
      const points = draw(rng) * (shares[s] ?? 1) - correction;
      const next = sum + points;
      correction = next - sum - points;
      sum = next;
    }
    sums[i] = sum;
  }
  sums.sort();
  // Read the nearest rank from the high end. If exactly 17 of 20 runs
  // reach a point, a promise of one point meets the 85% threshold.
  const atLeast = (pct: number) =>
    normalizedPoints(sums[sums.length - Math.ceil((pct / 100) * sums.length)]);
  return {
    p50: atLeast(50),
    p85: atLeast(85),
    ...(asked > maxSprints ? { cappedAt: maxSprints } : {}),
  };
}

/* ── Dates ───────────────────────────────────────────────────────────── */

/** `iso` moved by `days` calendar days; "" when `iso` isn't a date. */
export function addDaysIso(iso: string, days: number): string {
  const n = isoDayNumber(iso);
  return n === null ? "" : isoFromDayNumber(n + Math.round(days));
}

/**
 * The last working day of the `n`-th of the periods (sprints, weeks) that
 * follow each other every `days` calendar days from `start`: a two-week
 * sprint that starts on a Monday ends on its second Friday. A period without
 * a working day ends on its last day.
 *
 * The date used to be `start + n × days`, the Monday after. A team asked
 * about the Friday its fourth sprint ends then heard that three fit, and a
 * chance of 0% where the Saturday had 72%.
 */
export function periodEnd(
  start: string,
  n: number,
  days: number,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): string {
  const first = isoDayNumber(start);
  if (first === null) return "";
  if (!(n >= 1) || !(days >= 1)) return isoFromDayNumber(first);
  const last = first + Math.round(n) * Math.round(days) - 1;
  for (let day = last; day > last - Math.round(days); day--) {
    const iso = isoFromDayNumber(day);
    if (isWorkingDay(iso, calendar)) return iso;
  }
  return isoFromDayNumber(last);
}

/**
 * How many of those periods are over by the end of `target`: `periodEnd` of
 * the last one is on or before it. 0 when none is, or a date is missing.
 */
export function periodsUntil(
  start: string,
  target: string,
  days: number,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): number {
  const a = isoDayNumber(start);
  const b = isoDayNumber(target);
  if (a === null || b === null || !(days >= 1) || b < a) return 0;
  const whole = Math.floor((b - a + 1) / Math.round(days));
  // One more when only days off are left of it.
  const next = isoDayNumber(periodEnd(start, whole + 1, days, calendar)) as number;
  return next <= b ? whole + 1 : whole;
}

/**
 * How much of a full period each of the ones ahead is, once the team's
 * holidays are taken out: 0.3 for a two-week sprint that loses seven of its
 * ten working days, 0 for one that is all holiday. In order from the first;
 * the periods after the last in the list are whole.
 */
export function periodShares(
  start: string,
  days: number,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): number[] {
  const first = isoDayNumber(start);
  const length = Math.round(days);
  if (first === null || !(length >= 1)) return [];
  const week = { ...calendar, holidays: [] };
  const lost: number[] = [];
  for (const day of normalizeHolidays(calendar.holidays)) {
    const n = isoDayNumber(day) as number;
    if (n < first || !isWorkingDay(day, week)) continue;
    const k = Math.floor((n - first) / length);
    while (lost.length <= k) lost.push(0);
    lost[k]++;
  }
  return lost.map((off, k) => {
    const from = first + k * length;
    return off === 0 ? 1 : 1 - off / countWorkingDays(from, from + length, week);
  });
}

/** What the team's holidays take out of a forecast, in days and in words. */
export interface DaysOff {
  /** Working days lost. */
  days: number;
  /** "7 working days (Dec 24, 2026 to Jan 1, 2027)". */
  text: string;
}

/** Breaks named before the rest are only counted. */
const BREAKS_NAMED = 3;

/** The holidays from `from` to `until`, both included, that fall on a working day; null when none does. */
export function daysOffAhead(
  from: string,
  until: string,
  calendar: WorkingCalendar = DEFAULT_CALENDAR
): DaysOff | null {
  const inside = normalizeHolidays(calendar.holidays).filter((day) => day >= from && day <= until);
  const breaks = holidayBreaks({ ...calendar, holidays: inside }).filter((b) => b.workingDays > 0);
  const days = breaks.reduce((n, b) => n + b.workingDays, 0);
  if (days === 0) return null;
  const names = breaks
    .slice(0, BREAKS_NAMED)
    .map((b) =>
      b.from === b.to ? formatDay(b.from) : `${formatDay(b.from)} to ${formatDay(b.to)}`
    );
  const more = breaks.length - names.length;
  if (more > 0) names.push(plural(more, "more break", "more breaks"));
  return { days, text: `${plural(days, "working day")} (${listAnd(names)})` };
}

/** The last working day of the `sprints`-th sprint from `start`. */
export function finishDate(
  start: string,
  sprints: number,
  lengthDays: number,
  calendar?: WorkingCalendar
): string {
  return periodEnd(start, sprints, lengthDays, calendar);
}

/** Whole sprints that are over by the end of `target`; 0 when none fits (or a date is missing). */
export function sprintsUntil(
  start: string,
  target: string,
  lengthDays: number,
  calendar?: WorkingCalendar
): number {
  return periodsUntil(start, target, lengthDays, calendar);
}

/** "Jun 7, 2027"; "—" for a missing date. */
export function formatDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "—";
  // A local calendar date: `new Date("2027-06-07")` is UTC midnight, a day
  // early anywhere west of UTC.
  return format(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), "MMM d, yyyy");
}
