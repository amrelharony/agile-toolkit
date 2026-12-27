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
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { useMediaQuery } from "@/hooks/use-media-query";
import { axisName } from "@/lib/charts/chart-text";

/** A tooltip no wider than a phone's chart, whatever the name in it. */
const WRAPPED = { maxWidth: 190, whiteSpace: "normal", overflowWrap: "anywhere" } as const;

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
  // The tooltip starts where the names end: with them at 140 it ran off a phone's screen.
  const nameWidth = useMediaQuery("(min-width: 640px)") ? 140 : 112;
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <BarChart
        data={data}
        layout="vertical"
        margin={{ left: 8, right: 16 }}
        accessibilityLayer={false}
      >
        <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          width={nameWidth}
          tickFormatter={(name: string) => axisName(name, nameWidth)}
          // As a style: the axis measures its lines by that alone, else as if at 16 px.
          tick={{ fill: chartTheme.axisColor, style: { fontSize: "12px" } }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip contentStyle={{ ...chartTheme.tooltipStyle, ...WRAPPED }} />
        <Bar {...chartMotion} dataKey="total" name="Total" maxBarSize={28}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.leader ? chartTheme.colors.green : chartTheme.colors.cyan} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
