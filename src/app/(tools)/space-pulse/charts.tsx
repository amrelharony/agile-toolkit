"use client";

// Recharts lives here so the SPACE Pulse route loads it only when the chart
// mounts. space-pulse-client.tsx imports this via next/dynamic.
import { RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar, Tooltip } from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** A dimension's name; the one over the top of the web stands clear of the scale's "5" there. */
function DimensionTick({
  x,
  y,
  textAnchor,
  payload,
}: {
  x?: number;
  y?: number;
  textAnchor?: "start" | "middle" | "end" | "inherit";
  payload?: { value?: unknown };
}) {
  return (
    <text
      x={x}
      y={y}
      dy={textAnchor === "middle" ? -5 : "0.35em"}
      textAnchor={textAnchor}
      fill={chartTheme.axisColor}
      fontSize={11}
    >
      {String(payload?.value ?? "")}
    </text>
  );
}

interface SpaceRadarChartProps {
  data: { subject: string; value: number; fullMark: number }[];
  width?: number;
  height?: number;
}

export function SpaceRadarChart({ data, width, height }: SpaceRadarChartProps) {
  const chartMotion = useChartMotion();
  return (
    <RadarChart
      width={width}
      height={height}
      data={data}
      // The sides leave a phone room for the names; a wider chart's height sets its size.
      margin={{ top: 16, right: 60, bottom: 16, left: 60 }}
    >
      <PolarGrid stroke={chartTheme.gridColor} />
      <PolarAngleAxis dataKey="subject" tick={<DimensionTick />} />
      <PolarRadiusAxis
        angle={90}
        domain={[0, 5]}
        tick={{ fill: chartTheme.axisColor, fontSize: 10 }}
      />
      <Radar
        {...chartMotion}
        name="SPACE"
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
