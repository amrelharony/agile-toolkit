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
import { chartTheme } from "@/components/charts/chart-theme";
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
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="date"
          interval="preserveStartEnd"
          tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          domain={[1, 5]}
          ticks={[1, 2, 3, 4, 5]}
        />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="avg"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={{ r: 3 }}
          name="Daily avg"
        />
        {changepoints.map((cp, i) => (
          <CausalLine key={`cusum-${i}`} annotation={cp} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
