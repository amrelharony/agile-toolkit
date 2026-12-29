"use client";

// Recharts lives here so the Prioritizer loads it only when the Value vs.
// Effort scatter mounts. Import this module through next/dynamic.
import {
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type LabelProps,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import { baseAxis, chartLegend, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { PointMark } from "@/components/charts/marks";
import { ruledNet } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { BucketTone } from "@/lib/prioritization/methods";
import { FIBONACCI_VALUES } from "@/lib/prioritization/methods/fibonacci";
import {
  VE_LABEL,
  VE_QUADRANTS,
  type ValueEffortQuadrant,
} from "@/lib/prioritization/methods/value-effort";
import { quadrantTone } from "../constants";
import { EFFORT_SPLIT_AT, VALUE_SPLIT_AT, type MatrixPoint } from "../matrix";

const { colors } = chartTheme;

/*
 * Each quadrant wears its tone from the method registry, as theme
 * variables: Quick Wins green, Big Bets the accent, Fill-Ins muted, Time
 * Wasters red. The legend and the table name them too, so colour is never
 * the only cue.
 */
const TONE_FILL: Record<BucketTone, string> = {
  success: colors.green,
  accent: colors.cyan,
  warning: colors.amber,
  danger: colors.red,
  muted: chartTheme.axisColor,
};

function MatrixTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: MatrixPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div style={chartTheme.tooltipStyle} className="min-w-[140px] px-3 py-2">
      <p className="mb-1 font-semibold text-text">{d.name}</p>
      <p className="text-xs text-sub">
        Value <span className="font-data text-text">{d.value}</span> · Effort{" "}
        <span className="font-data text-text">{d.effort}</span>
      </p>
      <p className="text-xs text-sub">{VE_LABEL[d.quadrant]}</p>
    </div>
  );
}

const EFFORT_ENDS = [0.5, 10.5] as const;
const VALUE_ENDS = [-0.5, FIBONACCI_VALUES.length - 0.5] as const;

/** Where each quadrant lies, and the outer corner its name stands in. */
const PANES: Record<
  ValueEffortQuadrant,
  { x: readonly [number, number]; y: readonly [number, number]; corner: LabelProps["position"] }
> = {
  quick_wins: {
    x: [EFFORT_ENDS[0], EFFORT_SPLIT_AT],
    y: [VALUE_SPLIT_AT, VALUE_ENDS[1]],
    corner: "insideTopLeft",
  },
  big_bets: {
    x: [EFFORT_SPLIT_AT, EFFORT_ENDS[1]],
    y: [VALUE_SPLIT_AT, VALUE_ENDS[1]],
    corner: "insideTopRight",
  },
  fill_ins: {
    x: [EFFORT_ENDS[0], EFFORT_SPLIT_AT],
    y: [VALUE_ENDS[0], VALUE_SPLIT_AT],
    corner: "insideBottomLeft",
  },
  time_wasters: {
    x: [EFFORT_SPLIT_AT, EFFORT_ENDS[1]],
    y: [VALUE_ENDS[0], VALUE_SPLIT_AT],
    corner: "insideBottomRight",
  },
};

/** The borders of the four quadrants: a line of their own, stronger than the grid in every theme. */
const splitLine = { stroke: "var(--border, #657976)", strokeWidth: 1.5 } as const;

export function ValueEffortScatter({ points }: { points: MatrixPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure gives the summary and table, so the SVG isn't a tab stop. */}
      <ScatterChart margin={{ top: 16, right: 16, bottom: 0, left: 0 }} accessibilityLayer={false}>
        {/* Each quadrant in a pale coat of its own tone, with its name in the outer corner. */}
        {VE_QUADRANTS.map((q) => (
          <ReferenceArea
            key={`pane-${q}`}
            x1={PANES[q].x[0]}
            x2={PANES[q].x[1]}
            y1={PANES[q].y[0]}
            y2={PANES[q].y[1]}
            fill={TONE_FILL[quadrantTone(q)]}
            fillOpacity={0.07}
            stroke="none"
            label={{
              value: VE_LABEL[q],
              position: PANES[q].corner,
              offset: 8,
              fill: TONE_FILL[quadrantTone(q)],
              fontSize: 12,
              fontWeight: 600,
              // The net stops short of the name instead of running through it.
              stroke: "var(--card)",
              strokeWidth: 4,
              paintOrder: "stroke",
            }}
          />
        ))}
        <CartesianGrid {...ruledNet} />
        <XAxis
          {...baseAxis}
          type="number"
          dataKey="effort"
          name="Effort"
          domain={[...EFFORT_ENDS]}
          ticks={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
          // Room under the numbers for the axis' name: it stood among the legend's.
          height={44}
          label={{
            value: "Effort →",
            position: "insideBottom",
            offset: 4,
            fill: chartTheme.axisColor,
            fontSize: 12,
          }}
        />
        <YAxis
          {...valueAxis}
          type="number"
          dataKey="valueAt"
          name="Value"
          domain={[...VALUE_ENDS]}
          ticks={FIBONACCI_VALUES.map((_, i) => i)}
          tickFormatter={(i: number) => String(FIBONACCI_VALUES[i] ?? "")}
          width={52}
          label={{
            value: "Value →",
            angle: -90,
            position: "insideLeft",
            offset: 12,
            fill: chartTheme.axisColor,
            fontSize: 12,
          }}
        />
        <Tooltip content={<MatrixTooltip />} cursor={{ strokeDasharray: "3 3" }} />
        <Legend {...chartLegend} />
        {/* Quadrant lines: where high value (8) and high effort (6) begin. */}
        <ReferenceLine x={EFFORT_SPLIT_AT} {...splitLine} />
        <ReferenceLine y={VALUE_SPLIT_AT} {...splitLine} />
        {VE_QUADRANTS.map((q) => (
          <Scatter
            {...chartMotion}
            key={q}
            name={VE_LABEL[q]}
            data={points.filter((p) => p.quadrant === q)}
            fill={TONE_FILL[quadrantTone(q)]}
            shape={PointMark}
          />
        ))}
      </ScatterChart>
    </ResponsiveContainer>
  );
}
