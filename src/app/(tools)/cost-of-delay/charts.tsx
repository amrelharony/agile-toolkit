"use client";

// Recharts lives here so the Cost of Delay route loads it only when the
// chart mounts. cost-of-delay-client.tsx imports this via next/dynamic.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { chartTheme, nameTooltipStyle, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** The initiatives with the highest CD3, one bar each, highest first (theme colours only). */
export function CostOfDelayChart({ data }: { data: { title: string; cd3: number }[] }) {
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
        <Bar {...chartMotion} {...barMark} dataKey="cd3" name="CD3" fill={chartTheme.colors.amber}>
          <BarValues lying />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
