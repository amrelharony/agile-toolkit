"use client";

// Recharts lives here so the cycle-time page loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  Label as RechartsLabel,
  useChartWidth,
  useXAxisScale,
  useYAxisScale,
} from "recharts";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";
import { chartTheme } from "@/components/charts/chart-theme";
import { liftSideLabels } from "@/components/charts/side-labels";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { isoFromDayNumber } from "@/lib/sprints/calendar";
import type { HistogramDatum, ScatterDatum } from "./types";
import {
  PERCENTILE_MARKERS as MARKERS,
  type PercentileMarker,
  type QuotedPercentiles,
} from "./chart-text";
import { BUCKETS } from "./helpers";
import { HistogramTooltip, ScatterTooltip } from "./components/chart-tooltips";
import { LABEL_ROW_PX, stackTopLabels } from "../burndown/charts";

const { colors } = chartTheme;

/**
 * The markers that land in each bucket, in order: two percentiles in one
 * bucket share a line and one label ("P85 / P95"), so neither hides the other.
 */
export function markersByBucket(
  stats: QuotedPercentiles
): { bucket: string; marks: PercentileMarker[] }[] {
  const groups: { bucket: string; marks: PercentileMarker[] }[] = [];
  for (const m of MARKERS) {
    const v = stats[m.key];
    const bucket = v === null ? undefined : BUCKETS.find((b) => v >= b.min && v <= b.max);
    if (!bucket) continue;
    const group = groups.find((g) => g.bucket === bucket.label);
    if (group) group.marks.push(m);
    else groups.push({ bucket: bucket.label, marks: [m] });
  }
  return groups;
}

/** A bucket line's label above the plot: each percentile in its own colour. */
function BucketMarkLabel({
  viewBox,
  marks,
  dx,
  row,
}: {
  viewBox?: { x?: number; y?: number };
  marks: readonly PercentileMarker[];
  /** How far left of its line it sits, to stay inside the chart. */
  dx: number;
  /** Rows above the one next to the plot. */
  row: number;
}) {
  const x = (viewBox?.x ?? 0) + dx;
  const y = viewBox?.y ?? 0;
  return (
    <text x={x} y={y - 6 - row * LABEL_ROW_PX} textAnchor="middle" fontSize={12}>
      {marks.map((m, i) => (
        <tspan key={m.key} fill={m.color}>
          {i > 0 && <tspan fill={chartTheme.axisColor}> / </tspan>}
          {m.label}
        </tspan>
      ))}
    </text>
  );
}

/**
 * A marker only where its percentile lands in a bucket (and once it may be
 * quoted); the line takes the highest percentile's colour when two share a
 * bucket. A label that would touch its neighbour's goes a row up.
 */
function BucketMarkers({ stats }: { stats: QuotedPercentiles }) {
  const xOf = useXAxisScale();
  const chartWidth = useChartWidth();
  const groups = markersByBucket(stats);
  const labels = groups.map((g) => {
    const label = g.marks.map((m) => m.label).join(" / ");
    const line = xOf?.(g.bucket, { position: "middle" }) ?? 0;
    // "P50 / P85 / P95" over the last bucket ran past a phone's chart.
    const x = chartWidth ? Math.min(line, chartWidth - (7 * label.length) / 2) : line;
    return { label, x, dx: x - line };
  });
  const rows = stackTopLabels(labels);
  return groups.map((g, i) => (
    <ReferenceLine
      key={g.bucket}
      x={g.bucket}
      stroke={g.marks[g.marks.length - 1].color}
      strokeDasharray="4 2"
      label={<BucketMarkLabel marks={g.marks} dx={labels[i].dx} row={xOf ? rows[i] : 0} />}
    />
  ));
}

const lineLabel = (label: string, days: number) => `${label} (${days}d)`;

/** The percentile lines across the scatter plot, each named to its right. */
function PercentileLines({ stats }: { stats: QuotedPercentiles }) {
  const yOf = useYAxisScale();
  const lines = MARKERS.flatMap((m) => {
    const v = stats[m.key];
    return v === null ? [] : [{ ...m, v, y: yOf?.(v) ?? 0 }];
  });
  const at = liftSideLabels(lines.map((l) => l.y));
  return lines.map((l, i) => (
    <ReferenceLine
      key={l.key}
      y={l.v}
      stroke={l.color}
      strokeDasharray="5 3"
      label={{
        value: lineLabel(l.label, l.v),
        fill: l.color,
        fontSize: 12,
        position: "right",
        dy: at[i] - l.y,
      }}
    />
  ));
}

/** The px beside the plot that "P95 (120d)" takes, more for a longer age. */
function lineNamesWidth(stats: QuotedPercentiles): number {
  const letters = MARKERS.map((m) => lineLabel(m.label, stats[m.key] ?? 0).length);
  return Math.max(70, 7 * Math.max(...letters));
}

/** "5 Oct" for a day number on the time axis. */
export function shortDay(n: number): string {
  const [y, m, d] = isoFromDayNumber(n).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Cycle-time distribution across fixed day-buckets with P50/P85/P95 markers. */
export function CycleTimeHistogramChart({
  histogramData,
  stats,
}: {
  histogramData: HistogramDatum[];
  stats: QuotedPercentiles;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={380}>
      {/* ChartFigure hides the plot from assistive tech behind its summary and
          table, so the SVG mustn't be a tab stop. */}
      <BarChart
        data={histogramData}
        margin={{ top: 24 + LABEL_ROW_PX, right: 20, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          dataKey="bucket"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          allowDecimals={false}
          label={{
            value: "Items",
            angle: -90,
            position: "insideLeft",
            fill: chartTheme.axisColor,
            fontSize: 12,
          }}
        />
        <Tooltip content={<HistogramTooltip />} />
        <Bar
          {...chartMotion}
          dataKey="count"
          fill={colors.cyan}
          fillOpacity={0.8}
          radius={[4, 4, 0, 0]}
        />
        <BucketMarkers stats={stats} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Each item's cycle time at its finish date, with percentile and CUSUM markers. */
export function CycleTimeScatterChart({
  scatterData,
  stats,
  cusumAnnotations,
}: {
  scatterData: ScatterDatum[];
  stats: QuotedPercentiles;
  cusumAnnotations: CausalAnnotationData[];
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={380}>
      {/* ChartFigure hides the plot from assistive tech (see above). */}
      {/* Room on the right for the lines' names, and on top for one lifted over its line. */}
      <ScatterChart
        margin={{ top: 24, right: lineNamesWidth(stats), left: 0, bottom: 20 }}
        accessibilityLayer={false}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          dataKey="x"
          type="number"
          name="Finished"
          domain={["dataMin", "dataMax"]}
          tickFormatter={shortDay}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          allowDecimals={false}
        >
          <RechartsLabel
            value="Finished"
            offset={-10}
            position="insideBottom"
            fill={chartTheme.axisColor}
            fontSize={12}
          />
        </XAxis>
        <YAxis
          dataKey="cycleTime"
          type="number"
          name="Days"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          label={{
            value: "Cycle time (days)",
            angle: -90,
            position: "insideLeft",
            fill: chartTheme.axisColor,
            fontSize: 12,
          }}
        />
        <Tooltip content={<ScatterTooltip />} />
        <PercentileLines stats={stats} />
        {cusumAnnotations.map((a, i) => (
          <CausalLine key={i} annotation={a} />
        ))}
        <Scatter {...chartMotion} data={scatterData} fill={colors.cyan} fillOpacity={0.8} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}
