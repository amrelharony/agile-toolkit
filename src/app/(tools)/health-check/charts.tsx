"use client";

// Recharts lives here so the health check loads it only when the trend
// chart mounts. Import this module through next/dynamic, never statically.
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { cutToWidth } from "@/lib/charts/chart-text";
import type { HealthTrendRow } from "./chart-text";

/**
 * Health per saved check, 0–100% (yellow counts half): one line, so the
 * direction reads at a glance. Each dimension's light is in the figure's
 * table, where eight overlapping lines on three levels never were.
 */
export function HealthTrendChart({ data }: { data: HealthTrendRow[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={260}>
      {/* ChartFigure hides the plot from assistive tech behind its summary and
          table, so the SVG mustn't be a tab stop. */}
      <LineChart
        data={data}
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="name"
          interval="preserveStartEnd"
          // One long name took the whole axis, and the other checks lost theirs.
          tickFormatter={(name: string) => cutToWidth(name, 80)}
        />
        <YAxis
          {...valueAxis}
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tickFormatter={(v) => `${v}%`}
          width={48}
        />
        <ReferenceLine y={75} stroke={chartTheme.axisColor} strokeDasharray="6 4" />
        <Tooltip contentStyle={chartTheme.tooltipStyle} formatter={(v) => [`${v}%`, "Health"]} />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="health"
          name="Health"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          connectNulls
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
