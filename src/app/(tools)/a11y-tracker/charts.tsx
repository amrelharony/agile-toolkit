"use client";

// Recharts lives here so the a11y tracker loads it only when the chart
// mounts. Import this module through next/dynamic, never statically.
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import type { A11ySeverity } from "@/lib/stores/workspace-types";

export interface A11yOpenIssuesRow {
  date: string;
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
  total: number;
}

interface A11yOpenIssuesChartProps {
  data: A11yOpenIssuesRow[];
  severityColor: Record<A11ySeverity, string>;
  /** Injected by ChartCard's ResponsiveContainer. */
  width?: number;
  height?: number;
}

export function A11yOpenIssuesChart({
  data,
  severityColor,
  width,
  height,
}: A11yOpenIssuesChartProps) {
  return (
    <LineChart
      width={width}
      height={height}
      data={data}
      // The card has a summary and a table, so the plot is hidden from screen readers.
      accessibilityLayer={false}
      margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} vertical={false} />
      <XAxis
        dataKey="date"
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={{ stroke: chartTheme.gridColor }}
        tickLine={false}
      />
      <YAxis
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={false}
        tickLine={false}
        allowDecimals={false}
      />
      <Tooltip contentStyle={chartTheme.tooltipStyle} />
      <Legend wrapperStyle={chartTheme.legendStyle} />
      <Line
        type="stepAfter"
        dataKey="critical"
        stroke={severityColor.critical}
        strokeWidth={2}
        dot={false}
        name="Critical"
      />
      <Line
        type="stepAfter"
        dataKey="serious"
        stroke={severityColor.serious}
        strokeWidth={2}
        dot={false}
        name="Serious"
      />
      <Line
        type="stepAfter"
        dataKey="moderate"
        stroke={severityColor.moderate}
        strokeWidth={2}
        dot={false}
        name="Moderate"
      />
      <Line
        type="stepAfter"
        dataKey="minor"
        stroke={severityColor.minor}
        strokeWidth={2}
        dot={false}
        name="Minor"
      />
      <Line
        type="stepAfter"
        dataKey="total"
        stroke={chartTheme.colors.cyan}
        strokeWidth={1.5}
        strokeOpacity={0.55}
        dot={false}
        name="Total open"
      />
    </LineChart>
  );
}
