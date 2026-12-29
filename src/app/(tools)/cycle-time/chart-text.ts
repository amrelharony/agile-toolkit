/**
 * The cycle-time histogram and scatter plot in words: one-sentence summaries
 * and the plotted data as tables, built from the data the charts draw.
 */

import { chartTheme } from "@/components/charts/chart-theme";
import { fmt, plural, type ChartText } from "@/lib/charts/chart-text";
import type { HistogramDatum, ScatterDatum } from "./types";
import { BUCKETS, SOURCE_LABEL } from "./helpers";

const days = (n: number) => plural(n, "day");

/** The percentiles a summary quotes; null until there are enough items. */
export interface QuotedPercentiles {
  median: number | null;
  p85: number | null;
  p95: number | null;
}

/**
 * The percentile markers, shared by the charts and the histogram's legend so
 * their colours match. P50 is green, never the bars' blue, so its line shows.
 */
export const PERCENTILE_MARKERS = [
  { key: "median", label: "P50", color: chartTheme.colors.green },
  { key: "p85", label: "P85", color: chartTheme.colors.amber },
  { key: "p95", label: "P95", color: chartTheme.colors.red },
] as const;

export type PercentileMarker = (typeof PERCENTILE_MARKERS)[number];

/**
 * The markers that land in each bucket, in order: two percentiles in one
 * bucket share a line and one label ("P85 / P95"), so neither hides the other.
 */
export function markersByBucket(
  stats: QuotedPercentiles
): { bucket: string; marks: PercentileMarker[] }[] {
  const groups: { bucket: string; marks: PercentileMarker[] }[] = [];
  for (const m of PERCENTILE_MARKERS) {
    const v = stats[m.key];
    const bucket = v === null ? undefined : BUCKETS.find((b) => v >= b.min && v <= b.max);
    if (!bucket) continue;
    const group = groups.find((g) => g.bucket === bucket.label);
    if (group) group.marks.push(m);
    else groups.push({ bucket: bucket.label, marks: [m] });
  }
  return groups;
}

export function histogramText(
  bars: readonly HistogramDatum[],
  stats: QuotedPercentiles
): ChartText {
  const total = bars.reduce((s, b) => s + b.count, 0);
  let summary: string;
  if (total === 0) {
    summary = "No items with a cycle time yet.";
  } else {
    // The tallest bar; the first one wins a tie.
    const mode = bars.reduce((best, b) => (b.count > best.count ? b : best), bars[0]);
    const spread =
      stats.median !== null && stats.p85 !== null && stats.p95 !== null
        ? `half finished within ${days(stats.median)}, 85% within ${fmt(stats.p85)} and 95% within ${fmt(
            stats.p95
          )}; `
        : "";
    summary = `${plural(total, "item")}: ${spread}the most common range is ${mode.bucket} (${plural(
      mode.count,
      "item"
    )}).`;
  }

  return {
    summary,
    table: {
      caption: "Items by cycle time",
      columns: ["Cycle time", "Items"],
      rows: bars.map((b) => [b.bucket, b.count]),
    },
  };
}

/**
 * The scatter in words. `shifts` are the change points drawn on it (from
 * Advanced analysis' sample floor): the summary names them too, so the
 * text says what the lines on the plot say.
 */
export function scatterText(
  points: readonly ScatterDatum[],
  stats: QuotedPercentiles,
  shifts: readonly { detail: string }[] = []
): ChartText {
  let summary: string;
  if (points.length === 0) {
    summary = "No items with a cycle time yet.";
  } else {
    const values = points.map((p) => p.cycleTime);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const first = points[0].doneOn;
    const last = points[points.length - 1].doneOn;
    const quoted =
      stats.median !== null && stats.p85 !== null
        ? `; the median is ${days(stats.median)} and 85% took ${days(stats.p85)} or less`
        : "";
    summary =
      points.length === 1
        ? `One item, finished on ${first}, with a cycle time of ${days(values[0])}.`
        : `Cycle times of ${plural(points.length, "item")} finished from ${first} to ${last}, in order of completion, ${min === max ? "are all" : `range from ${fmt(min)} to`} ${days(max)}${quoted}.`;
    if (shifts.length > 0) {
      summary = `${summary} Marked on the chart: ${shifts.map((s) => s.detail).join(" ")}`;
    }
  }

  return {
    summary,
    table: {
      caption: "Cycle time of each item, in order of completion",
      columns: ["Finished", "Item", "Source", "Cycle time (days)"],
      rows: points.map((p) => [
        p.doneOn,
        p.name.trim() || "Untitled",
        SOURCE_LABEL[p.source],
        p.cycleTime,
      ]),
    },
  };
}
