"use client";

// Recharts lives here so the Mood Tracker page loads it only when the
// daily-average chart mounts. Import this module through next/dynamic.
import {
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";

interface DailyMoodChartProps {
  data: { date: string; avg: number }[];
  /** Lasting shifts to mark; the page passes them only from MIN_SAMPLE.changePoint days. */
  changepoints?: CausalAnnotationData[];
}

export function DailyMoodChart({ data, changepoints = [] }: DailyMoodChartProps) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={220}>
      {/* ChartFigure hides the plot from assistive tech behind its summary and
          table, so the SVG mustn't be a tab stop. */}
      <LineChart
        data={data}
        // Half a date to the right of the last dot, or its date is pushed left from under it.
        margin={{ top: 10, right: 36, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="date" interval="preserveStartEnd" />
        <YAxis {...valueAxis} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="avg"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          name="Daily avg"
        />
        {changepoints.map((cp, i) => (
          <CausalLine key={`cusum-${i}`} annotation={cp} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
