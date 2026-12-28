"use client";

// Recharts lives here so the hallucination log loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { CauseCount } from "@/lib/hallucinations/causes";

export function SeverityCountsChart({
  data,
}: {
  data: Array<{ severity: string; count: number }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} accessibilityLayer={false}>
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis dataKey="severity" stroke={chartTheme.axisColor} fontSize={11} />
        {/* Whole incidents: one open incident gave an axis of 0.25, 0.5 and 0.75. */}
        <YAxis allowDecimals={false} stroke={chartTheme.axisColor} fontSize={11} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Bar {...chartMotion} dataKey="count" fill={chartTheme.colors.red} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/**
 * Open incidents by cause, with the closed ones as a second, lighter bar.
 * Across, so every cause is named on a phone: along the bottom,
 * "context-window" pushed others off. ChartFigure hides the plot behind its
 * summary and table, so the SVG mustn't be a tab stop.
 */
export function CauseCountsChart({ data }: { data: CauseCount[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" accessibilityLayer={false}>
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis type="number" allowDecimals={false} stroke={chartTheme.axisColor} fontSize={11} />
        <YAxis
          type="category"
          dataKey="cause"
          width={100}
          interval={0}
          stroke={chartTheme.axisColor}
          fontSize={11}
        />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Legend wrapperStyle={chartTheme.legendStyle} />
        <Bar {...chartMotion} dataKey="open" fill={chartTheme.colors.purple} />
        <Bar
          {...chartMotion}
          dataKey="closed"
          fill={chartTheme.colors.purple}
          fillOpacity={0.2}
          stroke={chartTheme.colors.purple}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
