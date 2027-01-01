/**
 * The Release Planner's "count items" forecast: from how many items the
 * team finished each week, three questions, each by Monte Carlo:
 *
 *   - "When will N items be done?"   weeks needed per run, P50/P85/P95,
 *                                    and the chance of making a date;
 *   - "How many items by <date>?"    the items finished per run in the
 *                                    weeks up to it: "at least" P50/P85/P95;
 *   - "Where does the date cut?"     an ordered list of features, the
 *                                    dates each is done by (P50 and P85,
 *                                    counting the ones before it), and the
 *                                    line the target date draws through them.
 *
 * Weekly throughput is counted the way the flow tools count it
 * (lib/flow `throughputByWeek`, local days, ISO weeks), over complete weeks
 * only: the week in progress is left out, and quiet weeks between the first
 * finish and last week count as 0. Each run replays that history, drawing a
 * past week at random, week after week. A week with nothing finished is
 * drawn like any other (the shared `simulateThroughputCompletion` drops zero
 * draws, which makes a forecast optimistic), so this module runs its own
 * loop, seeded (lib/utils/random), so the same inputs give the same dates
 * on every render.
 *
 * A week ahead that loses days to the team's holidays finishes fewer: each
 * item drawn for it stays with the share of the week that is left, so a
 * closed week finishes none. A week behind that lost more than half its days
 * isn't drawn at all, or the same break would count twice; one that lost a
 * day or two stays as counted, which makes the forecast a little careful.
 *
 * Every answer is read from the same runs. Run i draws its weeks from its
 * own seed (`<seed>:<i>`), so its path is the same whichever question reads
 * it and however far: the week it reaches N items ("when"), the items it
 * has by the target ("how many") and its week for each feature (the cut
 * line) are one path. So "at least 16 items by the target in 85% of runs",
 * a P85 date for 16 items on or before the target and a cut-line row at 16
 * above the line always go together, and a feature added at the end of the
 * list leaves the rows above it as they were.
 *
 * In the cut line, run i's week for feature 2 is never before its week for
 * feature 1, so the dates go up the list. Every feature passed in gets a
 * row, in order: one with no items left (an epic whose stories are all
 * done) is done when the ones before it are, so the rows stay in step with
 * the list a page shows.
 *
 * Shared by the Release Planner and tool.release_planner.throughput_forecast.
 */

import { addDays, throughputByWeek, weekOf, type ThroughputPoint } from "@/lib/flow";
import { createRng } from "@/lib/utils/random";
import { latinCommas } from "@/lib/utils/typed-list";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { countWorkingDays, isoDayNumber, type WorkingCalendar } from "@/lib/sprints/calendar";
import {
  daysOffAhead,
  periodEnd,
  periodShares,
  periodsUntil,
  type DaysOff,
} from "@/lib/sprints/release-forecast";

export const THROUGHPUT_ITERATIONS = 10_000;
/** A run still short of the items after this many weeks counts as never finishing (10 years). */
export const MAX_WEEKS = 520;
/** The history windows the page offers, in weeks; 12 is the default. */
export const THROUGHPUT_WINDOWS = [8, 12, 26, 52] as const;
export type ThroughputWindow = (typeof THROUGHPUT_WINDOWS)[number];
export const DEFAULT_WINDOW: ThroughputWindow = 12;
/** At most this many features on the cut line. */
export const FEATURES_MAX = 30;
/** Items in one feature, at most. */
export const FEATURE_ITEMS_MAX = 1000;
/** Weeks of history needed before a forecast: MIN_SAMPLE.forecast. */
export const MIN_WEEKS = MIN_SAMPLE.forecast;

const SEED = "release-planner:throughput";

/** A finished item for counting: its local done day. */
type Done = { doneOn: string | null };

/**
 * Items finished per complete ISO week, oldest first: the `window` weeks
 * before today's week, never before the week of the first finish. Quiet
 * weeks count as 0; the week in progress isn't counted yet, nor is one the
 * team mostly had off (`calendar`): it worked under half its usual days, so a
 * card or two finished in it would read as a slow week. "No working day at
 * all" isn't enough: a team that works Sunday to Thursday always has the
 * Sunday of a closed week, the first day of its next one.
 */
export function weeklyThroughput(
  finished: readonly Done[],
  today: string,
  window: number = DEFAULT_WINDOW,
  calendar?: WorkingCalendar
): ThroughputPoint[] {
  const current = weekOf(today);
  if (!current || !(window >= 1)) return [];
  const before = finished.filter((f) => {
    const w = weekOf(f.doneOn);
    return w !== null && w < current;
  });
  const series = throughputByWeek(before);
  if (series.length === 0) return [];
  const counts = new Map(series.map((p) => [p.label, p.value]));
  const first = series[0].label;
  const day = isoDayNumber(today) as number;
  // 1 January 1970 was a Thursday, so day 4 a Monday.
  const monday = day - ((day + 3) % 7);
  const mostlyOff = (k: number) =>
    calendar !== undefined &&
    calendar.holidays.length > 0 &&
    2 * countWorkingDays(monday - 7 * k, monday - 7 * k + 7, calendar) <
      calendar.workingDays.length;
  const out: ThroughputPoint[] = [];
  for (let k = 1; out.length < window && k <= MAX_WEEKS; k++) {
    const label = weekOf(addDays(today, -7 * k));
    if (!label || label < first) break;
    if (!mostlyOff(k)) out.unshift({ label, value: counts.get(label) ?? 0 });
  }
  return out;
}

export interface ParsedCounts {
  values: number[];
  /** Entries that aren't a whole number of items, 0 or more. */
  invalid: string[];
}

/** Weekly counts typed as "3, 5 0\n4": whole numbers, 0 or more. */
export function parseWeeklyCounts(text: string): ParsedCounts {
  const values: number[] = [];
  const invalid: string[] = [];
  for (const raw of latinCommas(text).split(/[\s,;]+/)) {
    const t = raw.trim();
    if (!t) continue;
    const n = Number(t);
    if (Number.isInteger(n) && n >= 0 && n <= 100_000) values.push(n);
    else invalid.push(t);
  }
  return { values, invalid };
}

/** The typed counts' error, or null when every entry is a whole number of items. */
export function validateWeeklyCounts(text: string): string | null {
  const { invalid } = parseWeeklyCounts(text);
  if (invalid.length === 0) return null;
  return `Each week is a whole number of items, 0 or more (not “${invalid[0]}”).`;
}

/** A count after the expected change: whole items, 1 at least while any are left. */
export function itemsAfterChange(items: number, changePct: number | null | undefined): number {
  const pct = typeof changePct === "number" && Number.isFinite(changePct) ? changePct : 0;
  return items > 0
    ? Math.max(1, Math.round(Number(((items * (100 + pct)) / 100).toPrecision(15))))
    : items;
}

/**
 * Each feature's items after the change, in order, so that they add up to
 * what the whole changes to. Rounded one by one a feature of three never
 * grew at +15% (3.45 is 3 again): ten of them stayed at 26 items under a
 * headline of 30, and the cut line promised all ten by a date the headline
 * gave a 34% chance.
 */
export function featuresAfterChange(
  items: readonly number[],
  changePct: number | null | undefined
): number[] {
  let before = 0;
  let after = 0;
  return items.map((n) => {
    before += n;
    const upTo = itemsAfterChange(before, changePct);
    const own = upTo - after;
    after = upTo;
    return own;
  });
}

/** A whole number of items, from 1; null when it isn't one. */
export function validItems(n: unknown): number | null {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 100_000 ? n : null;
}

/** How many of `n` runs make p% of them (nearest rank). */
const runsFor = (p: number, n: number) => Math.ceil((Math.min(100, Math.max(0, p)) / 100) * n);

/** Nearest rank on an ascending list: the smallest value with at least p% at or below it. */
function rankAt(sorted: ArrayLike<number>, p: number): number {
  const rank = runsFor(p, sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/**
 * Its mirror for "at least": the largest value that at least p% of the
 * runs reach. With the same runs, "at least N by week T in 85% of runs"
 * holds exactly when rankAt's P85 week for N is T or sooner.
 */
function atLeastIn(sorted: ArrayLike<number>, p: number): number {
  const rank = runsFor(p, sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, sorted.length - rank))];
}

/** Run i's draws: its own seed, so its path never depends on another run's. */
const runRng = (seed: number | string, i: number) => createRng(`${seed}:${i}`);

const usable = (samples: readonly number[]) =>
  samples.filter((v) => Number.isFinite(v) && v >= 0).map((v) => Math.floor(v));

export interface SimulationOptions {
  iterations?: number;
  seed?: number | string;
  maxWeeks?: number;
  /** How much of a full week each one ahead is (`periodShares`); whole without it. */
  shares?: readonly number[];
}

/** Past this many items the share itself says enough, without asking each one. */
const COUNTED_ONE_BY_ONE = 200;

/** What a drawn week finishes when only `share` of it is worked. */
function finishedIn(items: number, share: number, rng: () => number): number {
  if (share >= 1 || items <= 0) return items;
  if (share <= 0) return 0;
  if (items > COUNTED_ONE_BY_ONE) return Math.round(items * share);
  let finished = 0;
  for (let i = 0; i < items; i++) if (rng() < share) finished++;
  return finished;
}

/** Weeks needed at a confidence; null when that share of runs never finishes. */
export interface WeeksAt {
  p50: number | null;
  p85: number | null;
  p95: number | null;
}

interface Runs {
  /** Per threshold, the weeks each run needed, ascending (Infinity: never). */
  weeks: Float64Array[];
  iterations: number;
}

/**
 * The weeks each run needs to reach each of `thresholds` (cumulative item
 * counts, any order), all from the same draws: run i's own (runRng), so
 * adding a threshold never moves another's weeks.
 */
function runThresholds(
  thresholds: readonly number[],
  samples: readonly number[],
  {
    iterations = THROUGHPUT_ITERATIONS,
    seed = SEED,
    maxWeeks = MAX_WEEKS,
    shares = [],
  }: SimulationOptions
): Runs {
  const draws = usable(samples);
  const n = Math.max(1, Math.floor(iterations));
  const weeks = thresholds.map(() => new Float64Array(n));
  const top = Math.max(0, ...thresholds);
  const neverDone = draws.length === 0 || draws.every((d) => d === 0);
  for (let i = 0; i < n; i++) {
    const rng = runRng(seed, i);
    let done = 0;
    let week = 0;
    // The thresholds already reached in this run.
    const reached: number[] = thresholds.map((t) => (t <= 0 ? 0 : -1));
    while (done < top && week < maxWeeks && !neverDone) {
      done += finishedIn(draws[Math.floor(rng() * draws.length)], shares[week] ?? 1, rng);
      week++;
      for (let k = 0; k < thresholds.length; k++) {
        if (reached[k] < 0 && done >= thresholds[k]) reached[k] = week;
      }
    }
    for (let k = 0; k < thresholds.length; k++) {
      weeks[k][i] = reached[k] < 0 ? Number.POSITIVE_INFINITY : reached[k];
    }
  }
  for (const w of weeks) w.sort();
  return { weeks, iterations: n };
}

function weeksAt(sorted: Float64Array): WeeksAt {
  const at = (p: number) => {
    const v = rankAt(sorted, p);
    return Number.isFinite(v) ? v : null;
  };
  return { p50: at(50), p85: at(85), p95: at(95) };
}

/**
 * Share of runs (0–1) done within `weeks` weeks, to three decimals, rounded
 * down from the whole count of runs: it reaches 0.5, 0.85 or 0.95 exactly
 * when the P50, P85 or P95 week is `weeks` or sooner. Rounded to nearest,
 * 8,496 runs in 10,000 read 0.85 next to a P85 week after the target.
 */
function chanceWithin(sorted: Float64Array, weeks: number): number {
  if (sorted.length === 0 || !(weeks >= 1)) return 0;
  let done = 0;
  while (done < sorted.length && sorted[done] <= weeks) done++;
  return Math.floor((done * 1000) / sorted.length) / 1000;
}

/** Whole weeks from `start` whose last working day is on or before `target`; 0 when none fits. */
export function weeksUntil(start: string, target: string, calendar?: WorkingCalendar): number {
  return periodsUntil(start, target, 7, calendar);
}

/** The last working day of the `weeks`-th week from `start`. */
export function weekEnd(start: string, weeks: number, calendar?: WorkingCalendar): string {
  return periodEnd(start, weeks, 7, calendar);
}

export interface WhenAnswer {
  items: number;
  weeks: WeeksAt;
  /** The date each confidence lands on; null where that share never finishes. */
  dates: { p50: string | null; p85: string | null; p95: string | null };
  /** Runs per week count, ascending; runs that never finished are left out. */
  histogram: { weeks: number; count: number }[];
  /** Runs still short after `MAX_WEEKS`. */
  unfinished: number;
  /**
   * The chance (0–1) of finishing by the target date, when one is given: to
   * three decimals, rounded down, so 0.85 or more exactly when the P85 date
   * is on or before the target (and likewise at 50% and 95%).
   */
  chance: number | null;
}

export interface HowManyAnswer {
  target: string;
  /** Whole weeks between the start and the target. */
  weeks: number;
  /** The most items that half / 85% / 95% of the runs finish, at least. */
  p50: number;
  p85: number;
  p95: number;
  /** Runs per item count, ascending. */
  histogram: { items: number; count: number }[];
  /**
   * Set when the target is more than MAX_WEEKS weeks away: the runs stop
   * there, so the counts are for that many weeks, not `weeks`.
   */
  cappedAt?: number;
}

export interface CutLineRow {
  /** The feature's id, when one was passed in. */
  id?: string;
  name: string;
  items: number;
  /** Items up to and including this feature. */
  cumulative: number;
  weeks: WeeksAt;
  p50Date: string | null;
  p85Date: string | null;
  /**
   * Done by the target in 85% of runs (its commit date fits); null without a
   * target, and where an unknown count leaves it open.
   */
  inByTarget: boolean | null;
  /** Its items aren't known yet: no weeks and no dates. */
  unknown?: true;
  /** A feature before it isn't known, so its dates are the earliest it can be. */
  notBefore?: true;
}

export interface CutLine {
  target: string | null;
  rows: CutLineRow[];
  /**
   * How many features sit above the line: done by the target in 85% of the
   * runs. They are always the first ones (the dates go up the list). Null
   * without a target.
   */
  above: number | null;
}

export interface ThroughputForecastInput {
  /** Items finished per week, oldest first. */
  samples: readonly number[];
  /** Items to finish for "When will N items be done?". */
  items?: number | null;
  /** The first day of the forecast (YYYY-MM-DD). */
  start: string;
  /** The date stakeholders ask about, for "How many by then?" and the cut line. */
  target?: string | null;
  /**
   * Features in order, for the cut line: one row each (an item count that
   * isn't 1 or more counts as 0). `unknown`: nobody has counted it yet, which
   * isn't the same as nothing left.
   */
  features?: readonly { id?: string; name: string; items: number; unknown?: boolean }[];
  /**
   * The team's working week and holidays: the day a week ends, and the days
   * off ahead. Monday to Friday without it.
   */
  calendar?: WorkingCalendar;
  iterations?: number;
  seed?: number | string;
}

export interface ThroughputForecast {
  /** Weeks of history used. */
  weeksUsed: number;
  /** Enough history for a forecast (MIN_WEEKS weeks, at least one with a finish). */
  enough: boolean;
  /** Why not, when not. */
  notEnough: "few-weeks" | "nothing-finished" | null;
  /** Items per week on average, to one decimal; null without history. */
  average: number | null;
  when: WhenAnswer | null;
  howMany: HowManyAnswer | null;
  cutLine: CutLine | null;
  /** The holidays taken out, up to the last date answered; null when none falls there. */
  daysOff: DaysOff | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Items finished per week on average, to one decimal; null without history. */
export function averagePerWeek(samples: readonly number[]): number | null {
  const values = usable(samples);
  return values.length > 0 ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

function countsHistogram(values: ArrayLike<number>): { value: number; count: number }[] {
  const counts = new Map<number, number>();
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v)) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([value, count]) => ({ value, count }));
}

/**
 * Items finished per run over `weeks` weeks, ascending: the first weeks of
 * the very runs runThresholds draws (runRng), so "how many by then" and
 * "when" read one set of paths.
 */
function itemsIn(
  samples: readonly number[],
  weeks: number,
  { iterations = THROUGHPUT_ITERATIONS, seed = SEED, shares = [] }: SimulationOptions
): Float64Array {
  const draws = usable(samples);
  const n = Math.max(1, Math.floor(iterations));
  const sums = new Float64Array(n);
  const w = Math.min(Math.floor(weeks), MAX_WEEKS);
  if (draws.length === 0 || w < 1) return sums;
  for (let i = 0; i < n; i++) {
    const rng = runRng(seed, i);
    let sum = 0;
    for (let k = 0; k < w; k++) {
      sum += finishedIn(draws[Math.floor(rng() * draws.length)], shares[k] ?? 1, rng);
    }
    sums[i] = sum;
  }
  sums.sort();
  return sums;
}

/**
 * The runs behind the answers, kept by what they were run on, so a change
 * to one input doesn't rerun the simulations that don't read it: typing the
 * items left reruns "when" only, reordering features reruns the cut line
 * only, renaming one reruns nothing. A page keeps one for as long as it is
 * open; without one, every call runs everything.
 */
export type ForecastCache = Map<string, Float64Array[]>;

/** The most simulations a cache keeps (the latest used). */
const CACHE_SIZE = 6;

export function createForecastCache(): ForecastCache {
  return new Map();
}

function remembered(
  cache: ForecastCache | undefined,
  key: string,
  run: () => Float64Array[]
): Float64Array[] {
  if (!cache) return run();
  const hit = cache.get(key);
  if (hit) {
    // The latest used goes last, so the oldest is the one dropped.
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const value = run();
  cache.set(key, value);
  while (cache.size > CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return value;
}

/** The three answers from weekly throughput (see the module comment). */
export function throughputForecast(
  input: ThroughputForecastInput,
  cache?: ForecastCache
): ThroughputForecast {
  const samples = usable(input.samples);
  const shares = periodShares(input.start, 7, input.calendar);
  const opts: SimulationOptions = {
    shares,
    ...(input.iterations ? { iterations: input.iterations } : {}),
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
  };
  const average = averagePerWeek(samples);
  const notEnough: ThroughputForecast["notEnough"] =
    samples.length < MIN_WEEKS
      ? "few-weeks"
      : samples.every((v) => v === 0)
        ? "nothing-finished"
        : null;
  const base: ThroughputForecast = {
    weeksUsed: samples.length,
    enough: notEnough === null,
    notEnough,
    average,
    when: null,
    howMany: null,
    cutLine: null,
    daysOff: null,
  };
  if (notEnough) return base;

  const target = input.target && isoDayNumber(input.target) !== null ? input.target : null;
  const targetWeeks = target ? weeksUntil(input.start, target, input.calendar) : null;
  const dateAt = (w: number | null) =>
    w === null ? null : weekEnd(input.start, w, input.calendar);
  // What every simulation reads, whatever it answers.
  const drawn = `${opts.seed ?? SEED}|${opts.iterations ?? THROUGHPUT_ITERATIONS}|${samples.join(",")}|${shares.join(",")}`;

  const items = validItems(input.items ?? null);
  if (items !== null) {
    const [sorted] = remembered(
      cache,
      `when|${drawn}|${items}`,
      () => runThresholds([items], samples, opts).weeks
    );
    const weeks = weeksAt(sorted);
    let unfinished = 0;
    for (let i = 0; i < sorted.length; i++) if (!Number.isFinite(sorted[i])) unfinished++;
    base.when = {
      items,
      weeks,
      dates: {
        p50: dateAt(weeks.p50),
        p85: dateAt(weeks.p85),
        p95: dateAt(weeks.p95),
      },
      histogram: countsHistogram(sorted).map(({ value, count }) => ({ weeks: value, count })),
      unfinished,
      chance: targetWeeks === null ? null : chanceWithin(sorted, targetWeeks),
    };
  }

  if (target && targetWeeks !== null && targetWeeks >= 1) {
    const [sums] = remembered(cache, `how|${drawn}|${targetWeeks}`, () => [
      itemsIn(samples, targetWeeks, opts),
    ]);
    base.howMany = {
      target,
      weeks: targetWeeks,
      // "At least X in 85% of runs": the most that 85% of the runs reach,
      // the mirror of the P85 week, so the two answers never disagree.
      p50: atLeastIn(sums, 50),
      p85: atLeastIn(sums, 85),
      p95: atLeastIn(sums, 95),
      histogram: countsHistogram(sums).map(({ value, count }) => ({ items: value, count })),
      ...(targetWeeks > MAX_WEEKS ? { cappedAt: MAX_WEEKS } : {}),
    };
  }

  // Every feature keeps its row, so a row is never read against another
  // feature: one with nothing left adds 0 and is done with the ones before it.
  const features = (input.features ?? []).slice(0, FEATURES_MAX).map((f) => ({
    ...f,
    items: f.unknown ? 0 : (validItems(f.items) ?? 0),
  }));
  const firstUnknown = features.findIndex((f) => f.unknown);
  if (features.length > 0) {
    const cumulative: number[] = [];
    let sum = 0;
    for (const f of features) {
      sum += f.items;
      cumulative.push(sum);
    }
    const runs = remembered(
      cache,
      `cut|${drawn}|${cumulative.join(",")}`,
      () => runThresholds(cumulative, samples, opts).weeks
    );
    const rows: CutLineRow[] = features.map((f, k) => {
      const weeks: WeeksAt = f.unknown ? { p50: null, p85: null, p95: null } : weeksAt(runs[k]);
      const notBefore = firstUnknown >= 0 && k > firstUnknown && !f.unknown;
      const fits = targetWeeks !== null && weeks.p85 !== null && weeks.p85 <= targetWeeks;
      return {
        ...(f.id !== undefined ? { id: f.id } : {}),
        name: f.name,
        items: f.items,
        cumulative: cumulative[k],
        weeks,
        p50Date: dateAt(weeks.p50),
        p85Date: dateAt(weeks.p85),
        inByTarget: targetWeeks === null || f.unknown || (notBefore && fits) ? null : fits,
        ...(f.unknown ? { unknown: true as const } : {}),
        ...(notBefore ? { notBefore: true as const } : {}),
      };
    });
    base.cutLine = {
      target,
      rows,
      above: targetWeeks === null ? null : rows.filter((r) => r.inByTarget).length,
    };
  }
  const answered = [
    base.when?.dates.p95 ?? base.when?.dates.p85,
    base.howMany?.target,
    ...(base.cutLine?.rows ?? []).map((r) => r.p85Date),
  ].filter((d): d is string => Boolean(d));
  if (answered.length > 0) {
    base.daysOff = daysOffAhead(input.start, answered.sort()[answered.length - 1], input.calendar);
  }
  return base;
}

/** "3 items a week", "1 item a week". */
export function perWeekText(n: number): string {
  return `${round1(n)} ${round1(n) === 1 ? "item" : "items"} a week`;
}

/**
 * Under a "how many by the target" answer whose runs stop short of the
 * target (HowManyAnswer.cappedAt), on the page and in its export.
 */
export function cappedWeeksNote(cappedAt: number): string {
  return `The forecast stops at ${cappedAt} weeks: these counts are for the first ${cappedAt}.`;
}
