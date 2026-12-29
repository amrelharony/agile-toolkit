"use client";

// Recharts lives here so the Hypothesis Tracker page loads it only when the
// survival chart mounts. Import this module through next/dynamic.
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
import { ruledRows } from "@/components/charts/ruled-grid";

export interface SurvivalPoint {
  t: number;
  survival: number;
}

export function SurvivalCurveChart({ data }: { data: SurvivalPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 8, right: 16, left: 0, bottom: 16 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="t"
          // To scale: as categories, 2 to 3 days took the same width as 5 to 30.
          type="number"
          domain={[0, (last: number) => Math.max(1, last)]}
          allowDecimals={false}
          label={{
            value: "days",
            fill: chartTheme.axisColor,
            fontSize: 12,
            position: "insideBottom",
            offset: -10,
          }}
        />
        <YAxis {...valueAxis} domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${(Number(v) * 100).toFixed(1)}%`, "still open"]}
          labelFormatter={(v) => `${v}d`}
        />
        <Line
          type="stepAfter"
          dataKey="survival"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
