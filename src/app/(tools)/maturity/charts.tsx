"use client";

// Recharts lives here so the Maturity page loads it only when the trend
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
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { TrendPoint } from "./chart-text";

/** Overall maturity (0-100%) per saved assessment, oldest first. */
export function MaturityTrendChart({ data }: { data: TrendPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="label" />
        <YAxis {...valueAxis} domain={[0, 100]} unit="%" width={44} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${String(v)}%`, "Overall"]}
        />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="percentage"
          name="Overall"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
