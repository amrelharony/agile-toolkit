/**
 * The DORA Scorecard's advanced statistics, as sentences: a trend test per
 * metric, and control limits and change points on deploy frequency. The old
 * page ran control limits and change points from 4 quarters and the trend test from
 * 5, out in the open; a year of quarters is noise to those methods, so they
 * now wait for MIN_SAMPLE (trend: 6, change point: 8 quarters) and sit in
 * the collapsed "Advanced analysis". Pure.
 */

import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { mannKendall } from "@/lib/analytics/trend-test";
import { xmrLimits } from "@/lib/analytics/control-chart";
import { changePoints, changeText } from "@/lib/analytics/changepoint";
import { plural } from "@/lib/charts/chart-text";
import {
  DORA_BANDS,
  DORA_METRICS,
  DORA_METRIC_LABEL,
  formatMetric,
  type DoraMetric,
} from "@/lib/dora/bands";
import { comparedRows, plotted, type DoraTrendRow } from "./chart-text";
import { pText } from "@/lib/analytics/p-text";

export interface DoraAnalysis {
  quarters: number;
  /** Quarters that measured deploy frequency (its limits and shifts count these). */
  deployQuarters: number;
  /** One sentence per metric, from MIN_SAMPLE.trend quarters; null before. */
  trends: { metric: DoraMetric; text: string }[] | null;
  /** Deploy frequency's control limits, from MIN_SAMPLE.changePoint quarters. */
  control: string | null;
  /** Deploy frequency's change points, from MIN_SAMPLE.changePoint quarters. */
  shifts: string | null;
}

const p = (v: number) => pText(v, 3);

const stored = (metric: DoraMetric, v: number) => (metric === "changeFailRate" ? v / 100 : v);

function trendText(metric: DoraMetric, series: number[], quarters: number): string {
  const label = DORA_METRIC_LABEL[metric];
  // Quarters that didn't measure it are left out, never counted as 0.
  if (!enoughData(series.length, "trend")) {
    return `${label}: measured in ${series.length} of ${quarters} quarters; a trend test needs ${MIN_SAMPLE.trend}.`;
  }
  const r = mannKendall(series);
  if (!r.significant || r.trend === "none") {
    return `${label}: no confirmed trend (${p(r.pValue)}).`;
  }
  const better = DORA_BANDS.higherIsBetter[metric] ? r.trend === "up" : r.trend === "down";
  return `${label}: ${r.trend === "up" ? "rising" : "falling"} (${p(r.pValue)}), ${
    better ? "the better direction" : "the worse direction"
  }.`;
}

/** A metric's values that compare, oldest first: quarters that didn't measure it are left out. */
const measuredSeries = (rows: readonly DoraTrendRow[], m: DoraMetric) =>
  comparedRows(rows, m).map((r) => plotted(r, m) as number);

export function analyseDora(rows: readonly DoraTrendRow[]): DoraAnalysis {
  const n = rows.length;
  const trends = enoughData(n, "trend")
    ? DORA_METRICS.map((m) => ({ metric: m, text: trendText(m, measuredSeries(rows, m), n) }))
    : null;
  // Limits and shifts over the quarters that measured deploy frequency.
  const measured = rows.flatMap((r) =>
    r.deployFreqPerWeek === null ? [] : [{ quarter: r.quarter, deploys: r.deployFreqPerWeek }]
  );
  const base = { quarters: n, deployQuarters: measured.length, trends };
  if (!enoughData(measured.length, "changePoint")) return { ...base, control: null, shifts: null };

  const deploys = measured.map((r) => r.deploys);
  const limits = xmrLimits(deploys, true);
  const show = (v: number) => formatMetric("deployFreqPerWeek", stored("deployFreqPerWeek", v));
  const outside = measured.filter((r) => r.deploys > limits.ucl || r.deploys < limits.lcl);
  const control = `Deploy frequency's control limits run from ${show(limits.lcl)} to ${show(
    limits.ucl
  )} around ${show(limits.centerLine)}; ${
    outside.length === 0
      ? "no quarter falls outside them."
      : `${outside.map((r) => r.quarter).join(", ")} ${outside.length === 1 ? "falls" : "fall"} outside them.`
  }`;
  const points = changePoints(deploys);
  const shifts =
    points.length === 0
      ? `No clear lasting change in deploy frequency (change-point test over ${plural(measured.length, "quarter")}).`
      : `${points
          .map(
            (c) =>
              `Deploy frequency ${changeText(c, show)} from ${measured[c.index]?.quarter ?? "?"}`
          )
          .join("; ")} (change-point test).`;
  return { ...base, control, shifts };
}
