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
} from "recharts";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";
import { chartTheme } from "@/components/charts/chart-theme";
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
}: {
  viewBox?: { x?: number; y?: number };
  marks: readonly PercentileMarker[];
}) {
  const x = viewBox?.x ?? 0;
  const y = viewBox?.y ?? 0;
  return (
    <text x={x} y={y - 6} textAnchor="middle" fontSize={12}>
      {marks.map((m, i) => (
        <tspan key={m.key} fill={m.color}>
          {i > 0 && <tspan fill={chartTheme.axisColor}> / </tspan>}
          {m.label}
        </tspan>
      ))}
    </text>
  );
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
        margin={{ top: 24, right: 20, left: 0, bottom: 0 }}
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
        {/* A marker only where its percentile lands in a bucket (and once it may be quoted);
            the line takes the highest percentile's colour when two share a bucket. */}
        {markersByBucket(stats).map((g) => (
          <ReferenceLine
            key={g.bucket}
            x={g.bucket}
            stroke={g.marks[g.marks.length - 1].color}
            strokeDasharray="4 2"
            label={<BucketMarkLabel marks={g.marks} />}
          />
        ))}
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
      <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 20 }} accessibilityLayer={false}>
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
        {MARKERS.map((m) => {
          const v = stats[m.key];
          return v === null ? null : (
            <ReferenceLine
              key={m.key}
              y={v}
              stroke={m.color}
              strokeDasharray="5 3"
              label={{
                value: `${m.label} (${v}d)`,
                fill: m.color,
                fontSize: 12,
                position: "right",
              }}
            />
          );
        })}
        {cusumAnnotations.map((a, i) => (
          <CausalLine key={i} annotation={a} />
        ))}
        <Scatter {...chartMotion} data={scatterData} fill={colors.cyan} fillOpacity={0.8} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}
