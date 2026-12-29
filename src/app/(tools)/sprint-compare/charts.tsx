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
  Tooltip,
  useChartWidth,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import { asDrawn, chartTheme, radarScale } from "@/components/charts/chart-theme";
import { legendWithPale } from "@/components/charts/marks";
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
  verticalAnchor,
  payload,
}: {
  x?: number;
  y?: number;
  textAnchor?: "start" | "middle" | "end" | "inherit";
  verticalAnchor?: "start" | "middle" | "end";
  payload?: { value?: unknown };
}) {
  const narrow = (useChartWidth() ?? NARROW_CHART) < NARROW_CHART;
  const name = String(payload?.value ?? "");
  const lines = narrow && textAnchor !== "middle" ? name.split(" ") : [name];
  // Over the top of the radar the name stands clear of the scale's "10".
  const alone = verticalAnchor === "end" ? -5 : verticalAnchor === "start" ? "0.8em" : "0.35em";
  return (
    <text x={x} y={y} textAnchor={textAnchor} fill={chartTheme.axisColor} fontSize={12}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? (lines.length > 1 ? "-0.2em" : alone) : "1.1em"}>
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

/** The shapes lie on each other: pale, each in its own line, with keys to match. */
const SHAPE_OPACITY = 0.15;
const shapeLegend = legendWithPale(SHAPE_OPACITY);

export function SprintRadarChart({ data, series, width, height }: SprintRadarChartProps) {
  const chartMotion = useChartMotion();
  return (
    <RadarChart
      width={width}
      height={height}
      data={data}
      // The sides leave a phone room for the names; a wider chart's height sets its size.
      outerRadius="88%"
      margin={{ top: 20, right: 56, left: 56, bottom: 14 }}
      // ChartCard hides the plot from assistive tech behind its summary and
      // table, so the SVG mustn't be a tab stop.
      accessibilityLayer={false}
    >
      <PolarGrid stroke={chartTheme.gridColor} />
      <PolarAngleAxis dataKey="dimension" tick={<DimensionTick />} />
      <PolarRadiusAxis
        {...radarScale}
        angle={72}
        domain={[0, 10]}
        tickCount={3}
        tick={{ ...radarScale.tick, stroke: "var(--card)", strokeWidth: 3, paintOrder: "stroke" }}
      />
      <Tooltip
        contentStyle={chartTheme.tooltipStyle}
        formatter={(value) => (value == null ? "Not scored" : value)}
        itemSorter={asDrawn}
      />
      {series.map((sp) => (
        <Radar
          {...chartMotion}
          key={sp.id}
          name={sp.name}
          dataKey={sp.id}
          stroke={sp.color}
          fill={sp.color}
          fillOpacity={SHAPE_OPACITY}
          strokeWidth={2}
          shape={ScoredRadarShape}
        />
      ))}
      <Legend
        content={shapeLegend}
        wrapperStyle={{ paddingTop: "12px", ...chartTheme.legendStyle }}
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
        itemSorter={null}
      />
    </RadarChart>
  );
}
