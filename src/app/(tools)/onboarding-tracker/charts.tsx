"use client";

// Recharts lives here so the Onboarding Tracker page loads it only when the
// ramp curve mounts. Import this module through next/dynamic.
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
import { plottedPoints, type RampPoint } from "./model";

/**
 * The average share of milestones reached by each day since the start. A
 * day too few people have reached has no point (a gap, not a dip).
 */
export function RampCurveChart({ data }: { data: RampPoint[] }) {
  const chartMotion = useChartMotion();
  // A single point (only day 0 has enough people yet) makes no segment, so
  // it is drawn as a dot; a line needs none.
  const dot = plottedPoints(data) === 1 ? dotMark(chartTheme.colors.cyan) : false;
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <LineChart
        data={data}
        margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="day" tickFormatter={(v) => `${v}d`} />
        <YAxis {...valueAxis} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          labelFormatter={(v, payload) => {
            const reached = (payload?.[0]?.payload as RampPoint | undefined)?.reached;
            return reached ? `Day ${v} · ${reached} people` : `Day ${v}`;
          }}
          formatter={(v) => [typeof v === "number" ? `${v.toFixed(1)}%` : String(v), "% complete"]}
        />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="avgPct"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dot}
          connectNulls={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
