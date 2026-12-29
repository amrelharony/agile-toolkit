"use client";

// Recharts lives here so the Incident Commander page loads it only when the
// recovery chart mounts. Import this module through next/dynamic.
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

export interface RecoveryPoint {
  t: number;
  survival: number;
}

export function RecoveryChart({ data }: { data: RecoveryPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={data}
        accessibilityLayer={false}
        margin={{ top: 8, right: 16, left: 0, bottom: 14 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="t"
          // To scale: as categories, 5 and 500 minutes took the same width.
          type="number"
          domain={[0, "dataMax"]}
          label={{
            value: "minutes",
            fill: chartTheme.axisColor,
            fontSize: 12,
            position: "insideBottom",
            offset: -10,
          }}
        />
        <YAxis {...valueAxis} domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${(Number(v) * 100).toFixed(1)}%`, "not recovered yet"]}
          labelFormatter={(v) => `${v}m`}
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
