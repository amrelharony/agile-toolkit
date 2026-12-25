"use client";

// Recharts lives here so the page loads it only when the stage chart
// mounts. Import this module through next/dynamic.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { useMediaQuery } from "@/hooks/use-media-query";
import { axisName } from "@/lib/charts/chart-text";
import type { StageBar } from "./chart-text";

const { colors } = chartTheme;

/** A tooltip no wider than a phone's chart, whatever the name in it. */
const WRAPPED = { maxWidth: 190, whiteSpace: "normal", overflowWrap: "anywhere" } as const;

/** Height per stage row, so long maps get room instead of squeezed bars. */
const ROW_HEIGHT = 36;

/**
 * Each stage of the map in order, its lead time split into work (process)
 * and waiting: the longest amber bar is the bottleneck. Horizontal, so the
 * stage names read on a phone.
 */
export function StageTimesChart({ data }: { data: StageBar[] }) {
  const chartMotion = useChartMotion();
  // A wider axis, and more of each name, from sm.
  const nameWidth = useMediaQuery("(min-width: 640px)") ? 200 : 112;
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
        <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          unit=" d"
        />
        <YAxis
          type="category"
          dataKey="name"
          width={nameWidth}
          tickFormatter={(name: string) => axisName(name, nameWidth)}
          // As a style: the axis measures its lines by that alone, else as if at 16 px.
          tick={{ fill: chartTheme.axisColor, style: { fontSize: "12px" } }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip contentStyle={{ ...chartTheme.tooltipStyle, ...WRAPPED }} />
        <Legend wrapperStyle={chartTheme.legendStyle} />
        <Bar
          {...chartMotion}
          dataKey="process"
          name="Work (process)"
          stackId="lead"
          fill={colors.cyan}
          stroke={chartTheme.cardBackground}
          strokeWidth={2}
          maxBarSize={24}
        />
        <Bar
          {...chartMotion}
          dataKey="wait"
          name="Waiting"
          stackId="lead"
          fill={colors.amber}
          stroke={chartTheme.cardBackground}
          strokeWidth={2}
          maxBarSize={24}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
