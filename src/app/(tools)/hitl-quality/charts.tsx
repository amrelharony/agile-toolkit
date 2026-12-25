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
import { chartTheme } from "@/components/charts/chart-theme";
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
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis dataKey="date" stroke={chartTheme.axisColor} fontSize={11} />
        <YAxis domain={[1, 5]} stroke={chartTheme.axisColor} fontSize={11} />
        {/* A day of 4, 4 and 5 read "4.333333333333333". */}
        <Tooltip contentStyle={chartTheme.tooltipStyle} formatter={(v) => Number(v).toFixed(2)} />
        <Line
          {...chartMotion}
          dataKey="mean"
          name="Mean rating"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={{ r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
