"use client";

// Recharts lives here so the Post-mortem page loads it only when the
// time-to-publish chart mounts. Import this module through next/dynamic.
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

export interface PublishSurvivalPoint {
  t: number;
  survival: number;
}

export function TimeToPublishChart({ data }: { data: PublishSurvivalPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="t"
          // To scale: as categories, 2 to 3 days took the same width as 5 to 30.
          type="number"
          domain={[0, (last: number) => Math.max(1, last)]}
          allowDecimals={false}
          // Room under the numbers for the axis name, which was cut in half.
          height={42}
          label={{
            value: "days",
            fill: chartTheme.axisColor,
            fontSize: 12,
            position: "insideBottom",
            offset: 4,
          }}
        />
        <YAxis {...valueAxis} domain={[0, 1]} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${(Number(v) * 100).toFixed(1)}%`, "still unpublished"]}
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
