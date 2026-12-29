"use client";

// Recharts lives here so the ADKAR page loads it only when the chart
// mounts. Import this module through next/dynamic, never statically.
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { baseAxis, CHART_COLORS, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark } from "@/components/charts/marks";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface AdkarFunnelRow {
  stage: string;
  count: number;
}

/** Initiatives per current stage, one theme colour per stage (never a stored hex). */
export function AdkarStageFunnelChart({ data }: { data: AdkarFunnelRow[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        accessibilityLayer={false}
        data={data}
        layout="vertical"
        margin={{ top: 10, right: 36, left: 10, bottom: 0 }}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" allowDecimals={false} />
        <YAxis {...baseAxis} type="category" dataKey="stage" width={104} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [String(v), "Initiatives"]}
        />
        <Bar {...chartMotion} {...barMark} dataKey="count">
          {data.map((d, idx) => (
            <Cell key={d.stage} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
          ))}
          <BarValues lying />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
