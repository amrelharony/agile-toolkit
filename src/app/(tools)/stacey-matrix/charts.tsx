"use client";

// Recharts lives here so the Stacey Matrix route loads it only when the
// chart mounts. stacey-matrix-client.tsx imports this via next/dynamic.
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface StaceyPoint {
  title: string;
  x: number;
  y: number;
  region?: string;
}

/** The dot's item and its values. Items plotted at one place share a dot: all of them are named. */
export function DotTooltip({
  active,
  payload,
  data,
}: {
  active?: boolean;
  payload?: Array<{ payload: StaceyPoint }>;
  data: StaceyPoint[];
}) {
  if (!active || !payload?.length) return null;
  const { x, y } = payload[0].payload;
  return (
    <div style={chartTheme.tooltipStyle} className="max-w-[240px] px-3 py-2">
      {data
        .filter((p) => p.x === x && p.y === y)
        .map((p, i) => (
          <p key={i} dir="auto" className="font-semibold text-text [overflow-wrap:anywhere]">
            {p.title}
          </p>
        ))}
      <p className="mt-1 text-xs text-sub">
        Agreement <span className="font-data text-text">{y}</span> · Certainty{" "}
        <span className="font-data text-text">{x}</span>
      </p>
    </div>
  );
}

export function StaceyScatterChart({ data }: { data: StaceyPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* Room under the axis: its label hangs below it and was cut in half. No tab
          stop without a name: the lists below give every item's place in text. */}
      <ScatterChart margin={{ top: 5, right: 5, bottom: 12, left: 5 }} accessibilityLayer={false}>
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          type="number"
          dataKey="x"
          name="Certainty"
          domain={[0, 1]}
          stroke={chartTheme.axisColor}
          fontSize={11}
          label={{
            value: "Certainty (how)",
            position: "insideBottom",
            offset: -5,
            fill: chartTheme.axisColor,
            fontSize: 11,
          }}
        />
        <YAxis
          type="number"
          dataKey="y"
          name="Agreement"
          domain={[0, 1]}
          stroke={chartTheme.axisColor}
          fontSize={11}
          label={{
            value: "Agreement (what)",
            angle: -90,
            position: "insideLeft",
            fill: chartTheme.axisColor,
            fontSize: 11,
          }}
        />
        <ReferenceLine x={0.33} stroke={chartTheme.gridColor} />
        <ReferenceLine x={0.66} stroke={chartTheme.gridColor} />
        <ReferenceLine y={0.33} stroke={chartTheme.gridColor} />
        <ReferenceLine y={0.66} stroke={chartTheme.gridColor} />
        <Tooltip cursor={{ strokeDasharray: "3 3" }} content={<DotTooltip data={data} />} />
        <Scatter {...chartMotion} data={data} fill={chartTheme.colors.cyan} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}
