"use client";

// Recharts lives here so the Maturity page loads it only when a chart
// mounts. Import this module through next/dynamic.
import { useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { ReportChartWidth } from "@/components/charts/report-chart-width";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { MATURITY_LEVEL_LABELS } from "@/lib/constants/maturity-model";
import type { RadarPoint, TrendPoint } from "./chart-text";

/* -------------------------------------------------------------------------- */
/*  Radar tooltip                                                              */
/* -------------------------------------------------------------------------- */

function RadarTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ name: string; value: number; payload: RadarPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const { subject } = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="font-medium text-text">{subject}</p>
      {payload.map((p) => {
        // Stored levels can drift outside 1-5; clamp at the lookup.
        const clamped = Math.min(5, Math.max(1, Math.round(p.value)));
        return (
          <p key={p.name} className="text-sub">
            {p.name}: level {p.value} — {MATURITY_LEVEL_LABELS[clamped] ?? "Unknown"}
          </p>
        );
      })}
    </div>
  );
}

/** Below this plot width the dimension names wrap and the radar shrinks to leave them room. */
const NARROW_PLOT = 480;

/**
 * A dimension name at the radar's edge. On a narrow plot it splits over two
 * lines ("Stakeholder" / "Engagement"), so the names at the left and right
 * stay inside the chart at 375 px; the table under the chart has them whole.
 */
function AngleTick({
  x,
  y,
  textAnchor,
  verticalAnchor,
  payload,
  narrow,
}: {
  x?: number;
  y?: number;
  textAnchor?: "start" | "middle" | "end" | "inherit";
  verticalAnchor?: "start" | "middle" | "end";
  payload?: { value: string };
  narrow: boolean;
}) {
  const name = String(payload?.value ?? "");
  const words = name.split(" ");
  const half = Math.ceil(words.length / 2);
  const lines =
    narrow && words.length > 1
      ? [words.slice(0, half).join(" "), words.slice(half).join(" ")]
      : [name];
  // Two lines grow away from the radar: up over its top, down under its foot.
  const first =
    lines.length === 1
      ? "0.35em"
      : verticalAnchor === "end"
        ? "-1.1em"
        : verticalAnchor === "start"
          ? "0.7em"
          : "-0.2em";
  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      fill={chartTheme.axisColor}
      fontSize={narrow ? 10 : 12}
      fontFamily="Inter, sans-serif"
    >
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? first : "1.1em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

interface MaturityRadarChartProps {
  data: RadarPoint[];
  /** A fixed size; in ChartCard the chart takes the size of its box. */
  width?: number;
  height?: number;
}

/** The latest assessment, with the one before it dashed when there is one. */
export function MaturityRadarChart({ data, width, height }: MaturityRadarChartProps) {
  const chartMotion = useChartMotion();
  const withPrevious = data.some((d) => d.previous !== undefined);
  const [plotWidth, setPlotWidth] = useState(width);
  const narrow = plotWidth !== undefined && plotWidth < NARROW_PLOT;
  return (
    <RadarChart
      accessibilityLayer={false}
      width={width}
      height={height}
      data={data}
      outerRadius={narrow ? "50%" : "65%"}
      margin={
        narrow
          ? { top: 16, right: 8, bottom: 16, left: 8 }
          : { top: 10, right: 24, bottom: 10, left: 24 }
      }
    >
      <ReportChartWidth onWidth={setPlotWidth} />
      <PolarGrid gridType="polygon" stroke={chartTheme.gridColor} />
      <PolarAngleAxis dataKey="subject" tick={<AngleTick narrow={narrow} />} />
      <PolarRadiusAxis domain={[0, 5]} tickCount={6} tick={false} axisLine={false} />
      {withPrevious && (
        <Radar
          {...chartMotion}
          name="Previous"
          dataKey="previous"
          stroke={chartTheme.colors.purple}
          fill="none"
          strokeDasharray="4 3"
          strokeWidth={1.5}
        />
      )}
      <Radar
        {...chartMotion}
        name="Latest"
        dataKey="latest"
        stroke={chartTheme.colors.cyan}
        fill={chartTheme.colors.cyan}
        fillOpacity={0.15}
        strokeWidth={2}
        dot={{ r: 3, fill: chartTheme.colors.cyan, strokeWidth: 0 }}
      />
      <Tooltip content={<RadarTooltip />} />
      {withPrevious && <Legend wrapperStyle={chartTheme.legendStyle} />}
    </RadarChart>
  );
}

/** Overall maturity (0-100%) per saved assessment, oldest first. */
export function MaturityTrendChart({ data }: { data: TrendPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 10, right: 16, left: 0, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          dataKey="label"
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
        />
        <YAxis
          domain={[0, 100]}
          unit="%"
          width={44}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${String(v)}%`, "Overall"]}
        />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="percentage"
          name="Overall"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={{ r: 4, fill: chartTheme.colors.cyan, strokeWidth: 0 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
