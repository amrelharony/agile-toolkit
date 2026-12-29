"use client";

// Recharts lives here so the Test Pyramid page loads it only when the chart
// mounts. Import this module through next/dynamic.
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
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
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** Each layer's share (whole percent) per snapshot; a snapshot without one is a gap. */
export function ShapeOverTimeChart({
  data,
}: {
  data: { day: string; unit: number | null; integration: number | null; e2e: number | null }[];
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="day" />
        <YAxis {...valueAxis} domain={[0, 100]} unit="%" />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => `${v}%`}
          itemSorter={asDrawn}
        />
        <Legend {...chartLegend} />
        <Line
          {...chartMotion}
          dataKey="unit"
          name="Unit"
          stroke={chartTheme.colors.green}
          legendType="plainline"
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.green)}
        />
        <Line
          {...chartMotion}
          dataKey="integration"
          name="Integration"
          stroke={chartTheme.colors.cyan}
          legendType="plainline"
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
        />
        <Line
          {...chartMotion}
          dataKey="e2e"
          name="E2E"
          stroke={chartTheme.colors.amber}
          legendType="plainline"
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.amber)}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
