"use client";

// Recharts lives here so the RICE Scoring route loads it only when the chart
// mounts. rice-scoring-client.tsx imports this via next/dynamic.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartTheme, nameTooltipStyle, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** The top initiatives by RICE, one bar each, highest first (theme colours only). */
export function RiceScoreChart({ data }: { data: { title: string; score: number }[] }) {
  const chartMotion = useChartMotion();
  const nameAxis = useNameAxis(data.map((d) => d.title));
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure gives the chart its summary and table, so the SVG
          mustn't be a tab stop. */}
      <BarChart
        data={data}
        layout="vertical"
        margin={{ left: 8, right: 56 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" />
        <YAxis dataKey="title" {...nameAxis} />
        <Tooltip contentStyle={nameTooltipStyle} />
        <Bar
          {...chartMotion}
          {...barMark}
          dataKey="score"
          name="RICE"
          fill={chartTheme.colors.cyan}
        >
          <BarValues lying />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
