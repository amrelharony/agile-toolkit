"use client";

// Recharts lives here so the Impediments page loads it only when the weekly
// chart mounts. Import this module through next/dynamic.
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

export interface WeeklyPoint {
  /** "12 Oct" */
  week: string;
  raised: number;
  open: number;
}

const { colors } = chartTheme;

/**
 * Impediments raised each week (bars) against how many were still
 * unresolved (open or escalated) at the week's end (line): the bars say how
 * much new trouble arrives, the line whether the team is keeping up with it.
 */
export function WeeklyImpedimentsChart({ data }: { data: WeeklyPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={220}>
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
        <Bar {...chartMotion} {...columnMark} dataKey="raised" name="Raised" fill={colors.amber} />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="open"
          name="Unresolved at week end"
          stroke={colors.cyan}
          legendType="plainline"
          strokeWidth={2}
          dot={dotMark(colors.cyan)}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
