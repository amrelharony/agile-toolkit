"use client";

// Recharts lives here so the Impediments page loads it only when the
// blockers chart mounts. Import this module through next/dynamic.
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { useMediaQuery } from "@/hooks/use-media-query";
import { axisName } from "@/lib/charts/chart-text";

export interface ClusterBar {
  /** The cluster's name, in full: the axis cuts it to fit (the tooltip shows it whole). */
  name: string;
  value: number;
  /** One of the vital few. */
  vital: boolean;
}

const { colors } = chartTheme;

/** A tooltip no wider than a phone's chart, whatever the name in it. */
const WRAPPED = { maxWidth: 190, whiteSpace: "normal", overflowWrap: "anywhere" } as const;

/**
 * The clusters as bars, most first: the measure (blocked days or
 * impediments raised) per cluster, the vital few in the strong colour and
 * the rest muted. The figure around it says the same in words and a table.
 */
export function BlockersParetoChart({ data, unit }: { data: ClusterBar[]; unit: string }) {
  const chartMotion = useChartMotion();
  const height = Math.max(160, data.length * 34 + 40);
  // A wider axis, and more of each name, from sm.
  const nameWidth = useMediaQuery("(min-width: 640px)") ? 220 : 116;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart
        layout="vertical"
        data={data}
        // 8 on the left is what the axis keeps free between a name and its line.
        margin={{ top: 4, right: 12, left: 8, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" horizontal={false} />
        <XAxis
          type="number"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          allowDecimals={false}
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
        <Tooltip
          contentStyle={{ ...chartTheme.tooltipStyle, ...WRAPPED }}
          formatter={(v) => [`${v} ${unit}`, ""]}
        />
        <Bar {...chartMotion} dataKey="value" name={unit} radius={[0, 3, 3, 0]}>
          {data.map((d) => (
            <Cell
              key={d.name}
              fill={d.vital ? colors.amber : colors.cyan}
              fillOpacity={d.vital ? 1 : 0.5}
            />
          ))}
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );
}
