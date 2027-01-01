/**
 * Conversion A/B tests: how many people each version needs, how long that
 * takes, the smallest change a sample can find, and the reading of a
 * result: each version's rate with a Wilson interval, B against A as a
 * difference (Newcombe's hybrid score interval) and as a lift (Katz's log
 * interval), the pooled z test, and a check that the split between the
 * two is the one planned (even unless the plan says otherwise).
 *
 * Every rate is a fraction (0.1 is 10%). The sample size is R's
 * `power.prop.test` (pooled under the null, the other tail ignored), so
 * 10% → 12% at 95% and 80% power needs 3,841 a version. With an uneven
 * planned split it is the same formula with each version's own share
 * (Fleiss, without the continuity correction). A one-sided plan
 * reads the one-sided p for "B is better", with its intervals two-sided at
 * 1 − 2α, so an interval's lower end is the one-sided bound at the same α.
 * The p value (the pooled z test) and the intervals (Newcombe's, Katz's)
 * are different methods: they agree away from α, but near it they can fall
 * either side (a p just below α beside an interval that still reaches 0).
 *
 * Pure: imports only the normal distribution.
 */

import { chiSquareSf1, normalQuantile, normalSf } from "@/lib/analytics/distributions";

export type TestSided = "two" | "one";
export type MdeMode = "relative" | "absolute";
/** Which way a rate should move: up (sign-ups) or down (drop-off, churn). */
export type RateDirection = "increase" | "decrease";

/** +1 for a rate that should rise (or doesn't say), −1 for one that should fall. */
export const directionSign = (d: RateDirection | undefined) => (d === "decrease" ? -1 : 1);

/** A's share of the visitors when a plan doesn't say. */
export const EVEN_SHARE = 0.5;

/** What a sample size needs: every rate a fraction, confidence and power too. */
export interface ConversionPlan {
  /** The current conversion rate, in (0, 1). */
  baseline: number;
  /** The smallest change worth finding: a share of the baseline (relative) or points (absolute). */
  mde: number;
  mdeMode: MdeMode;
  /** 0.90, 0.95 or 0.99. */
  confidence: number;
  /** 0.8 or 0.9. */
  power: number;
  sided: TestSided;
  /** Which way the rate should move; absent means it should rise. */
  direction?: RateDirection;
  /** The share of visitors planned for A, in (0, 1); absent means an even split. */
  shareA?: number;
}

/** The chance of calling a difference that isn't there: 1 − confidence. */
export const alphaOf = (confidence: number) => 1 - confidence;

/** The z a test compares with: q(1 − α/2) two-sided, q(1 − α) one-sided. */
export function criticalZ(confidence: number, sided: TestSided): number {
  const alpha = alphaOf(confidence);
  return normalQuantile(sided === "two" ? 1 - alpha / 2 : 1 - alpha);
}

/**
 * The two-sided level of the intervals a test reports: the confidence for
 * a two-sided test, 1 − 2α for a one-sided one (95% one-sided reads a 90%
 * interval, whose lower end is the one-sided bound).
 */
export const intervalLevel = (confidence: number, sided: TestSided) =>
  sided === "two" ? confidence : 1 - 2 * alphaOf(confidence);

/** B's rate under the plan: the baseline moved, up or down, by the smallest change worth finding. */
export function treatmentRate(
  plan: Pick<ConversionPlan, "baseline" | "mde" | "mdeMode" | "direction">
): number {
  const step = directionSign(plan.direction) * plan.mde;
  return plan.mdeMode === "relative" ? plan.baseline * (1 + step) : plan.baseline + step;
}

const inOpenUnit = (p: number) => Number.isFinite(p) && p > 0 && p < 1;

/**
 * People in all for rates p1 (A) and p2 (B) when A gets `shareA` of them:
 * the pooled-under-null formula. Half of it is n a version at an even split.
 */
function totalFor(
  p1: number,
  p2: number,
  opts: Pick<ConversionPlan, "confidence" | "power" | "sided" | "shareA">
) {
  const wa = opts.shareA ?? EVEN_SHARE;
  const wb = 1 - wa;
  const za = criticalZ(opts.confidence, opts.sided);
  const zb = normalQuantile(opts.power);
  const pbar = wa * p1 + wb * p2;
  const top =
    za * Math.sqrt(pbar * (1 - pbar) * (1 / wa + 1 / wb)) +
    zb * Math.sqrt((p1 * (1 - p1)) / wa + (p2 * (1 - p2)) / wb);
  return (top * top) / ((p2 - p1) * (p2 - p1));
}

/**
 * People each version needs, unrounded (R's power.prop.test): 3,840.85 for
 * 10% → 12% at 95% two-sided and 80% power. With an uneven split, A's and
 * B's own. A RangeError when the baseline or B's rate isn't strictly
 * between 0 and 1, or the change is nothing.
 */
export function sampleSizes(plan: ConversionPlan): { a: number; b: number } {
  const p1 = plan.baseline;
  const p2 = treatmentRate(plan);
  if (!inOpenUnit(p1)) throw new RangeError("The current rate must be between 0 and 1.");
  if (!inOpenUnit(p2)) throw new RangeError("The rate with the change must be between 0 and 1.");
  if (p2 === p1) throw new RangeError("The smallest change worth finding can't be nothing.");
  if (!(plan.power > 0 && plan.power < 1)) throw new RangeError("Power must be between 0 and 1.");
  if (!(plan.confidence > 0 && plan.confidence < 1)) {
    throw new RangeError("Confidence must be between 0 and 1.");
  }
  const wa = plan.shareA ?? EVEN_SHARE;
  if (!inOpenUnit(wa)) throw new RangeError("A's share must be between 0 and 1.");
  const total = totalFor(p1, p2, plan);
  return { a: total * wa, b: total * (1 - wa) };
}

/** People a version needs, unrounded; with an uneven split, the smaller version. */
export function sampleSizeConversion(plan: ConversionPlan): number {
  const { a, b } = sampleSizes(plan);
  return Math.min(a, b);
}

/** People a version needs, whole (rounded up). */
export const perVariantSize = (plan: ConversionPlan) => Math.ceil(sampleSizeConversion(plan));

export interface RunLength {
  /** Days at the daily traffic, every version together. */
  days: number;
  /** Whole weeks: run whole weeks, so weekdays and weekends both count. */
  weeks: number;
}

/** How long a test takes at `dailyTraffic` visitors a day, split over `variants`. Null without traffic. */
export function runLength(
  perVariant: number,
  dailyTraffic: number | undefined,
  variants = 2
): RunLength | null {
  if (!(typeof dailyTraffic === "number" && dailyTraffic > 0) || !(perVariant > 0)) return null;
  const days = Math.ceil((perVariant * variants) / dailyTraffic);
  return { days, weeks: Math.ceil(days / 7) };
}

/**
 * The smallest change in points (a fraction: 0.02 is 2 points) a sample of
 * `n` a version (half of everyone, however they are split) can find from
 * `baseline` in the plan's direction, by bisection on the sample size. Its
 * size, without a sign. Null when even the largest possible change needs
 * more people.
 */
export function detectableEffect(
  baseline: number,
  n: number,
  opts: Pick<ConversionPlan, "confidence" | "power" | "sided" | "direction" | "shareA">
): number | null {
  if (!inOpenUnit(baseline) || !(n >= 2) || !Number.isFinite(n)) return null;
  const sign = directionSign(opts.direction);
  const size = (d: number) => totalFor(baseline, baseline + sign * d, opts) / 2;
  let hi = (sign > 0 ? 1 - baseline : baseline) * (1 - 1e-9);
  if (size(hi) > n) return null;
  let lo = 0;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (size(mid) <= n) hi = mid;
    else lo = mid;
  }
  return hi;
}

/* ── Reading a result ────────────────────────────────────────────────── */

export interface Counts {
  visitors: number;
  conversions: number;
}

export type Interval = readonly [number, number];

/** Wilson's score interval for x of n at critical value z, inside [0, 1]. */
export function wilsonInterval(x: number, n: number, z: number): Interval {
  const p = x / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z / denom) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/**
 * Newcombe's hybrid score interval for p1 − p2 (his method 10), from each
 * rate's Wilson interval: good at small counts and rates near 0 or 1,
 * where the plain Wald interval isn't.
 */
export function newcombeInterval(one: Counts, two: Counts, z: number): Interval {
  const p1 = one.conversions / one.visitors;
  const p2 = two.conversions / two.visitors;
  const [l1, u1] = wilsonInterval(one.conversions, one.visitors, z);
  const [l2, u2] = wilsonInterval(two.conversions, two.visitors, z);
  const d = p1 - p2;
  return [
    d - Math.sqrt((p1 - l1) ** 2 + (u2 - p2) ** 2),
    d + Math.sqrt((u1 - p1) ** 2 + (p2 - l2) ** 2),
  ];
}

/** p1 / p2 with Katz's log interval; null when either version converted nobody. */
export function katzInterval(
  one: Counts,
  two: Counts,
  z: number
): { ratio: number; interval: Interval } | null {
  if (one.conversions <= 0 || two.conversions <= 0) return null;
  const ratio = one.conversions / one.visitors / (two.conversions / two.visitors);
  const se = Math.sqrt(
    1 / one.conversions - 1 / one.visitors + 1 / two.conversions - 1 / two.visitors
  );
  return { ratio, interval: [ratio * Math.exp(-z * se), ratio * Math.exp(z * se)] };
}

/** The pooled two-proportion z for B against A (positive: B's rate is higher). */
export function pooledZ(a: Counts, b: Counts): number {
  const pooled = (a.conversions + b.conversions) / (a.visitors + b.visitors);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.visitors + 1 / b.visitors));
  if (!(se > 0)) return 0;
  return (b.conversions / b.visitors - a.conversions / a.visitors) / se;
}

/** Where the planned split is checked: a p below this says the setup is off. */
export const SPLIT_FLAG_P = 0.001;

export interface SplitCheck {
  chiSquare: number;
  p: number;
  /** p below SPLIT_FLAG_P: the result can't be read until the cause is found. */
  flagged: boolean;
}

/** A chi-square test of the visitors against the planned split (even unless `shareA` says otherwise). */
export function splitCheck(a: Counts, b: Counts, shareA: number = EVEN_SHARE): SplitCheck {
  const total = a.visitors + b.visitors;
  const ea = total * shareA;
  const eb = total - ea;
  const chiSquare = total > 0 ? (a.visitors - ea) ** 2 / ea + (b.visitors - eb) ** 2 / eb : 0;
  const p = chiSquareSf1(chiSquare);
  return { chiSquare, p, flagged: p < SPLIT_FLAG_P };
}

export interface VariantReading extends Counts {
  rate: number;
  interval: Interval;
}

export interface ConversionAnalysis {
  a: VariantReading;
  b: VariantReading;
  /** B's rate − A's, a fraction (0.02 is +2 points), with Newcombe's interval. */
  difference: number;
  differenceInterval: Interval;
  /** B's rate ÷ A's − 1 (0.2 is +20%), with Katz's interval; null when a version converted nobody. */
  lift: number | null;
  liftInterval: Interval | null;
  z: number;
  /** Two-sided, or one-sided for "B is better" on a one-sided plan. */
  p: number;
  sided: TestSided;
  /** Which way is better: a rate that should rise, or fall. */
  direction: RateDirection;
  confidence: number;
  /** The two-sided level of every interval here (see intervalLevel). */
  level: number;
  /** When true, the pooled normal approximation cannot support a verdict. */
  sparse: boolean;
  /** Enough observations for the approximation and p below 1 − confidence. */
  significant: boolean;
  /** A significant difference read in the plan's direction; "unclear" without one. */
  outcome: "better" | "worse" | "unclear";
  split: SplitCheck;
}

const checkCounts = (c: Counts, name: string) => {
  if (!Number.isInteger(c.visitors) || c.visitors < 1) {
    throw new RangeError(`${name} needs at least one visitor, as a whole number.`);
  }
  if (!Number.isInteger(c.conversions) || c.conversions < 0 || c.conversions > c.visitors) {
    throw new RangeError(`${name}'s conversions must be a whole number from 0 to its visitors.`);
  }
};

/**
 * B against A at the plan's confidence and sides, in its direction, with
 * the visitors checked against its split. A RangeError when a version has
 * no visitors, or counts that aren't whole or don't fit.
 */
export function analyzeConversion(
  a: Counts,
  b: Counts,
  opts: { confidence: number; sided: TestSided; direction?: RateDirection; shareA?: number }
): ConversionAnalysis {
  checkCounts(a, "A");
  checkCounts(b, "B");
  const level = intervalLevel(opts.confidence, opts.sided);
  const zi = normalQuantile(1 - (1 - level) / 2);
  const reading = (c: Counts): VariantReading => ({
    ...c,
    rate: c.conversions / c.visitors,
    interval: wilsonInterval(c.conversions, c.visitors, zi),
  });
  const ra = reading(a);
  const rb = reading(b);
  const katz = katzInterval(b, a, zi);
  const z = pooledZ(a, b);
  const sign = directionSign(opts.direction);
  const p = opts.sided === "two" ? Math.min(1, 2 * normalSf(Math.abs(z))) : normalSf(sign * z);
  const difference = rb.rate - ra.rate;
  // Penn State STAT 200, 9.1.2. Check both outcomes in each group.
  // https://online.stat.psu.edu/stat200/Lesson09
  const sparse = [a, b].some((c) => Math.min(c.conversions, c.visitors - c.conversions) < 10);
  const significant = !sparse && p < alphaOf(opts.confidence);
  return {
    a: ra,
    b: rb,
    difference,
    differenceInterval: newcombeInterval(b, a, zi),
    lift: katz ? katz.ratio - 1 : null,
    liftInterval: katz ? [katz.interval[0] - 1, katz.interval[1] - 1] : null,
    z,
    p,
    sided: opts.sided,
    direction: opts.direction ?? "increase",
    confidence: opts.confidence,
    level,
    sparse,
    significant,
    outcome:
      !significant || difference === 0 ? "unclear" : sign * difference > 0 ? "better" : "worse",
    split: splitCheck(a, b, opts.shareA),
  };
}

/* ── Against a wanted change ─────────────────────────────────────────── */

/** B against A in the direction wanted: positive is better, each a fraction. */
export interface Gain {
  gain: number;
  interval: Interval;
}

/** What B gained on A in `direction` (the analysis's own unless given), with its interval. */
export function gainOf(
  r: Pick<ConversionAnalysis, "difference" | "differenceInterval" | "direction">,
  direction: RateDirection = r.direction
): Gain {
  const [lo, hi] = r.differenceInterval;
  return directionSign(direction) > 0
    ? { gain: r.difference, interval: [lo, hi] }
    : { gain: -r.difference, interval: [-hi, -lo] };
}

/**
 * Where a gain's interval lies against a wanted one:
 *   "met"       all of it at or above the wanted gain;
 *   "maybe"     above nothing, and the wanted gain is inside it;
 *   "possible"  nothing and the wanted gain are both inside it;
 *   "smaller"   above nothing, all of it below the wanted gain;
 *   "ruled_out" all of it below the wanted gain, nothing (or a loss) included.
 */
export type GainReading = "met" | "maybe" | "possible" | "smaller" | "ruled_out";

export function readGain({ interval: [lo, hi] }: Gain, wanted: number): GainReading {
  if (hi < wanted) return lo > 0 ? "smaller" : "ruled_out";
  if (lo >= wanted) return "met";
  return lo > 0 ? "maybe" : "possible";
}

/* ── In words ────────────────────────────────────────────────────────── */

const MINUS = "−";

/** A whole percentage: "95%". */
export const percentText = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

/** A fraction as a percentage rounded to `digits` decimals: 0.12 is 12. */
const toPct = (fraction: number, digits: number) =>
  Math.round(fraction * 10 ** (digits + 2)) / 10 ** digits;

/** The most decimals a reading takes: a real difference shows by then at any count the form takes. */
const DIGITS_MAX = 6;

/**
 * The decimals one reading is shown with, the same for its rates, their
 * difference and every interval: one, and more when one would hide it. A
 * rate under 1% gets two significant digits (0.20% against 0.24%, never
 * 0.2% twice) and a change that isn't nothing never reads 0.0.
 */
export function digitsFor(rates: readonly number[], change = 0): number {
  let digits = 1;
  for (const rate of rates) {
    const pct = Math.abs(rate * 100);
    if (pct > 0 && pct < 1) digits = Math.max(digits, Math.ceil(-Math.log10(pct) - 1e-9) + 1);
  }
  const by = Math.abs(change * 100);
  if (by > 0 && by < 0.1) digits = Math.max(digits, Math.ceil(-Math.log10(by) - 1e-9));
  return Math.min(digits, DIGITS_MAX);
}

/** The decimals a result's rates, difference and intervals are shown with. */
export function resultDigits(
  r: Pick<ConversionAnalysis, "a" | "b" | "difference"> &
    Partial<Pick<ConversionAnalysis, "differenceInterval">>
) {
  let digits = digitsFor([r.a.rate, r.b.rate, 1 - r.a.rate, 1 - r.b.rate], r.difference);
  // Rates at zero or one still have uncertainty. Keep the interval and
  // small nonzero bounds visible, even when both arms have identical rates.
  const endpoints = [...r.a.interval, ...r.b.interval, ...(r.differenceInterval ?? [])];
  for (const bound of endpoints) {
    const magnitude = Math.min(Math.abs(bound), Math.abs(1 - Math.abs(bound)));
    if (magnitude > 1e-15 && toPct(magnitude, digits) === 0)
      digits = Math.max(digits, digitsFor([magnitude]));
  }
  for (const [lo, hi] of [
    r.a.interval,
    r.b.interval,
    ...(r.differenceInterval ? [r.differenceInterval] : []),
  ]) {
    while (digits < DIGITS_MAX && hi > lo && toPct(lo, digits) === toPct(hi, digits)) digits++;
  }
  return digits;
}

/** The decimals of a lift and its interval: a small one never reads 0.0%. */
export const liftDigits = (lift: number | null) => digitsFor([], lift ?? 0);

/** The decimals a plan's rates and its change in points are shown with. */
export function planDigits(
  plan: Pick<ConversionPlan, "baseline" | "mde" | "mdeMode" | "direction">
): number {
  const treatment = treatmentRate(plan);
  const digits = digitsFor([plan.baseline, treatment], treatment - plan.baseline);
  // A change typed as 0.25 points reads 0.25, not 0.3.
  return plan.mdeMode === "absolute" && toPct(plan.mde, 1) !== toPct(plan.mde, 2)
    ? Math.max(digits, 2)
    : digits;
}

/** Points with a sign, one decimal unless a reading needs more: "+2.0", "−1.3", "0.0". */
export function pointsText(fraction: number, digits = 1): string {
  const v = toPct(fraction, digits);
  if (v === 0) return (0).toFixed(digits);
  return `${v > 0 ? "+" : MINUS}${Math.abs(v).toFixed(digits)}`;
}

/** A lift with a sign and one decimal: "+19.8%". */
export const liftText = (fraction: number, digits = 1) => `${pointsText(fraction, digits)}%`;

/** A rate as a percentage, one decimal unless a reading needs more: "12.0%". */
export const rateText = (fraction: number, digits = 1) =>
  `${toPct(fraction, digits).toFixed(digits)}%`;

/**
 * A p value as people read it: "0.0045", "0.43", "< 0.0001". With `line`
 * (the α it is judged against), a p that two digits would print as the
 * line itself gets the digits that show which side it is on: 0.0499 and
 * 0.0504, never "0.05" for both a significant and a not significant
 * result. Past six digits it reads "< 0.05" or "≥ 0.05".
 */
export function pText(p: number, line?: number): string {
  if (!Number.isFinite(p)) return "—";
  if (p < 0.0001) return "< 0.0001";
  const at = (digits: number) => Number(p.toPrecision(digits));
  if (line === undefined) return String(at(2));
  const shown = Number(line.toPrecision(2));
  for (let digits = 2; digits <= 6; digits++) {
    if (at(digits) !== shown) return String(at(digits));
  }
  return p < line ? `< ${shown}` : `≥ ${shown}`;
}

/** The p of a reading, judged against its own α (see pText). */
export const analysisPText = (
  r: Pick<ConversionAnalysis, "p" | "confidence"> & { sparse?: boolean }
) => (r.sparse ? "Withheld for sparse counts" : pText(r.p, alphaOf(r.confidence)));

/** The split check's p, judged against SPLIT_FLAG_P (see pText). */
export const splitPText = (s: Pick<SplitCheck, "p">) => pText(s.p, SPLIT_FLAG_P);

/** "p = 0.0045", "p < 0.0001", "one-sided p ≥ 0.05": a p with its relation. */
function pClause(label: string, text: string): string {
  return /^[<≥]/.test(text) ? `${label} ${text}` : `${label} = ${text}`;
}

/** "(95% interval +0.6 to +3.4 points; p = 0.0045)". */
function detailOf(r: ConversionAnalysis): string {
  const [lo, hi] = r.differenceInterval;
  const digits = resultDigits(r);
  if (r.sparse)
    return `(${percentText(r.level)} interval ${pointsText(lo, digits)} to ${pointsText(hi, digits)} points)`;
  const pPart = pClause(r.sided === "one" ? "one-sided p" : "p", analysisPText(r));
  return `(${percentText(r.level)} interval ${pointsText(lo, digits)} to ${pointsText(hi, digits)} points; ${pPart})`;
}

/** The difference and nothing about who won: "B − A: +2.5 points (95% interval …; p = …)." */
export const differenceSentence = (r: ConversionAnalysis) =>
  `B − A: ${pointsText(r.difference, resultDigits(r))} points ${detailOf(r)}.`;

/**
 * The result in one sentence, in fixed words. It never says how likely it
 * is that B is better: a p value isn't that.
 *   "B converted better than A by 2.0 points (95% interval +0.6 to +3.4 points; p = 0.0045), significant at 95% confidence."
 * For a rate that should fall, which way is better needs saying:
 *   "B did better than A: its rate is 2.0 points lower (95% interval −3.3 to −0.7 points; p = 0.0018), significant at 95% confidence."
 */
export function resultSentence(r: ConversionAnalysis): string {
  if (r.sparse)
    return `No winner called. This test needs at least 10 conversions and 10 non-conversions in each version for its normal approximation. Use an exact test for sparse counts. ${differenceSentence(r)}`;
  const detail = detailOf(r);
  const conf = percentText(r.confidence);
  const digits = resultDigits(r);
  const points = (fraction: number) => pointsText(fraction, digits);
  const size = Math.abs(toPct(r.difference, digits)).toFixed(digits);
  if (r.direction === "decrease") {
    if (r.significant && r.difference < 0) {
      return `B did better than A: its rate is ${size} points lower ${detail}, significant at ${conf} confidence.`;
    }
    if (r.significant && r.difference > 0) {
      return `B did worse than A: its rate is ${size} points higher ${detail}, significant at ${conf} confidence.`;
    }
    if (r.sided === "one") {
      return `B isn't shown to do better than A: ${points(r.difference)} points ${detail}, not significant at ${conf} confidence.`;
    }
  }
  if (r.significant && r.difference > 0) {
    return `B converted better than A by ${size} points ${detail}, significant at ${conf} confidence.`;
  }
  if (r.significant && r.difference < 0) {
    return `B converted worse than A by ${size} points ${detail}, significant at ${conf} confidence.`;
  }
  if (r.sided === "one") {
    return `B isn't shown to convert better than A: ${points(r.difference)} points ${detail}, not significant at ${conf} confidence.`;
  }
  return `No clear difference between A and B: ${points(r.difference)} points ${detail}, not significant at ${conf} confidence.`;
}

/** "How to read this", in two fixed lines. */
export const HOW_TO_READ = [
  "A confidence interval is the range of effects these numbers fit.",
  "p is how often a difference this big or bigger would turn up if A and B were really the same.",
] as const;
