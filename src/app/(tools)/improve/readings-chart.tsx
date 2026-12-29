"use client";

// Recharts lives here so the page loads it only when the run chart mounts.
// Import this module through next/dynamic.
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { baseAxis, chartTheme, onPlot, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";

export interface ReadingPoint {
  /** The day, YYYY-MM-DD. */
  date: string;
  value: number;
}

/**
 * The readings over time as a run chart, with the target as a dashed line
 * (and where things stood when it started as a dotted one). The summary and
 * the table beside it say the same in words.
 */
export function ReadingsChart({
  data,
  target,
  start,
  unit,
}: {
  data: ReadingPoint[];
  target?: number;
  start?: number;
  unit?: string;
}) {
  // A target at the bottom (the usual aim when less is better) sat on the
  // axis, its label over the last date: leave a band of room under the
  // lowest of the readings, the target and the start.
  const values = [
    ...data.map((d) => d.value),
    ...(target !== undefined ? [target] : []),
    ...(start !== undefined ? [start] : []),
  ].filter((v) => Number.isFinite(v));
  const low = values.length > 0 ? Math.min(...values) : 0;
  const high = values.length > 0 ? Math.max(...values) : 0;
  const pad = Math.max((high - low) * 0.15, Math.abs(low) * 0.05, 1);
  // Never below zero for readings that can't go there.
  const floor = low >= 0 ? Math.max(0, Math.floor(low - pad)) : Math.floor(low - pad);
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart
        data={data}
        // Room for the first date, which stands half outside the plot: it was left out.
        margin={{ top: 12, right: 12, left: 12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="date"
          tickFormatter={(d: string) => d.slice(5)}
          minTickGap={16}
        />
        <YAxis
          {...valueAxis}
          // As wide as its longest number: "12500" or "0.004" as well as "8".
          width="auto"
          domain={[floor, "auto"]}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(value) => [unit ? `${value} ${unit}` : String(value), "Reading"]}
        />
        {target !== undefined && (
          <ReferenceLine
            y={target}
            stroke={chartTheme.colors.green}
            strokeDasharray="6 4"
            strokeWidth={2}
            ifOverflow="extendDomain"
            label={{
              value: "Target",
              fill: chartTheme.colors.green,
              ...onPlot,
              position: "insideTopRight",
            }}
          />
        )}
        {start !== undefined && start !== target && (
          <ReferenceLine
            y={start}
            stroke={chartTheme.axisColor}
            strokeDasharray="2 4"
            ifOverflow="extendDomain"
          />
        )}
        <Line
          type="linear"
          dataKey="value"
          name="Reading"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
