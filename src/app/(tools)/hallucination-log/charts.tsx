"use client";

// Recharts lives here so the hallucination log loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export function SeverityCountsChart({
  data,
}: {
  data: Array<{ severity: string; count: number }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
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

/** Across, so every cause is named on a phone: along the bottom, "context-window" pushed others off. */
export function CauseCountsChart({ data }: { data: Array<{ cause: string; count: number }> }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical">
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
        <Bar {...chartMotion} dataKey="count" fill={chartTheme.colors.purple} />
      </BarChart>
    </ResponsiveContainer>
  );
}
