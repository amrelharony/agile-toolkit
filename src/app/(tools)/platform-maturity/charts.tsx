"use client";

// Recharts lives here so the Platform Maturity page loads it only when the
// radar mounts. Import this module through next/dynamic.
import { useState } from "react";
import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip } from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { wrapRadarLabel } from "@/components/charts/radar-figure";
import { ReportChartWidth } from "@/components/charts/report-chart-width";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** Below this plot width the dimension names wrap and the radar shrinks to leave them room. */
const NARROW_PLOT = 520;

/** What the page adds to the name of a dimension without a score. */
const NOT_ASSESSED = "(not assessed)";
const FONT = 10;
const LINE = 12;

/**
 * A dimension name at the radar's edge, growing away from it. "(not assessed)"
 * goes on a line of its own, and on a narrow plot the name wraps too: whole,
 * they ran past the sides of the chart.
 */
function AngleTick({
  x = 0,
  y = 0,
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
  const subject = String(payload?.value ?? "");
  const unscored = subject.endsWith(NOT_ASSESSED);
  const name = unscored ? subject.slice(0, -NOT_ASSESSED.length).trim() : subject;
  const lines = [...(narrow ? wrapRadarLabel(name) : [name]), ...(unscored ? [NOT_ASSESSED] : [])];
  const height = (lines.length - 1) * LINE;
  // The first line's baseline: over the top of the radar the last line ends
  // clear of the scale's "5", under it the first one starts at the edge.
  const first =
    verticalAnchor === "end"
      ? y - height - 5
      : verticalAnchor === "start"
        ? y + FONT * 0.8
        : y - height / 2 + FONT * 0.35;
  return (
    <text x={x} y={first} textAnchor={textAnchor} fill={chartTheme.axisColor} fontSize={FONT}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 0 : LINE}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

interface PlatformMaturityRadarProps {
  /** value is null for a dimension not assessed yet (drawn at the centre). */
  data: { subject: string; value: number | null; fullMark: number }[];
  /** A fixed size; in ChartCard the chart takes the size of its box. */
  width?: number;
  height?: number;
}

export function PlatformMaturityRadar({ data, width, height }: PlatformMaturityRadarProps) {
  const chartMotion = useChartMotion();
  const [plotWidth, setPlotWidth] = useState(width);
  const narrow = plotWidth !== undefined && plotWidth < NARROW_PLOT;
  return (
    <RadarChart
      width={width}
      height={height}
      data={data}
      outerRadius={narrow ? "46%" : "80%"}
      margin={
        narrow
          ? { top: 16, right: 8, bottom: 16, left: 8 }
          : { top: 16, right: 24, bottom: 16, left: 24 }
      }
    >
      <ReportChartWidth onWidth={setPlotWidth} />
      <PolarGrid stroke={chartTheme.gridColor} />
      <PolarAngleAxis dataKey="subject" tick={<AngleTick narrow={narrow} />} />
      <PolarRadiusAxis
        angle={90}
        domain={[0, 5]}
        // Keeps the 0-5 scale, and so the web, while nothing is scored yet.
        allowDataOverflow
        tick={{ fill: chartTheme.axisColor, fontSize: 10 }}
      />
      <Radar
        {...chartMotion}
        name="Maturity"
        dataKey="value"
        stroke={chartTheme.colors.cyan}
        fill={chartTheme.colors.cyan}
        fillOpacity={0.2}
        strokeWidth={2}
      />
      <Tooltip contentStyle={chartTheme.tooltipStyle} />
    </RadarChart>
  );
}
