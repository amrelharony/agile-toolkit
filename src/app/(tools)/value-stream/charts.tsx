"use client";

// Recharts lives here so the page loads it only when the stage chart
// mounts. Import this module through next/dynamic.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  chartLegend,
  chartTheme,
  nameTooltipStyle,
  valueAxis,
} from "@/components/charts/chart-theme";
import { barMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { StageBar } from "./chart-text";

const { colors } = chartTheme;

/** Height per stage row, so long maps get room instead of squeezed bars. */
const ROW_HEIGHT = 36;

/**
 * Each stage of the map in order, its lead time split into work (process)
 * and waiting: the longest amber bar is the bottleneck. Horizontal, so the
 * stage names read on a phone.
 */
export function StageTimesChart({ data }: { data: StageBar[] }) {
  const chartMotion = useChartMotion();
  const nameAxis = useNameAxis(data.map((d) => d.name));
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, data.length * ROW_HEIGHT + 60)}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <BarChart
        data={data}
        layout="vertical"
        // 8 on the left is what the axis keeps free between a name and its line.
        margin={{ top: 4, right: 12, left: 8, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" unit=" d" />
        <YAxis dataKey="name" {...nameAxis} />
        <Tooltip contentStyle={nameTooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} />
        <Bar
          {...chartMotion}
          maxBarSize={barMark.maxBarSize}
          dataKey="process"
          name="Work (process)"
          stackId="lead"
          fill={colors.cyan}
          stroke={chartTheme.cardBackground}
          strokeWidth={2}
        />
        <Bar
          {...chartMotion}
          maxBarSize={barMark.maxBarSize}
          dataKey="wait"
          name="Waiting"
          stackId="lead"
          fill={colors.amber}
          stroke={chartTheme.cardBackground}
          strokeWidth={2}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
