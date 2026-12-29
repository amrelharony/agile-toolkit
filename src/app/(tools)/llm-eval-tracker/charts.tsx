"use client";

// Recharts lives here so the LLM Eval Tracker page loads it only when the
// score chart mounts. Import this module through next/dynamic.
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  CHART_COLORS,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

const COLORS = CHART_COLORS;

interface ScoreOverTimeChartProps {
  data: Record<string, string | number>[];
  series: { key: string; label: string }[];
}

export function ScoreOverTimeChart({ data, series }: ScoreOverTimeChartProps) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 32, left: 0, bottom: 0 }}>
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="date" />
        <YAxis {...valueAxis} domain={[0, 1]} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        {/* One line for each dataset: long names wrapped here left the plot no height. */}
        <Legend
          wrapperStyle={chartTheme.legendStyle}
          formatter={(name) => (
            <span
              dir="auto"
              title={String(name)}
              className="inline-block max-w-56 truncate align-bottom"
            >
              {name}
            </span>
          )}
          itemSorter={null}
        />
        <ReferenceLine
          y={0.8}
          stroke={chartTheme.colors.green}
          strokeDasharray="4 4"
          label={{ value: "0.8", position: "right", fill: chartTheme.axisColor, fontSize: 12 }}
        />
        {series.map((d, i) => (
          <Line
            {...chartMotion}
            key={d.key}
            dataKey={d.key}
            name={d.label}
            stroke={COLORS[i % COLORS.length]}
            legendType="plainline"
            strokeWidth={2}
            dot={dotMark(COLORS[i % COLORS.length])}
            // R10: do NOT connectNulls. Most rows for a series
            // have `undefined` (only a single eval per date).
            // Bridging across undefined draws a smooth line
            // over weeks of no measurement, falsely implying
            // continuous data.
            connectNulls={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
