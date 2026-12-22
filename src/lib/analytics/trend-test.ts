export interface MannKendallResult {
  s: number; // raw test statistic
  z: number; // standardised statistic
  pValue: number; // two-sided p-value (normal approximation)
  trend: "up" | "down" | "none";
  significant: boolean; // true at α=0.05
}

/**
 * Mann-Kendall trend test: a distribution-free, rank-based test for a steady
 * rise or fall. From 5 points; fewer read as no trend.
 *
 * Up to EXACT_UP_TO points the two-sided p-value is exact: the share of all
 * orders of these same values whose S is at least as far from 0 as this one.
 * Six quarters that only ever rose are 2 orders in 720 (p = 0.003), so a
 * short series can be called a trend, at the same 5% risk of a false alarm.
 * The normal approximation used there before isn't accurate for so few
 * points, so no trend was ever called below 10 of them, however steady.
 * PNNL's Visual Sample Plan draws the line in the same place:
 * https://vsp.pnnl.gov/help/vsample/Design_Trend_Mann_Kendall.htm
 *
 * Past that it is the normal approximation, its variance
 * corrected for repeated values. Weekly counts repeat a lot, and without
 * the correction their p-values were too large.
 */
export function mannKendall(series: number[], alpha = 0.05): MannKendallResult {
  const n = series.length;
  if (n < 5) {
    return { s: 0, z: 0, pValue: 1, trend: "none", significant: false };
  }

  // Compute S = sum over i<j of sgn(x_j - x_i).
  let s = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const diff = series[j] - series[i];
      if (diff > 0) s++;
      else if (diff < 0) s--;
    }
  }

  // How often each value appears.
  const counts = new Map<number, number>();
  for (const v of series) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = Array.from(counts.values());

  const spread = (t: number) => t * (t - 1) * (2 * t + 5);
  const variance = (spread(n) - groups.reduce((sum, t) => sum + spread(t), 0)) / 18;

  // Standardised statistic with continuity correction. Every value the same
  // leaves no variance, and an S of 0.
  let z = 0;
  if (s > 0) z = (s - 1) / Math.sqrt(variance);
  else if (s < 0) z = (s + 1) / Math.sqrt(variance);

  const pValue = n <= EXACT_UP_TO ? exactPValue(s, groups) : 2 * (1 - normalCdf(Math.abs(z)));
  const significant = pValue < alpha;
  let trend: "up" | "down" | "none" = "none";
  if (significant) trend = z > 0 ? "up" : "down";

  return { s, z, pValue, trend, significant };
}

/** Series of up to this many points get an exact p-value. */
const EXACT_UP_TO = 10;

/**
 * The two-sided p-value of S over every distinct order of values that appear
 * `groups` times each. S is the untied pairs less twice the inversions, and
 * the orders with k inversions are the coefficients of the q-multinomial:
 * the product, value by value, of the q-binomials that place it among the
 * ones before.
 */
function exactPValue(s: number, groups: readonly number[]): number {
  let orders = [1];
  let placed = 0;
  for (const t of groups) {
    // [placed + t choose t]_q, as the product of (1 − q^(placed+i)) / (1 − q^i).
    for (let i = 1; i <= t; i++) {
      orders = divide(multiply(orders, placed + i), i);
    }
    placed += t;
  }
  const untied = orders.length - 1;
  let total = 0;
  let asFar = 0;
  orders.forEach((count, inversions) => {
    total += count;
    if (Math.abs(untied - 2 * inversions) >= Math.abs(s)) asFar += count;
  });
  return asFar / total;
}

/** a(q) × (1 − q^k), whole-number coefficients. */
function multiply(a: readonly number[], k: number): number[] {
  const out = [...a, ...new Array<number>(k).fill(0)];
  a.forEach((c, i) => (out[i + k] -= c));
  return out;
}

/** a(q) ÷ (1 − q^k), which divides it with nothing left over. */
function divide(a: readonly number[], k: number): number[] {
  const out = [...a];
  for (let i = k; i < out.length; i++) out[i] += out[i - k];
  return out.slice(0, a.length - k);
}

// Standard normal CDF — Abramowitz & Stegun 26.2.17 approximation.
// Maximum error ~7.5e-8 in the tails.
function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}
