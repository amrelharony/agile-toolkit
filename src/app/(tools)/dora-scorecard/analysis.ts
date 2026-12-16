/**
 * The DORA Scorecard's advanced statistics, as sentences: a trend test per
 * metric, and control limits and change points on deploy frequency. The old
 * page ran control limits and CUSUM from 4 quarters and the trend test from
 * 5, out in the open; a year of quarters is noise to those methods, so they
 * now wait for MIN_SAMPLE (trend: 6, change point: 8 quarters) and sit in
 * the collapsed "Advanced analysis". Pure.
 */

import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { mannKendall } from "@/lib/analytics/trend-test";
import { xmrLimits } from "@/lib/analytics/control-chart";
import { cusum } from "@/lib/analytics/changepoint";
import {
  DORA_BANDS,
  DORA_METRICS,
  DORA_METRIC_LABEL,
  formatMetric,
  type DoraMetric,
} from "@/lib/dora/bands";
import { plotted, type DoraTrendRow } from "./chart-text";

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

const p = (v: number) => (v < 0.001 ? "p < 0.001" : `p = ${v.toFixed(3)}`);

const stored = (metric: DoraMetric, v: number) => (metric === "changeFailRate" ? v / 100 : v);

/** mannKendall confirms a trend only from this many points (its normal approximation). */
const CONFIRMS_FROM = 10;

function trendText(metric: DoraMetric, series: number[], quarters: number): string {
  const label = DORA_METRIC_LABEL[metric];
  // Quarters that didn't measure it are left out, never counted as 0.
  if (!enoughData(series.length, "trend")) {
    return `${label}: measured in ${series.length} of ${quarters} quarters; a trend test needs ${MIN_SAMPLE.trend}.`;
  }
  const r = mannKendall(series);
  if (!r.significant || r.trend === "none") {
    // Below 10 points the test never confirms one, however steady: say which
    // way it leans rather than a bare "no trend" next to a small p.
    const lean =
      series.length < CONFIRMS_FROM && r.z !== 0
        ? `, leaning ${r.z > 0 ? "up" : "down"}; the test confirms a trend from ${CONFIRMS_FROM} quarters`
        : "";
    return `${label}: no confirmed trend (${p(r.pValue)})${lean}.`;
  }
  const better = DORA_BANDS.higherIsBetter[metric] ? r.trend === "up" : r.trend === "down";
  return `${label}: ${r.trend === "up" ? "rising" : "falling"} (${p(r.pValue)}), ${
    better ? "the better direction" : "the worse direction"
  }.`;
}

/** A metric's measured values, oldest first: quarters that didn't measure it are left out. */
const measuredSeries = (rows: readonly DoraTrendRow[], m: DoraMetric) =>
  rows.map((r) => plotted(r, m)).filter((v): v is number => v !== null);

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
  const points = cusum(deploys);
  const shifts =
    points.length === 0
      ? "CUSUM finds no lasting shift in deploy frequency."
      : `CUSUM finds ${points
          .map(
            (c) =>
              `a ${c.direction === "up" ? "lift" : "drop"} at ${measured[c.index]?.quarter ?? "?"}`
          )
          .join(", ")} in deploy frequency.`;
  return { ...base, control, shifts };
}
