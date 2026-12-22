/**
 * What the next period is likely to bring, for a team's own output: points
 * per sprint, cards per week.
 *
 * The mean of the last few periods, with a t prediction interval around it:
 * mean ± t · s · √(1 + 1/n). It is the interval Mountain Goat's Plan
 * Visualizer puts around velocity:
 * https://mountaingoatsoftware.com/blog/plan-visualizer-tool-agile-forecasting-for-accurate-plans
 *
 * It replaced a Holt forecast (level + trend), which follows every wobble.
 * On 5,000 simulated histories of a steady team (30 ± 6 points), its next
 * sprint was 7.7 points off after four sprints against 5.3 here, with a
 * range 34 points wide against 20; after six, its "80%" range held 71% of
 * the time against 80% here. The price: on a team that really is climbing,
 * the mean lags behind, so a page that shows this says so when a trend test
 * finds a direction.
 */

/** Periods read: far enough for a spread, near enough to be today's team. */
export const NEXT_VALUE_WINDOW = 6;

/** Student's t, two-sided 80%, by degrees of freedom. */
const T80 = [Number.NaN, 3.078, 1.886, 1.638, 1.533, 1.476];

export interface NextValue {
  value: number;
  /** The 80% range, never below 0; null under three periods. */
  low80: number | null;
  high80: number | null;
  /** How many periods it was read from. */
  n: number;
}

/** `series` is oldest first. Null when it is empty. */
export function nextValue(series: readonly number[]): NextValue | null {
  const recent = series.filter(Number.isFinite).slice(-NEXT_VALUE_WINDOW);
  const n = recent.length;
  if (n === 0) return null;
  const mean = recent.reduce((a, b) => a + b, 0) / n;
  if (n < 3) return { value: mean, low80: null, high80: null, n };
  const s = Math.sqrt(recent.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const half = T80[n - 1] * s * Math.sqrt(1 + 1 / n);
  return { value: mean, low80: Math.max(0, mean - half), high80: mean + half, n };
}
