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
import { chartTheme, nameTooltipStyle, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface ClusterBar {
  /** The cluster's name, in full: the axis cuts it to fit, the tooltip shows it whole. */
  name: string;
  value: number;
  /** One of the vital few. */
  vital: boolean;
}

const { colors } = chartTheme;

/** The vital few are solid; the rest are pale, in an outline that still shows on the page. */
const VITAL = { fill: colors.amber };
const REST = { fill: colors.cyan, fillOpacity: 0.35, stroke: colors.cyan, strokeWidth: 1.5 };

/**
 * The clusters as bars, most first: the measure (blocked days or
 * impediments raised) per cluster, the vital few in the strong colour and
 * the rest muted. The figure around it says the same in words and a table.
 */
export function BlockersParetoChart({ data, unit }: { data: ClusterBar[]; unit: string }) {
  const chartMotion = useChartMotion();
  const height = Math.max(160, data.length * 34 + 40);
  const nameAxis = useNameAxis(data.map((d) => d.name));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart
        layout="vertical"
        data={data}
        // 8 on the left is what the axis keeps free between a name and its line.
        margin={{ top: 4, right: 40, left: 8, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" allowDecimals={false} />
        <YAxis dataKey="name" {...nameAxis} />
        <Tooltip contentStyle={nameTooltipStyle} formatter={(v) => [`${v} ${unit}`, ""]} />
        <Bar {...chartMotion} {...barMark} dataKey="value" name={unit}>
          {data.map((d) => (
            <Cell key={d.name} {...(d.vital ? VITAL : REST)} />
          ))}
          <BarValues lying />
        </Bar>
      </ComposedChart>
    </ResponsiveContainer>
  );
}
