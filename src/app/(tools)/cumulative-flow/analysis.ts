/**
 * The statistics behind "Advanced analysis": XmR control limits, Western
 * Electric rules and CUSUM change points on WIP, and a Mann-Kendall trend
 * test. Each runs only from its sample floor (lib/analytics/min-sample).
 *
 * They read one WIP count a week, not one a day. All four assume readings
 * that don't depend on each other, and today's WIP is mostly yesterday's: a
 * steady simulated board (1.5 items in a day, six days each) read daily for
 * 60 days showed a "trend" 53% of the time and an out-of-control point every
 * time. Read weekly: 8% and 10%.
 * On the assumption: Collaud Coen et al. 2020, section 2.1,
 * https://amt.copernicus.org/articles/13/6945/2020/
 */

import type { CausalAnnotationData } from "@/components/charts/causal-annotation-list";
import { xmrLimits, westernElectricRules } from "@/lib/analytics/control-chart";
import { cusum } from "@/lib/analytics/changepoint";
import { mannKendall } from "@/lib/analytics/trend-test";
import { enoughData } from "@/lib/analytics/min-sample";
import type { WipLimits, WipSeriesPoint, WipSignal } from "./types";

export interface WipAnalysis {
  /** The weekly counts everything below is read from. */
  readings: WipSeriesPoint[];
  /** Null below MIN_SAMPLE.changePoint points. */
  limits: WipLimits | null;
  signals: WipSignal[];
  shifts: CausalAnnotationData[];
  /** Null below MIN_SAMPLE.trend points. */
  trend: { trend: "up" | "down" | "none"; significant: boolean; pValue: number } | null;
}

const DAY_MS = 86_400_000;

/**
 * The last count, and one from each week before it: each at least seven days
 * before the one after. Snapshots typed weekly or less often all stay.
 */
export function weeklyReadings(series: readonly WipSeriesPoint[]): WipSeriesPoint[] {
  const out: WipSeriesPoint[] = [];
  let next = Number.POSITIVE_INFINITY;
  for (let i = series.length - 1; i >= 0; i--) {
    const at = Date.parse(series[i].date);
    if (!(next - at >= 7 * DAY_MS)) continue;
    out.unshift(series[i]);
    next = at;
  }
  return out;
}

/** `daily` is oldest first; the indexes in the result are into `readings`. */
export function analyseWip(daily: readonly WipSeriesPoint[]): WipAnalysis {
  const series = weeklyReadings(daily);
  const values = series.map((p) => p.value);
  // WIP is a count: the lower limit is clamped at 0.
  const limits = enoughData(values.length, "changePoint") ? xmrLimits(values, true) : null;
  // Rule 1 ("beyond ±3σ") means nothing when the limits collapse onto the centre line.
  const signals =
    limits && limits.ucl > limits.centerLine ? westernElectricRules(values, limits) : [];
  const shifts: CausalAnnotationData[] = enoughData(values.length, "changePoint")
    ? cusum(values).map((cp) => {
        const point = series[cp.index];
        const up = cp.direction === "up";
        return {
          x: point?.date ?? cp.index,
          label: up ? "WIP regime up" : "WIP regime down",
          detail: `CUSUM detected a sustained ${up ? "increase" : "decrease"} in WIP at ${
            point?.date ?? `index ${cp.index}`
          }.`,
          // Signed: negative for a downward shift, so compare its size.
          confidence: Math.abs(cp.cumulativeStat) >= 6 ? "strong" : "moderate",
        };
      })
    : [];
  const mk = enoughData(values.length, "trend") ? mannKendall(values) : null;
  return {
    readings: series,
    limits,
    signals,
    shifts,
    trend: mk ? { trend: mk.trend, significant: mk.significant, pValue: mk.pValue } : null,
  };
}

/** The trend test in a sentence, or null without one. */
export function trendSentence(trend: WipAnalysis["trend"]): string | null {
  if (!trend) return null;
  if (!trend.significant || trend.trend === "none") {
    return `No clear trend in WIP (Mann-Kendall p = ${trend.pValue.toFixed(3)}).`;
  }
  return trend.trend === "up"
    ? `WIP is trending up (Mann-Kendall p = ${trend.pValue.toFixed(3)}): more is being started than finished.`
    : `WIP is trending down (Mann-Kendall p = ${trend.pValue.toFixed(3)}).`;
}
