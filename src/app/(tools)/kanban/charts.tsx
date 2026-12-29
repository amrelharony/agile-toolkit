"use client";

// Recharts lives here so the Kanban page loads it only when the throughput
// chart mounts. Import this module through next/dynamic.
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";
import type { ControlLimits } from "@/lib/analytics/control-chart";
import { soFarLabel } from "./flow-view";
import { ruledRows } from "@/components/charts/ruled-grid";
import { dotMark } from "@/components/charts/marks";
import { asDrawn, baseAxis, valueAxis } from "@/components/charts/chart-theme";

interface WeeklyThroughputChartProps {
  /** The complete weeks, drawn as the line. */
  data: Array<{ label: string; value: number }>;
  /**
   * This week so far, a hollow dot off the line after the complete weeks:
   * a week still under way isn't drawn as a drop.
   */
  soFar?: { label: string; value: number } | null;
  /** XmR limits, drawn on the control-chart view only. */
  limits?: ControlLimits | null;
  /** CUSUM change points, drawn on the control-chart view only. */
  annotations?: CausalAnnotationData[];
}

export function WeeklyThroughputChart({
  data,
  soFar = null,
  limits = null,
  annotations = [],
}: WeeklyThroughputChartProps) {
  const rows: Array<{ label: string; value?: number; soFar?: number }> = soFar
    ? [...data, { label: soFarLabel(soFar.label), soFar: soFar.value }]
    : data;
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure hides the plot from assistive tech behind its summary
          and table, so the SVG mustn't be a tab stop. */}
      <LineChart
        data={rows}
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="label" />
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip
          contentStyle={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            fontSize: 12,
          }}
          labelStyle={{ color: "var(--sub)" }}
          itemSorter={asDrawn}
        />
        {limits && (
          <>
            <ReferenceLine
              y={limits.centerLine}
              stroke="var(--sub)"
              strokeDasharray="2 4"
              label={{
                value: `X̄ ${limits.centerLine.toFixed(1)}`,
                fill: "var(--sub)",
                fontSize: 12,
                position: "right",
              }}
            />
            <ReferenceLine
              y={limits.ucl}
              stroke="var(--danger)"
              strokeDasharray="4 2"
              label={{
                value: `UCL ${limits.ucl.toFixed(1)}`,
                fill: "var(--danger)",
                fontSize: 12,
                position: "right",
              }}
            />
            <ReferenceLine
              y={limits.lcl}
              stroke="var(--danger)"
              strokeDasharray="4 2"
              label={{
                value: `LCL ${limits.lcl.toFixed(1)}`,
                fill: "var(--danger)",
                fontSize: 12,
                position: "right",
              }}
            />
          </>
        )}
        {annotations.map((a, i) => (
          <CausalLine key={i} annotation={a} />
        ))}
        <Line
          type="monotone"
          dataKey="value"
          stroke="var(--accent)"
          strokeWidth={2}
          dot={dotMark("var(--accent)")}
          activeDot={{ r: 5 }}
          name="Finished"
          isAnimationActive={false}
        />
        {soFar && (
          <Line
            type="monotone"
            dataKey="soFar"
            stroke="var(--accent)"
            dot={{ r: 3, fill: "var(--card)", stroke: "var(--accent)", strokeWidth: 2 }}
            activeDot={{ r: 5 }}
            name="So far"
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}
