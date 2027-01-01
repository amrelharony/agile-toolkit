/**
 * The DORA trend chart in words: a one-sentence summary and the four plotted
 * series as a table, both built from the rows the chart draws.
 */

import { NO_VALUE, listAnd, move, type ChartText } from "@/lib/charts/chart-text";
import {
  DORA_METRIC_LABEL,
  doraBand,
  formatMetric,
  measurement,
  type DoraBand,
  type DoraMetric,
} from "@/lib/dora/bands";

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
  /** The sample's bands (sampleBands): none for a filled number with too little behind it. */
  bands?: Record<DoraMetric, DoraBand | null>;
  /** Its time to restore is an average, filled by the rule before the median (restoreIsAverage). */
  restoreIsAverage?: boolean;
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

const isAverage = (row: DoraTrendRow, metric: DoraMetric) =>
  metric === "mttrHours" && row.restoreIsAverage === true && row.mttrHours !== null;

/**
 * The quarters whose `metric` can be compared: those that measured it, less
 * an average beside medians. Once a team fills by the median, the fall from
 * the quarters before would only show the change of method.
 */
export function comparedRows(
  rows: readonly DoraTrendRow[],
  metric: DoraMetric
): readonly DoraTrendRow[] {
  const measured = rows.filter((r) => plotted(r, metric) !== null);
  const rest = measured.filter((r) => !isAverage(r, metric));
  return rest.length > 0 ? rest : measured;
}

/** A plotted value back in the stored unit, for its band. */
const stored = (metric: DoraMetric, v: number) => (metric === "changeFailRate" ? v / 100 : v);

/** A plotted quarter's band for `metric`, as the page's tiles and rows give it. */
const bandOf = (row: DoraTrendRow, metric: DoraMetric): DoraBand | null => {
  if (row.bands) return row.bands[metric];
  const v = plotted(row, metric);
  return v === null ? null : doraBand(metric, stored(metric, v));
};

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
 *   "2026-Q4: time to restore 1 h; 2026-Q4 is Elite; 2026-Q3 is an average, so it isn't compared: refill it from your data."
 */
export function metricTrendText(metric: DoraMetric, rows: readonly DoraTrendRow[]): ChartText {
  const label = DORA_METRIC_LABEL[metric];
  const show = (v: number) => formatMetric(metric, stored(metric, v));
  const compared = comparedRows(rows, metric);
  const measured = compared.map((r) => ({
    quarter: r.quarter,
    v: plotted(r, metric) as number,
    band: bandOf(r, metric),
  }));
  const gaps = rows.filter((r) => plotted(r, metric) === null).map((r) => r.quarter);
  const averages = rows
    .filter((r) => isAverage(r, metric) && !compared.includes(r))
    .map((r) => r.quarter);
  let summary: string;
  if (rows.length === 0) {
    summary = "No quarters added yet.";
  } else if (measured.length === 0) {
    summary = `${label} is not measured in ${rows.length === 1 ? rows[0].quarter : "any quarter"}.`;
  } else {
    const a = measured[0];
    const b = measured[measured.length - 1];
    // At long durations the human-friendly unit (days or weeks) may
    // conceal a small movement. Give both exact hours in that case.
    const describe =
      a.v !== b.v &&
      show(a.v) === show(b.v) &&
      (metric === "leadTimeHours" || metric === "mttrHours")
        ? hours
        : show;
    const where = b.band ? `; ${b.quarter} is ${b.band}` : "";
    const missing =
      (gaps.length > 0 ? `; not measured in ${gapText(gaps)}` : "") +
      (averages.length === 0
        ? ""
        : averages.length === 1
          ? `; ${averages[0]} is an average, so it isn't compared: refill it from your data`
          : `; ${gapText(averages)} are averages, so they aren't compared: refill them from your data`);
    summary =
      measured.length === 1
        ? `${b.quarter}: ${label.toLowerCase()} ${show(b.v)}${where}${missing}.`
        : `From ${a.quarter} to ${b.quarter}, ${label.toLowerCase()} ${move(a.v, b.v, describe)}${where}${missing}.`;
  }
  return {
    summary,
    table: {
      caption: `${label} by quarter`,
      columns: ["Quarter", `${label} (${METRIC_UNIT[metric]})`, "Band"],
      rows: rows.map((r) => {
        const v = plotted(r, metric);
        return [r.quarter, v === null ? NO_VALUE : measurement(v), bandOf(r, metric) ?? NO_VALUE];
      }),
    },
  };
}

const metricCell = (v: number | null) => (v === null ? NO_VALUE : measurement(v));
const perWeek = (v: number) => String(measurement(v));
const hours = (v: number) => `${measurement(v)} hours`;
const pct = (v: number) => `${measurement(v)}%`;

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
        metricCell(r.deployFreqPerWeek),
        metricCell(r.leadTimeHours),
        metricCell(r.changeFailRatePct),
        metricCell(r.mttrHours),
      ]),
    },
  };
}
