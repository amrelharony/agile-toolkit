"use client";

// Recharts lives here so the page loads it only when the adherence chart
// mounts. Import this module through next/dynamic.
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { adherenceCount } from "@/lib/working-agreement/model";
import type { AdherencePoint } from "./trend";

/** Each saved check-in's adherence, oldest first. */
export function AdherenceChart({ data }: { data: AdherencePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <LineChart
        data={data}
        margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="label" interval="preserveStartEnd" />
        <YAxis {...valueAxis} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v, _name, item) => {
            const p = (item as { payload?: AdherencePoint } | undefined)?.payload;
            return [p ? `${v}% (${adherenceCount(p)})` : `${v}%`, "Working"];
          }}
        />
        <Line
          type="monotone"
          dataKey="pct"
          name="Working"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          activeDot={{ r: 5 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
