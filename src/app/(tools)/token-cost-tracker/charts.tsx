"use client";

// Recharts lives here so the Token Cost Tracker route loads it only when the
// chart mounts. token-cost-tracker-client.tsx imports this via next/dynamic.
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { tint } from "@/lib/utils/theme-color";
import { formatSignedCostUsd } from "@/lib/llm/pricing";

interface DailySpendChartProps {
  data: { date: string; cost: number; tokens: number }[];
  /** Daily budget line, in USD; null leaves it out. */
  dailyBudgetUsd: number | null;
}

export function DailySpendChart({ data, dailyBudgetUsd }: DailySpendChartProps) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis dataKey="date" stroke={chartTheme.axisColor} fontSize={11} />
        <YAxis stroke={chartTheme.axisColor} fontSize={11} />
        {/* The day's spend in the page's money format: a raw sum of sub-cent
            costs carries float drift (0.0024000000000000002). */}
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => formatSignedCostUsd(Number(v))}
        />
        {/* In the plot: to its right the name fell off the chart's edge. And the
            axis reaches up to it: a budget above every day's spend had no line. */}
        {dailyBudgetUsd !== null && (
          <ReferenceLine
            y={dailyBudgetUsd}
            ifOverflow="extendDomain"
            stroke={chartTheme.colors.red}
            strokeDasharray="4 4"
            label={{
              value: "daily budget",
              position: "insideBottomRight",
              fill: chartTheme.colors.red,
              fontSize: 11,
            }}
          />
        )}
        <Area
          {...chartMotion}
          dataKey="cost"
          stroke={chartTheme.colors.cyan}
          fill={tint(chartTheme.colors.cyan, 13)}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
