"use client";

// Recharts lives here so the DevEx survey page loads it only when the chart
// mounts. Import this module through next/dynamic, never statically.
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { BarGroup, GROUP_GAP, columnMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface DevexDistributionRow {
  score: string;
  flow: number;
  feedback: number;
  cognitive: number;
}

export function DevexScoreDistributionChart({
  data,
  width,
  height,
}: {
  data: DevexDistributionRow[];
  /** Injected by ChartCard's ResponsiveContainer. */
  width?: number;
  height?: number;
}) {
  const chartMotion = useChartMotion();
  return (
    <BarChart
      width={width}
      height={height}
      data={data}
      margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
      barGap={GROUP_GAP}
    >
      <CartesianGrid {...ruledRows} />
      <XAxis {...baseAxis} dataKey="score" />
      <YAxis {...valueAxis} allowDecimals={false} />
      <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
      <Legend {...chartLegend} />
      <BarGroup places={data.length} bars={3}>
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="flow"
          name="Flow"
          fill={chartTheme.colors.cyan}
        />
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="feedback"
          name="Feedback"
          fill={chartTheme.colors.green}
        />
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="cognitive"
          name="Cog. load"
          fill={chartTheme.colors.amber}
        />
      </BarGroup>
    </BarChart>
  );
}
