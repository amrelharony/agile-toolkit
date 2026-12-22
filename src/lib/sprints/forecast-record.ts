/**
 * How the item forecast would have done so far: a walk-forward check on the
 * team's own history.
 *
 * Stepping back from the latest complete week in blocks of `ahead` weeks, it
 * makes the forecast the page would have made at the start of each block,
 * from the weeks before it only, then compares it with what was finished in
 * the block. The blocks don't overlap, so one good or bad stretch counts
 * once. The same check on 25 teams is written up in ASOS's "The Full Monte"
 * (2023): https://medium.com/asos-techblog/the-full-monte-901d721b8532
 *
 * "At least 9 items in 85% of runs" should hold in about 85% of blocks. How
 * often it should hold exactly comes from the runs themselves (a count is a
 * whole number, so 88% of them may finish 9 or more), and the verdict is a
 * binomial tail over those chances: it says the forecast is off only when a
 * sound one would miss by this much less than 5% of the time.
 *
 * It checks the pace, not the scope: items added along the way still move a
 * "when will it be done" date.
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import {
  MIN_WEEKS,
  throughputForecast,
  weekEnd,
  type HowManyAnswer,
} from "@/lib/sprints/throughput-forecast";

/** How far ahead each past forecast looks, in weeks. */
export const RECORD_WEEKS_AHEAD = [1, 2, 4, 8] as const;
export type RecordWeeksAhead = (typeof RECORD_WEEKS_AHEAD)[number];
/** Past forecasts needed before a verdict. */
export const RECORD_MIN_CHECKS = MIN_SAMPLE.distribution;
/** The most history read, in weeks (two years). */
export const RECORD_HISTORY_WEEKS = 104;

/** Runs per past forecast: its two counts settle well before the page's 10,000. */
const ITERATIONS = 4000;
/** A verdict needs a result this unlikely from a sound forecast. */
const ALPHA = 0.05;

export interface PastForecast {
  /** The first and last week forecast, as the history labels them. */
  from: string;
  to: string;
  /** Weeks of history it was made from. */
  weeksUsed: number;
  /** At least this many in half the runs, and in 85% of them. */
  p50: number;
  p85: number;
  /** The share of runs that reached each count. */
  chance50: number;
  chance85: number;
  /** What the team finished. */
  finished: number;
}

export type RecordVerdict = "too-few" | "holds" | "too-hopeful" | "too-careful";

export interface ForecastRecord {
  ahead: number;
  /** Oldest first. */
  checks: PastForecast[];
  /** Checks where at least the P50 / P85 count was finished, and how many to expect. */
  met50: number;
  met85: number;
  expected50: number;
  expected85: number;
  verdict: RecordVerdict;
}

const reached = (how: HowManyAnswer, items: number) => {
  let runs = 0;
  let all = 0;
  for (const h of how.histogram) {
    all += h.count;
    if (h.items >= items) runs += h.count;
  }
  return all > 0 ? runs / all : 0;
};

/** The chance of each count of successes, for independent tries with their own chances. */
function successes(chances: readonly number[]): number[] {
  let dist = [1];
  for (const p of chances) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((q, k) => {
      next[k] += q * (1 - p);
      next[k + 1] += q * p;
    });
    dist = next;
  }
  return dist;
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

function verdictOf(record: Omit<ForecastRecord, "verdict">): RecordVerdict {
  const { checks, met50, met85 } = record;
  if (checks.length < RECORD_MIN_CHECKS) return "too-few";
  const at85 = successes(checks.map((c) => c.chance85));
  const at50 = successes(checks.map((c) => c.chance50));
  // Two chances to be called too hopeful share the 5%.
  if (sum(at85.slice(0, met85 + 1)) < ALPHA / 2 || sum(at50.slice(0, met50 + 1)) < ALPHA / 2) {
    return "too-hopeful";
  }
  return sum(at50.slice(met50)) < ALPHA ? "too-careful" : "holds";
}

/**
 * The record from every complete week on file, oldest first. `window` is how
 * many weeks each forecast reads (the page's own setting; all of them when
 * left out). A start with too little history, or with nothing finished in
 * it, had no forecast to check.
 */
export function forecastRecord(
  history: readonly { label: string; value: number }[],
  { ahead, window = Infinity }: { ahead: number; window?: number }
): ForecastRecord {
  const checks: PastForecast[] = [];
  const step = Math.max(1, Math.floor(ahead));
  for (let at = history.length - step; at >= MIN_WEEKS; at -= step) {
    const before = history.slice(Math.max(0, at - window), at).map((w) => w.value);
    // The dates only carry the number of weeks: any start gives the same counts.
    const start = "2000-01-03";
    const how = throughputForecast({
      samples: before,
      start,
      target: weekEnd(start, step),
      iterations: ITERATIONS,
    }).howMany;
    if (!how) continue;
    const block = history.slice(at, at + step);
    checks.unshift({
      from: block[0].label,
      to: block[block.length - 1].label,
      weeksUsed: before.length,
      p50: how.p50,
      p85: how.p85,
      chance50: reached(how, how.p50),
      chance85: reached(how, how.p85),
      finished: sum(block.map((w) => w.value)),
    });
  }
  const record = {
    ahead: step,
    checks,
    met50: checks.filter((c) => c.finished >= c.p50).length,
    met85: checks.filter((c) => c.finished >= c.p85).length,
    expected50: sum(checks.map((c) => c.chance50)),
    expected85: sum(checks.map((c) => c.chance85)),
  };
  return { ...record, verdict: verdictOf(record) };
}

/** The furthest look ahead, up to 4 weeks, with enough checks for a verdict; else 1. */
export function defaultWeeksAhead(weeks: number): RecordWeeksAhead {
  const fits = RECORD_WEEKS_AHEAD.filter(
    (a) => a <= 4 && Math.floor((weeks - MIN_WEEKS) / a) >= RECORD_MIN_CHECKS
  );
  return fits[fits.length - 1] ?? 1;
}

/** Weeks of history needed for a verdict that far ahead. */
export function weeksForRecord(ahead: number): number {
  return MIN_WEEKS + ahead * RECORD_MIN_CHECKS;
}

/** The record in words: the count first, then what to do about it. */
export function recordText(record: ForecastRecord): string {
  const n = record.checks.length;
  if (record.verdict === "too-few") return "";
  const held = `The team finished at least the Commit (P85) count in ${record.met85} of ${plural(n, "past forecast")}, and at least the coin-flip count in ${record.met50}. A sound forecast would manage about ${Math.round(record.expected85)} and ${Math.round(record.expected50)}.`;
  switch (record.verdict) {
    case "too-hopeful":
      return `${held} It has been too hopeful for this team: commit to the Safe (P95) numbers for now, and look for what slowed those weeks, such as unplanned work or a smaller team. If the slower pace is here to stay, forecast from fewer weeks.`;
    case "too-careful":
      return `${held} It has been too careful, which often means the team has sped up: a shorter history may fit better.`;
    default:
      return `${held} Nothing here says to distrust it${n < 10 ? ", though this few checks would only show a large error" : ""}.`;
  }
}

/** "2026-W40 to W43", or the one week. */
export function blockLabel({ from, to }: Pick<PastForecast, "from" | "to">): string {
  if (from === to) return from;
  // The same year, or "Week 5 to 8" for typed weeks.
  const shared = /^(\d{4}-|Week )/.exec(from)?.[0];
  return `${from} to ${shared && to.startsWith(shared) ? to.slice(shared.length) : to}`;
}
