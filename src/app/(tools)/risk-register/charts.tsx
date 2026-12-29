"use client";

// Recharts lives here so the Risk Register route loads it only when the
// chart mounts. risk-register-client.tsx imports this via next/dynamic.
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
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
import { columnMark, dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface OpenRiskPoint {
  /** "Week 42". */
  week: string;
  raised: number;
  open: number;
}

/**
 * Risks raised each week (bars) and still open at each week's end (the
 * line), oldest first. The legend and the table name both series, so the
 * colour is never the only cue.
 */
export function OpenRisksChart({ data }: { data: OpenRiskPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={240}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <ComposedChart
        data={data}
        margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="week" interval="preserveStartEnd" />
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} />
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="raised"
          name="Raised"
          fill={chartTheme.colors.purple}
        />
        <Line
          dataKey="open"
          name="Open at week end"
          stroke={chartTheme.colors.cyan}
          legendType="plainline"
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
