/**
 * Lasting changes in a series: where its usual level moved, and from what to
 * what. For the readings a team collects, 8 sprints to a few thousand items.
 *
 * It takes the split with the largest step between the two sides, then asks
 * how often the same readings, shuffled, show a step as large. Under 1 in 20
 * and it is a change; each side is then searched the same way. When no split
 * shows one, it looks for a stretch in the middle that differs from the rest
 * (a dip the team came back from, which a before and an after can't tell),
 * and asks for 1 in 100. The shuffles are seeded: a page says the same each
 * time.
 *
 * From 20 readings it compares their normal scores (the ranks, spread as a
 * bell curve), so skewed days and one huge item count for no more than their
 * place in the list. Under 20 it compares the values: ranks throw away how
 * far a team fell, and with 8 sprints a halved pace was then found after
 * three sprints in 21% of teams, not 56%.
 *
 * It replaced Page's CUSUM with fixed limits (0.5σ and 4σ), which was wrong
 * at both ends. Those limits are for watching a process against the mean and
 * spread it had while steady; here both came from the series itself, so
 *
 * - on 8 to 13 readings the sum could not reach 4σ however large the change:
 *   30 points a sprint falling to 20 was found in 0 of 600 simulated teams;
 * - on long lists it reached 4σ by chance: "a sustained increase in cycle
 *   time" on 54% of steady teams at 50 items, 85% at 100 and all at 200.
 *
 * Now 3 to 8% of steady series show one at any length, and that fall is
 * found in 2 of 3 teams after six sprints each side, dated to the sprint. A
 * silence on few readings is still no proof that nothing changed: the same
 * fall is missed in 2 of 3 teams on 8 sprints.
 *
 * On where a CUSUM's mean and spread come from: NIST/SEMATECH e-Handbook, 6.3.2.3,
 * https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc323.htm
 */

import { fmt } from "../charts/chart-text";
import { createRng } from "../utils/random";
import { normalQuantile } from "./distributions";
import { MIN_SAMPLE } from "./min-sample";

export interface Changepoint {
  /** The first reading after the change. */
  index: number;
  direction: "up" | "down";
  /** The average since the change before this one (or the start), up to it. */
  before: number;
  /** The average from it to the next change (or the end). */
  after: number;
  /** How often shuffled readings show a step as large: 0.05 at most. */
  pValue: number;
}

const ALPHA = 0.05;
/**
 * A stretch in the middle is the second look, so it has to clear more: at 1
 * in 100 steady series show no more changes than before, and a team that
 * halved and came back over 12 sprints is found about 60% of the time, not
 * 8%. At 1 in 50, two bad sprints among 12 were a "change" for 16% of steady
 * teams instead of 3%.
 */
const STRETCH_ALPHA = 0.01;
/** Places a stretch may start or end, at most: every pair of them is compared. */
const CUTS = 48;
const SHUFFLES = 999;
/** Enough to tell 1 in 20, on lists where each shuffle takes a while. */
const SHUFFLES_LONG = 399;
const LONG = 1000;

/** Below this, the values themselves are compared, not their ranks. */
const SHORT = 20;

/** Readings each side has to have: fewer, and one odd reading is a "change". */
const sideOf = (n: number) => (n < SHORT ? 3 : 5);

/** The values, or their normal scores from SHORT readings, around 0. */
function centred(values: readonly number[]): Float64Array {
  const x = values.length < SHORT ? Float64Array.from(values) : normalScores(values);
  const mean = x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
  return x.map((v) => v - mean);
}

/** The readings' ranks (ties share theirs) as standard normal values. */
function normalScores(values: readonly number[]): Float64Array {
  const n = values.length;
  const order = Array.from(values, (_, i) => i).sort((a, b) => values[a] - values[b]);
  const scores = new Float64Array(n);
  for (let i = 0; i < n; ) {
    let j = i;
    while (j + 1 < n && values[order[j + 1]] === values[order[i]]) j++;
    const z = normalQuantile(((i + j) / 2 + 1 - 0.375) / (n + 0.25));
    for (let k = i; k <= j; k++) scores[order[k]] = z;
    i = j + 1;
  }
  return scores;
}

/** Where the readings between two places differ most from the others. */
interface Step {
  /** The places: one for a split, two for a stretch in the middle. */
  at: number[];
  /** The readings after the first place are the higher ones. */
  up: boolean;
  size: number;
}

/** The split with the largest step, weighed by how many readings each side has. */
function largestSplit(x: Float64Array, side: number): Step {
  const n = x.length;
  let sum = 0;
  let at = 0;
  let size = 0;
  let up = false;
  for (let k = 1; k <= n - side; k++) {
    sum += x[k - 1];
    if (k < side) continue;
    const step = Math.abs(sum) / Math.sqrt((k * (n - k)) / n);
    if (step > size + 1e-12) {
      size = step;
      at = k;
      // Around 0, a low first part means the rest is higher.
      up = sum < 0;
    }
  }
  return { at: [at], up, size };
}

/** The same for a stretch with readings on both sides of it, against all of those. */
function largestStretch(x: Float64Array, side: number): Step {
  const n = x.length;
  const until = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) until[k + 1] = until[k] + x[k];
  const apart = Math.max(1, (n - 2 * side) / CUTS);
  const best: Step = { at: [0, 0], up: false, size: 0 };
  for (let a = side; a <= n - 2 * side; a += apart) {
    const from = Math.round(a);
    for (let b = a + side; b <= n - side; b += apart) {
      const to = Math.round(b);
      const long = to - from;
      const sum = until[to] - until[from];
      const step = Math.abs(sum) / Math.sqrt((long * (n - long)) / n);
      if (step > best.size + 1e-12) {
        best.at = [from, to];
        best.up = sum > 0;
        best.size = step;
      }
    }
  }
  return best;
}

/** The largest step, when shuffled readings match it less often than `alpha`; else null. */
function rareStep(
  readings: Float64Array,
  largest: (x: Float64Array, side: number) => Step,
  alpha: number,
  seed: string
): (Step & { pValue: number }) | null {
  const n = readings.length;
  const side = sideOf(n);
  const x = Float64Array.from(readings);
  const step = largest(x, side);
  if (!(step.size > 1e-9)) return null;
  const shuffles = n > LONG ? SHUFFLES_LONG : SHUFFLES;
  const most = alpha * (shuffles + 1);
  const rng = createRng(`${seed}:${n}`);
  let asLarge = 1;
  for (let s = 0; s < shuffles; s++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = x[i];
      x[i] = x[j];
      x[j] = t;
    }
    if (largest(x, side).size >= step.size - 1e-9 && ++asLarge > most) return null;
  }
  return { ...step, pValue: asLarge / (shuffles + 1) };
}

/**
 * Every lasting change in `series`, oldest first. Empty below
 * MIN_SAMPLE.changePoint (8) readings, on either side of one already found
 * too. A slow, steady climb shows as a change part way up: read it with the
 * trend test.
 */
export function changePoints(series: readonly number[]): Changepoint[] {
  if (!series.every(Number.isFinite)) return [];
  const found: { at: number; up: boolean; pValue: number }[] = [];
  const search = (from: number, to: number) => {
    if (to - from < MIN_SAMPLE.changePoint) return;
    const x = centred(series.slice(from, to));
    const step =
      rareStep(x, largestSplit, ALPHA, "change-point") ??
      rareStep(x, largestStretch, STRETCH_ALPHA, "stretch");
    if (!step) return;
    const at = step.at.map((k) => from + k);
    at.forEach((k, i) =>
      found.push({ at: k, up: i === 0 ? step.up : !step.up, pValue: step.pValue })
    );
    [from, ...at].forEach((start, i) => search(start, at[i] ?? to));
  };
  search(0, series.length);
  found.sort((a, b) => a.at - b.at);

  const mean = (from: number, to: number) =>
    series.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);
  return found.map(({ at, up, pValue }, i) => ({
    index: at,
    direction: up ? "up" : "down",
    before: mean(i === 0 ? 0 : found[i - 1].at, at),
    after: mean(at, i === found.length - 1 ? series.length : found[i + 1].at),
    pValue,
  }));
}

/** The latest lasting change, or null. */
export function lastChange(series: readonly number[]): Changepoint | null {
  const found = changePoints(series);
  return found.length > 0 ? found[found.length - 1] : null;
}

/**
 * "rose from about 22 to 31": the averages on each side, or just "rose" when
 * they don't show it (one huge item can pull an average the other way).
 */
export function changeText(
  c: Pick<Changepoint, "direction" | "before" | "after">,
  show: (n: number) => string = (n) => fmt(n)
): string {
  const verb = c.direction === "up" ? "rose" : "fell";
  const [from, to] = [show(c.before), show(c.after)];
  const shows = from !== to && c.after > c.before === (c.direction === "up");
  return shows ? `${verb} from about ${from} to ${to}` : verb;
}

/** How firmly to mark one on a chart. */
export const changeConfidence = (c: Changepoint): "strong" | "moderate" =>
  c.pValue <= 0.01 ? "strong" : "moderate";
