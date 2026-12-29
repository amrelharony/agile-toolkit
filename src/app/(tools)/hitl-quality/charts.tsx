"use client";

// Recharts lives here so the HITL page loads it only when the trend chart
// mounts. Import this module through next/dynamic, never statically.
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface HitlTrendPoint {
  date: string;
  mean: number;
  n: number;
  sum: number;
}

export function HitlMeanRatingChart({ data }: { data: HitlTrendPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="date" />
        <YAxis {...valueAxis} domain={[1, 5]} />
        {/* A day of 4, 4 and 5 read "4.333333333333333". */}
        <Tooltip contentStyle={chartTheme.tooltipStyle} formatter={(v) => Number(v).toFixed(2)} />
        <Line
          {...chartMotion}
          dataKey="mean"
          name="Mean rating"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
