/**
 * The statistics behind "Advanced analysis": bootstrap confidence ranges
 * for the median and the 85th percentile, lasting changes over the items in
 * order of completion, and a Mann-Kendall trend test on the mean cycle time
 * per week. Each runs only from its sample floor
 * (lib/analytics/min-sample), since on a handful of items they read noise
 * as a finding.
 */

import type { CausalAnnotationData } from "@/components/charts/causal-annotation-list";
import { quantile } from "@/lib/analytics/anomaly";
import { bootstrapQuantile } from "@/lib/analytics/bootstrap";
import { changeConfidence, changePoints, changeText } from "@/lib/analytics/changepoint";
import { mannKendall } from "@/lib/analytics/trend-test";
import { enoughData } from "@/lib/analytics/min-sample";
import { fmt } from "@/lib/charts/chart-text";
import { isoDayNumber } from "@/lib/sprints/calendar";
import type { CycleRow } from "./types";
import { weeklyMeans } from "./helpers";
import { pText } from "@/lib/analytics/p-text";

export interface CycleAnalysis {
  /** 95% bootstrap ranges; null below MIN_SAMPLE.distribution items. */
  p50Range: { lower: number; upper: number } | null;
  p85Range: { lower: number; upper: number } | null;
  /** On the scatter, at the finish day; empty below MIN_SAMPLE.changePoint items. */
  shifts: CausalAnnotationData[];
  /** Weeks with a finish. */
  weeks: number;
  /** Null below MIN_SAMPLE.trend weeks. */
  trend: { trend: "up" | "down" | "none"; significant: boolean; pValue: number } | null;
}

const middle = (days: number[]): number =>
  quantile(
    [...days].sort((a, b) => a - b),
    0.5
  );

/**
 * "rose from about 2 to 5 days (median)". When only some items take longer
 * the median can stay where it was: then it says that, not "rose days".
 */
function stepText(step: Parameters<typeof changeText>[0]): string {
  const text = changeText(step);
  return text.includes(" ")
    ? `${text} days (median)`
    : `${text}, though the usual item still takes ${fmt(step.after)} ${step.after === 1 ? "day" : "days"},`;
}

/** Days with a finish that each side of a lasting change needs. */
const FINISH_DAYS = 3;

/**
 * The lasting changes over `rows`. Items finished on one day aren't readings
 * of their own: three stale tickets closed in one clean-up were a "lasting
 * change" for every steady team in a simulation, and now for 8 to 13%.
 */
function lastingChanges(rows: readonly CycleRow[]) {
  const found = changePoints(rows.map((r) => r.days));
  const days = (from: number, to?: number) =>
    new Set(rows.slice(from, to).map((r) => r.doneOn)).size;
  return found.filter(
    (cp, i) =>
      days(found[i - 1]?.index ?? 0, cp.index) >= FINISH_DAYS &&
      days(cp.index, found[i + 1]?.index) >= FINISH_DAYS
  );
}

/** `rows` in order of completion (helpers rowsFrom). */
export function analyseCycleTimes(rows: readonly CycleRow[]): CycleAnalysis {
  const days = rows.map((r) => r.days);
  const ranges = enoughData(days.length, "distribution");
  const range = (q: number) => {
    const ci = bootstrapQuantile(days, q);
    return ci.iterations > 0 ? { lower: ci.lower, upper: ci.upper } : null;
  };
  const shifts: CausalAnnotationData[] = enoughData(days.length, "changePoint")
    ? lastingChanges(rows).map((cp, i, all) => {
        const row = rows[cp.index];
        // The usual item on each side: one of 90 days would carry an average.
        const step = {
          direction: cp.direction,
          before: middle(days.slice(all[i - 1]?.index ?? 0, cp.index)),
          after: middle(days.slice(cp.index, all[i + 1]?.index)),
        };
        return {
          x: row ? (isoDayNumber(row.doneOn) as number) : cp.index,
          label: `Cycle time ${cp.direction}`,
          detail: `Cycle time ${stepText(step)} from ${
            row ? `the item finished on ${row.doneOn}` : `item ${cp.index + 1}`
          }.`,
          confidence: changeConfidence(cp),
        };
      })
    : [];
  const weekly = weeklyMeans(rows);
  const mk = enoughData(weekly.length, "trend") ? mannKendall(weekly.map((w) => w.mean)) : null;
  return {
    p50Range: ranges ? range(0.5) : null,
    p85Range: ranges ? range(0.85) : null,
    shifts,
    weeks: weekly.length,
    trend: mk ? { trend: mk.trend, significant: mk.significant, pValue: mk.pValue } : null,
  };
}

/** The trend test in a sentence, or null without one. */
export function trendSentence(trend: CycleAnalysis["trend"]): string | null {
  if (!trend) return null;
  const p = `Mann-Kendall ${pText(trend.pValue, 3)}`;
  if (!trend.significant || trend.trend === "none")
    return `No clear trend in the weekly cycle time (${p}).`;
  return trend.trend === "up"
    ? `Cycle time is trending up week by week (${p}): items are taking longer.`
    : `Cycle time is trending down week by week (${p}): items are finishing faster.`;
}
