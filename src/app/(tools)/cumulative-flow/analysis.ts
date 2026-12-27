/**
 * The statistics behind "Advanced analysis": XmR control limits, Western
 * Electric rules and lasting changes in WIP, and a Mann-Kendall trend
 * test. Each runs only from its sample floor (lib/analytics/min-sample).
 *
 * They read one WIP count a week, not one a day, or fewer when items stay
 * longer (readingGap). All four assume readings that don't depend on each
 * other, and today's WIP is mostly yesterday's: a steady simulated board (1.5
 * items in a day, six days each) read daily for 60 days showed a "trend" 53%
 * of the time and an out-of-control point every time. Read weekly: 8% and 10%.
 * On the assumption: Collaud Coen et al. 2020, section 2.1,
 * https://amt.copernicus.org/articles/13/6945/2020/
 */

import type { CausalAnnotationData } from "@/components/charts/causal-annotation-list";
import { xmrLimits, westernElectricRules } from "@/lib/analytics/control-chart";
import { changeConfidence, changePoints, changeText } from "@/lib/analytics/changepoint";
import { mannKendall } from "@/lib/analytics/trend-test";
import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { readingGap, weeklyReadings } from "@/lib/flow/weekly-readings";
import { FLOW_RANGES, flowRangeLabel } from "./constants";
import type { CfdSource, WipLimits, WipSeriesPoint, WipSignal } from "./types";
import { pText } from "@/lib/analytics/p-text";

export interface WipAnalysis {
  /** The counts everything below is read from. */
  readings: WipSeriesPoint[];
  /** Weeks between two of them: 1, or more when items stay longer than a few days. */
  weeksApart: number;
  /** Null below MIN_SAMPLE.changePoint points. */
  limits: WipLimits | null;
  signals: WipSignal[];
  shifts: CausalAnnotationData[];
  /** Null below MIN_SAMPLE.trend points. */
  trend: { trend: "up" | "down" | "none"; significant: boolean; pValue: number } | null;
}

/**
 * `daily` is oldest first; the indexes in the result are into `readings`.
 * `daysInProgress` is how long an item stays (the page's Little's Law time).
 */
export function analyseWip(
  daily: readonly WipSeriesPoint[],
  daysInProgress?: number | null
): WipAnalysis {
  const apart = readingGap(daysInProgress);
  const series = weeklyReadings(daily, apart);
  const values = series.map((p) => p.value);
  // WIP is a count: the lower limit is clamped at 0.
  const limits = enoughData(values.length, "changePoint") ? xmrLimits(values, true) : null;
  // Rule 1 ("beyond ±3σ") means nothing when the limits collapse onto the centre line.
  const signals =
    limits && limits.ucl > limits.centerLine ? westernElectricRules(values, limits) : [];
  const shifts: CausalAnnotationData[] = enoughData(values.length, "changePoint")
    ? changePoints(values).map((cp) => {
        const date = series[cp.index]?.date;
        return {
          x: date ?? cp.index,
          label: `WIP ${cp.direction}`,
          detail: `WIP ${changeText(cp)} items from ${date ?? `count ${cp.index + 1}`}.`,
          confidence: changeConfidence(cp),
        };
      })
    : [];
  const mk = enoughData(values.length, "trend") ? mannKendall(values) : null;
  return {
    readings: series,
    weeksApart: apart / 7,
    limits,
    signals,
    shifts,
    trend: mk ? { trend: mk.trend, significant: mk.significant, pValue: mk.pValue } : null,
  };
}

/** What the counts are called, by how far apart they are: singular and plural. */
export const countsApart = (weeks: number): readonly [string, string] =>
  weeks === 1
    ? ["weekly count", "weekly counts"]
    : [`count ${weeks} weeks apart`, `counts ${weeks} weeks apart`];

/**
 * How the counts a statistic still misses can come, for NotEnoughData. More
 * days bring them only when the chart can hold that many: a two-week sprint
 * holds two weekly counts, and 90 days seven counts two weeks apart, so
 * "Wait 1 more" stayed there whatever the board had behind it. `days` is how
 * long the sprint is, or how long ago the board's first card came.
 */
export function countsToCome(input: {
  source: CfdSource;
  need: "trend" | "changePoint";
  what: string;
  have: number;
  weeksApart: number;
  days: number;
}): { have: number; action?: string; instead?: string } {
  const { source, what, have, weeksApart, days } = input;
  if (source === "typed") return { have, action: "Log" };
  const apart = 7 * weeksApart;
  const need = MIN_SAMPLE[input.need];
  const takes = `that takes ${need} ${countsApart(weeksApart)[1]}`;
  // As weeklyReadings counts them: the last day, and one every `apart` days before it.
  const inAll = days > 0 ? Math.floor((days - 1) / apart) + 1 : 0;
  if (source === "sprint") {
    return inAll >= need
      ? { have, action: "Wait for" }
      : { have, instead: `This sprint is too short to see ${what}: ${takes}.` };
  }
  if (inAll < need) return { have: inAll, action: "Wait for" };
  const range = FLOW_RANGES.find((d) => d > (need - 1) * apart);
  return {
    have,
    instead: range
      ? `Pick ${flowRangeLabel(range)} above to see ${what}: ${takes}.`
      : `Items stay too long here to see ${what}: ${takes}, more than a year.`,
  };
}

/** The trend test in a sentence, or null without one. */
export function trendSentence(trend: WipAnalysis["trend"]): string | null {
  if (!trend) return null;
  if (!trend.significant || trend.trend === "none") {
    return `No clear trend in WIP (Mann-Kendall ${pText(trend.pValue, 3)}).`;
  }
  return trend.trend === "up"
    ? `WIP is trending up (Mann-Kendall ${pText(trend.pValue, 3)}): more is being started than finished.`
    : `WIP is trending down (Mann-Kendall ${pText(trend.pValue, 3)}).`;
}
