"use client";

// Recharts lives here so the Sprint Compare route loads it only when the
// chart mounts. sprint-compare-client.tsx imports this via next/dynamic.
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Polygon,
  Legend,
  Tooltip,
  useChartWidth,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";

/** A point of a sprint's shape as Recharts hands it over: where, and the score (null = not scored). */
interface RadarVertex {
  x: number;
  y: number;
  value?: unknown;
}

/** The vertices of the dimensions the sprint has a score for. */
export function scoredVertices<T extends RadarVertex>(points: readonly T[] | undefined): T[] {
  return (points ?? []).filter((p) => typeof p.value === "number" && Number.isFinite(p.value));
}

/**
 * A sprint's shape through its scored dimensions only. Recharts puts a
 * missing value at the centre, which would draw "not scored" as the worst
 * score; this skips it, so the outline joins the scores either side.
 */
export function ScoredRadarShape({
  points,
  stroke,
  fill,
  fillOpacity,
  strokeWidth,
}: {
  points?: RadarVertex[];
  stroke?: string;
  fill?: string;
  fillOpacity?: number;
  strokeWidth?: number;
}) {
  return (
    <Polygon
      className="recharts-radar-polygon"
      points={scoredVertices(points)}
      stroke={stroke}
      fill={fill}
      fillOpacity={fillOpacity}
      strokeWidth={strokeWidth}
    />
  );
}

/** Below this chart width the names beside the radar go on two lines. */
const NARROW_CHART = 480;

/**
 * A dimension's name at its spoke. On a phone a name beside the radar splits
 * over two lines ("Goal" / "Achievement"), so with the chart's side margins it
 * stays inside: on one line its start or end was cut off.
 */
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
  const narrow = (useChartWidth() ?? NARROW_CHART) < NARROW_CHART;
  const name = String(payload?.value ?? "");
  const lines = narrow && textAnchor !== "middle" ? name.split(" ") : [name];
  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      fill={chartTheme.axisColor}
      fontSize={narrow ? 11 : 12}
    >
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? (lines.length > 1 ? "-0.2em" : "0.35em") : "1.1em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

interface SprintRadarChartProps {
  /** One row per dimension; each sprint's score keyed by its id (null = not scored). */
  data: Record<string, string | number | null>[];
  /** Sprints to overlay, in order, each with its theme colour. */
  series: { id: string; name: string; color: string }[];
  width?: number;
  height?: number;
}

export function SprintRadarChart({ data, series, width, height }: SprintRadarChartProps) {
  const chartMotion = useChartMotion();
  return (
    <RadarChart
      width={width}
      height={height}
      data={data}
      // The sides leave a phone room for the names; a wider chart's height sets its size.
      margin={{ top: 10, right: 60, left: 60, bottom: 10 }}
      // ChartCard hides the plot from assistive tech behind its summary and
      // table, so the SVG mustn't be a tab stop.
      accessibilityLayer={false}
    >
      <PolarGrid stroke={chartTheme.gridColor} />
      <PolarAngleAxis dataKey="dimension" tick={<DimensionTick />} />
      <PolarRadiusAxis
        domain={[0, 10]}
        tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
        tickCount={6}
        stroke={chartTheme.gridColor}
      />
      <Tooltip
        contentStyle={chartTheme.tooltipStyle}
        formatter={(value) => (value == null ? "Not scored" : value)}
      />
      {series.map((sp) => (
        <Radar
          {...chartMotion}
          key={sp.id}
          name={sp.name}
          dataKey={sp.id}
          stroke={sp.color}
          fill={sp.color}
          fillOpacity={0.15}
          strokeWidth={2}
          shape={ScoredRadarShape}
        />
      ))}
      <Legend
        // As wide as the chart, not the room between its side margins.
        wrapperStyle={{ paddingTop: "12px", left: 0, width: "100%", ...chartTheme.legendStyle }}
        // One line a sprint: wrapped, long names took the chart's height. The
        // table and the scores below show each name in full.
        formatter={(name: string) => (
          <span
            dir="auto"
            title={name}
            className="inline-block max-w-[12rem] truncate align-bottom"
          >
            {name}
          </span>
        )}
      />
    </RadarChart>
  );
}
