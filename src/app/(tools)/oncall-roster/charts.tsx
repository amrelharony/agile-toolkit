"use client";

// Recharts lives here so the On-call Roster page loads it only when the
// paging chart mounts. Import this module through next/dynamic.
import { ResponsiveContainer, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { columnMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";

interface PagingFrequencyChartProps {
  data: { week: string; pages: number }[];
  changepoints: CausalAnnotationData[];
}

/** Pages in each week, as columns, with a line where the level changed for good. */
export function PagingFrequencyChart({ data, changepoints }: PagingFrequencyChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="week" />
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} formatter={(v) => [String(v), "pages"]} />
        <Bar
          {...columnMark}
          dataKey="pages"
          fill={chartTheme.colors.cyan}
          isAnimationActive={false}
        />
        {changepoints.map((a, i) => (
          <CausalLine key={`cp-${i}`} annotation={a} overBars />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
