"use client";

// Recharts lives here so the Weighted Decision route loads it only when the
// chart mounts. weighted-decision-client.tsx imports this via next/dynamic.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme, nameTooltipStyle, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface TotalBar {
  /** "1. LaunchDarkly": the rank keeps two similar names apart on the axis. */
  name: string;
  total: number;
  leader: boolean;
}

/**
 * The complete options' weighted totals, best first. The leader's bar (each
 * tied one, in a tie) is green and the rest share the accent; ChartFigure's
 * summary and table say the same in words.
 */
export function WeightedScoreChart({ data }: { data: TotalBar[] }) {
  const chartMotion = useChartMotion();
  const nameAxis = useNameAxis(data.map((d) => d.name));
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <BarChart
        data={data}
        layout="vertical"
        margin={{ left: 8, right: 48 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" />
        <YAxis dataKey="name" {...nameAxis} />
        <Tooltip contentStyle={nameTooltipStyle} />
        <Bar {...chartMotion} {...barMark} dataKey="total" name="Total">
          {data.map((d) => (
            <Cell key={d.name} fill={d.leader ? chartTheme.colors.green : chartTheme.colors.cyan} />
          ))}
          <BarValues lying />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
