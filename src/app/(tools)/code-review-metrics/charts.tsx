"use client";

// Recharts lives here so the code-review page loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { BarGroup, columnMark, dotMark, GROUP_GAP, PointMark } from "@/components/charts/marks";
import { ruledNet, ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { ControlLimits } from "@/lib/analytics/control-chart";

/** ChartCard's ResponsiveContainer injects these. */
interface SizeProps {
  width?: number;
  height?: number;
}

/** Median working hours per PR size band: first review and merge side by side. */
export function BandChart({
  data,
}: {
  data: Array<{ band: string; firstReview: number | null; cycle: number | null }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 8, right: 12, left: -8, bottom: 0 }}
        barGap={GROUP_GAP}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="band" />
        <YAxis {...valueAxis} unit="h" />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} />
        <BarGroup places={data.length} bars={2}>
          <Bar
            {...chartMotion}
            {...columnMark}
            dataKey="firstReview"
            name="Median first review (working h)"
            fill={chartTheme.colors.cyan}
          />
          <Bar
            {...chartMotion}
            {...columnMark}
            dataKey="cycle"
            name="Median cycle (working h)"
            fill={chartTheme.colors.purple}
          />
        </BarGroup>
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * The median working cycle per merge week; a week with too few merges for
 * a median is a gap. With `control`, its XmR limits (Advanced analysis).
 */
export function WeeklyMedianChart({
  data,
  control,
}: {
  data: Array<{ week: string; median: number | null }>;
  control?: ControlLimits | null;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* Right: room for the limits' names beside the plot. */}
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 8, right: 32, left: -8, bottom: 0 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="week" />
        <YAxis {...valueAxis} unit="h" />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        {control && (
          <>
            <ReferenceLine
              y={control.centerLine}
              stroke={chartTheme.colors.cyan}
              strokeDasharray="2 4"
              strokeOpacity={0.55}
              label={{ value: "X̄", fill: chartTheme.colors.cyan, fontSize: 12, position: "right" }}
              ifOverflow="extendDomain"
            />
            <ReferenceLine
              y={control.ucl}
              stroke={chartTheme.colors.red}
              strokeDasharray="2 4"
              strokeOpacity={0.55}
              label={{ value: "UCL", fill: chartTheme.colors.red, fontSize: 12, position: "right" }}
              ifOverflow="extendDomain"
            />
          </>
        )}
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="median"
          name="Median cycle (working h)"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          connectNulls={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PrSizeScatterChart({
  data,
  width,
  height,
}: SizeProps & {
  data: Array<{ linesChanged: number; cycleWorkingH: number; label: string }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <ScatterChart
      accessibilityLayer={false}
      width={width}
      height={height}
      margin={{ top: 10, right: 16, left: 0, bottom: 10 }}
    >
      <CartesianGrid {...ruledNet} />
      <XAxis {...baseAxis} type="number" dataKey="linesChanged" name="Lines changed" />
      <YAxis
        {...valueAxis}
        type="number"
        dataKey="cycleWorkingH"
        name="Working hours to merge"
        unit="h"
      />
      <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={chartTheme.tooltipStyle} />
      <Scatter {...chartMotion} data={data} fill={chartTheme.colors.cyan} shape={PointMark} />
    </ScatterChart>
  );
}
