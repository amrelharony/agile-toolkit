/**
 * The DORA trend chart in words: a one-sentence summary and the four plotted
 * series as a table, both built from the rows the chart draws.
 */

import { NO_VALUE, cell, fmt, listAnd, move, type ChartText } from "@/lib/charts/chart-text";
import { DORA_METRIC_LABEL, doraBand, formatMetric, type DoraMetric } from "@/lib/dora/bands";

/**
 * One quarter's four numbers as the charts plot them (change failure as a
 * %). A metric not measured that quarter is null: a gap in its chart and
 * its table, never a 0.
 */
export interface DoraTrendRow {
  quarter: string;
  deployFreqPerWeek: number | null;
  leadTimeHours: number | null;
  changeFailRatePct: number | null;
  mttrHours: number | null;
}

/** A metric's unit in a table header. */
export const METRIC_UNIT: Record<DoraMetric, string> = {
  deployFreqPerWeek: "a week",
  leadTimeHours: "hours",
  changeFailRate: "%",
  mttrHours: "hours",
};

/** The value a chart plots for `metric`: change failure as a percentage, the rest as stored; null for a gap. */
export function plotted(row: DoraTrendRow, metric: DoraMetric): number | null {
  return metric === "changeFailRate" ? row.changeFailRatePct : row[metric];
}

/** A plotted value back in the stored unit, for its band. */
const stored = (metric: DoraMetric, v: number) => (metric === "changeFailRate" ? v / 100 : v);

/** The quarters `metric` wasn't measured in, in words: "2026-Q2", "2026-Q1 and 2026-Q2", "5 quarters". */
function gapText(quarters: readonly string[]): string {
  return quarters.length <= 3 ? listAnd([...quarters]) : `${quarters.length} quarters`;
}

/**
 * One metric's chart in words: how it moved across the quarters that
 * measured it and where it stands now, which quarters didn't measure it,
 * and each quarter's value with its band as a table.
 *
 *   "From 2026-Q1 to 2026-Q3, lead time fell from 48 hours to 20 hours; 2026-Q3 is Elite."
 *   "From 2026-Q1 to 2026-Q3, time to restore fell from 6 h to 2 h; 2026-Q3 is Elite; not measured in 2026-Q2."
 */
export function metricTrendText(metric: DoraMetric, rows: readonly DoraTrendRow[]): ChartText {
  const label = DORA_METRIC_LABEL[metric];
  const show = (v: number) => formatMetric(metric, stored(metric, v));
  const measured = rows.flatMap((r) => {
    const v = plotted(r, metric);
    return v === null ? [] : [{ quarter: r.quarter, v }];
  });
  const gaps = rows.filter((r) => plotted(r, metric) === null).map((r) => r.quarter);
  let summary: string;
  if (rows.length === 0) {
    summary = "No quarters added yet.";
  } else if (measured.length === 0) {
    summary = `${label} is not measured in ${rows.length === 1 ? rows[0].quarter : "any quarter"}.`;
  } else {
    const a = measured[0];
    const b = measured[measured.length - 1];
    const now = doraBand(metric, stored(metric, b.v));
    const where = now ? `; ${b.quarter} is ${now}` : "";
    const missing = gaps.length > 0 ? `; not measured in ${gapText(gaps)}` : "";
    summary =
      measured.length === 1
        ? `${b.quarter}: ${label.toLowerCase()} ${show(b.v)}${where}${missing}.`
        : `From ${a.quarter} to ${b.quarter}, ${label.toLowerCase()} ${move(a.v, b.v, show)}${where}${missing}.`;
  }
  return {
    summary,
    table: {
      caption: `${label} by quarter`,
      columns: ["Quarter", `${label} (${METRIC_UNIT[metric]})`, "Band"],
      rows: rows.map((r) => {
        const v = plotted(r, metric);
        return [
          r.quarter,
          cell(v, metric === "deployFreqPerWeek" ? 2 : 1),
          (v === null ? null : doraBand(metric, stored(metric, v))) ?? NO_VALUE,
        ];
      }),
    },
  };
}

const perWeek = (v: number) => fmt(v, 2);
const hours = (v: number) => `${fmt(v)} hours`;
const pct = (v: number) => `${fmt(v)}%`;

/**
 * How one metric moved between the first and last quarters, or which of
 * the two didn't measure it ("change failure rate not measured in 2026-Q3").
 */
function endsMove(
  name: string,
  a: DoraTrendRow,
  b: DoraTrendRow,
  pick: (r: DoraTrendRow) => number | null,
  show: (v: number) => string
): string {
  const from = pick(a);
  const to = pick(b);
  if (from !== null && to !== null) return `${name} ${move(from, to, show)}`;
  const gaps = [from === null ? a.quarter : null, to === null ? b.quarter : null].filter(
    (q): q is string => q !== null
  );
  return `${name} not measured in ${listAnd(gaps)}`;
}

export function doraTrendText(rows: readonly DoraTrendRow[]): ChartText {
  let summary: string;
  if (rows.length === 0) {
    summary = "No quarters added yet.";
  } else if (rows.length === 1) {
    const q = rows[0];
    const part = (v: number | null, text: (v: number) => string, none: string) =>
      v === null ? `${none} not measured` : text(v);
    summary = `${q.quarter}: ${listAnd([
      part(q.deployFreqPerWeek, (v) => `${perWeek(v)} deploys a week`, "deploys"),
      part(q.leadTimeHours, (v) => `${hours(v)} lead time`, "lead time"),
      part(q.changeFailRatePct, (v) => `a ${pct(v)} change failure rate`, "change failure rate"),
      part(q.mttrHours, (v) => `${hours(v)} to restore`, "time to restore"),
    ])}.`;
  } else {
    const a = rows[0];
    const b = rows[rows.length - 1];
    summary = `From ${a.quarter} to ${b.quarter}, ${listAnd([
      endsMove("deploys a week", a, b, (r) => r.deployFreqPerWeek, perWeek),
      endsMove("lead time", a, b, (r) => r.leadTimeHours, hours),
      endsMove("change failure rate", a, b, (r) => r.changeFailRatePct, pct),
      endsMove("time to restore", a, b, (r) => r.mttrHours, hours),
    ])}.`;
  }

  return {
    summary,
    table: {
      caption: "DORA metrics by quarter",
      columns: ["Quarter", "Deploys a week", "Lead time (h)", "Change failure (%)", "MTTR (h)"],
      rows: rows.map((r) => [
        r.quarter,
        cell(r.deployFreqPerWeek, 2),
        cell(r.leadTimeHours),
        cell(r.changeFailRatePct),
        cell(r.mttrHours),
      ]),
    },
  };
}
