"use client";

// Recharts lives here so the SLO Builder route loads it only when the chart
// mounts. slo-builder-client.tsx imports this via next/dynamic.
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme, CHART_COLORS } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { BudgetDay } from "@/lib/slo/budget";

interface BudgetUsedChartProps {
  /** One row per day; each SLO's share used is keyed by its id. */
  data: BudgetDay[];
  series: { id: string; name: string }[];
  width?: number;
  height?: number;
}

/**
 * The share of each budget used over its rolling window, day by day, with
 * the line where it is all gone. It falls when old errors leave the window;
 * the running total it replaced only ever rose, and stacked budgets of
 * different sizes on one scale.
 */
export function BudgetUsedChart({ data, series, width, height }: BudgetUsedChartProps) {
  const chartMotion = useChartMotion();
  return (
    <LineChart
      width={width}
      height={height}
      data={data}
      margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
      accessibilityLayer={false}
    >
      <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" />
      <XAxis dataKey="date" tick={{ fill: chartTheme.axisColor, fontSize: 11 }} minTickGap={24} />
      <YAxis
        unit="%"
        domain={[0, (max: number) => Math.max(100, Math.ceil(max / 10) * 10)]}
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
      />
      <Tooltip contentStyle={chartTheme.tooltipStyle} formatter={(v) => `${v}%`} />
      <Legend wrapperStyle={chartTheme.legendStyle} />
      <ReferenceLine y={100} stroke={chartTheme.axisColor} strokeDasharray="6 4" />
      {series.map((slo, i) => (
        <Line
          {...chartMotion}
          key={slo.id}
          type="stepAfter"
          // Read by id, so two SLOs with one name keep their own lines.
          dataKey={(d: BudgetDay) => d.used[slo.id]}
          name={slo.name}
          stroke={CHART_COLORS[i % CHART_COLORS.length]}
          strokeWidth={2}
          dot={false}
        />
      ))}
    </LineChart>
  );
}
