"use client";

// Recharts lives here so the Velocity route loads it only when a chart
// mounts. velocity-client.tsx imports this via next/dynamic.
import { useMemo } from "react";
import {
  ComposedChart,
  Bar,
  Cell,
  DefaultLegendContent,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  usePlotArea,
  type DefaultLegendContentProps,
  type LegendPayload,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";
import { ColumnNames } from "@/components/charts/column-names";
import { asDrawn, baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import {
  BarGroup,
  BarValues,
  columnMark,
  dotMark,
  GROUP_GAP,
  legendWithPale,
  paleKey,
} from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { cutToWidth, textWidth } from "@/lib/charts/chart-text";
import type { SayDoGrade } from "@/lib/sprints/metrics";

const { colors } = chartTheme;

/** The forecast's 80% range is a pale band, and so is its key. */
const RANGE_OPACITY = 0.18;
const TREND_DASH = "4 4";
const rangeLegend = legendWithPale({ "80% range": RANGE_OPACITY });

/**
 * The committed bar's fill: a tint of --chart-1 that clears 3:1 against the
 * night card (0.3 was about 1.9:1), with a full-colour outline that clears it
 * on paper and high contrast too (test/tools/velocity-chart-legend.test.tsx).
 */
export const COMMITTED_OPACITY = 0.55;

/*
 * A finished sprint's completed bar wears its say/do grade: met is green,
 * close amber, missed red and over (the team said less than it could do)
 * blue, so "over" doesn't read as a success. The table and the tooltip
 * name the grade too, so colour is never the only cue.
 */
export const GRADE_FILL: Record<SayDoGrade, string> = {
  met: colors.green,
  close: colors.amber,
  missed: colors.red,
  over: colors.blue,
};

/** Up to this many sprints, the points done are written on their bars: more run into each other. */
const WRITTEN_BARS = 8;

export interface VelocityChartRow {
  name: string;
  committed: number;
  completed: number | null;
  /** The finished sprint's say/do grade and percentage. */
  grade?: SayDoGrade;
  sayDoPct?: number;
  rollingAvg?: number;
  trend?: number;
  forecast?: number;
  band80Lower?: number;
  band80Upper?: number;
  /** The synthetic "Next" row that carries only the forecast. */
  forecastOnly?: boolean;
}

interface VelocityChartProps {
  data: VelocityChartRow[];
  width?: number;
  height?: number;
}

const isNum = (v: number | null | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v);

/* -------------------------------------------------------------------------- */
/*  Legend                                                                     */
/* -------------------------------------------------------------------------- */

const GRADE_ORDER: readonly SayDoGrade[] = ["met", "close", "missed", "over"];
const GRADE_SHORT: Record<SayDoGrade, string> = {
  met: "met",
  close: "close",
  missed: "missed",
  over: "over",
};

/**
 * The legend entries for what the chart actually draws: Committed as its
 * tint, Completed in each say/do grade colour the bars wear (Recharts' own
 * legend showed two identical swatches that matched neither series), and
 * the rolling velocity and trend only when there is a line to name. Pure,
 * for tests.
 */
export function velocityLegendPayload(rows: readonly VelocityChartRow[]): LegendPayload[] {
  const entries: LegendPayload[] = [
    {
      value: "Committed",
      color: colors.cyan,
      legendIcon: paleKey(colors.cyan, COMMITTED_OPACITY),
    },
  ];
  const finished = rows.filter((r) => !r.forecastOnly && isNum(r.completed));
  for (const grade of GRADE_ORDER) {
    if (finished.some((r) => r.grade === grade)) {
      entries.push({
        value: `Completed (${GRADE_SHORT[grade]})`,
        type: "rect",
        color: GRADE_FILL[grade],
      });
    }
  }
  if (finished.some((r) => !r.grade)) {
    entries.push({ value: "Completed", type: "rect", color: colors.cyan });
  }
  if (rows.some((r) => isNum(r.rollingAvg))) {
    entries.push({ value: "Velocity (last 3)", type: "plainline", color: colors.magenta });
  }
  if (rows.some((r) => isNum(r.trend))) {
    entries.push({
      value: "Trend",
      type: "plainline",
      color: colors.amber,
      // The key draws the line's own dashes from here.
      payload: { strokeDasharray: TREND_DASH },
    });
  }
  return entries;
}

/* -------------------------------------------------------------------------- */
/*  Sprint axis                                                                */
/* -------------------------------------------------------------------------- */

/** "Sprint 12" and "Sprint 12: payments" → "S12"; any other name is left as it is. */
export function shortSprintName(name: string): string {
  const m = /^sprint\s+(\d+)(?:\s*[:(–—]|\s+-\s|$)/i.exec(name.trim());
  return m ? `S${m[1]}` : name;
}

const TICK_GAP = 8;
/** A name is never cut under this, about four letters. */
const SHORTEST = 34;
/**
 * Plots at least this wide (every desktop, a tablet, a landscape phone) keep
 * Recharts' own axis. The estimate above runs wider than Recharts' measured
 * labels, so on a wide plot it would shorten names Recharts fits (13 sprints
 * on a 1280 px desktop became "S1…S13").
 */
export const NARROW_PLOT_PX = 400;

/**
 * How the sprint axis labels its bars in a plot this wide. On a narrow plot
 * (a portrait phone), names that fit under their bars stay as they are
 * (Recharts' own spacing); where they don't, "Sprint N" shortens to "SN" and
 * every bar keeps its label: Recharts used to drop every other one ("Sprint 1,
 * Sprint 3, Sprint 5"). A wider plot is left to Recharts. Pure, for tests.
 */
export function sprintAxisTicks(
  names: readonly string[],
  plotWidth: number | undefined
): { format?: (name: string) => string; interval?: 0 } {
  if (!plotWidth || plotWidth >= NARROW_PLOT_PX || names.length === 0) return {};
  const room = plotWidth / names.length - TICK_GAP;
  const fits = (label: string) => textWidth(label) <= room;
  if (names.every(fits)) return {};
  // One long name is cut to its bar, so it doesn't cost the other bars theirs.
  const format = (name: string) => cutToWidth(shortSprintName(name), Math.max(SHORTEST, room));
  // Still too many to label every bar: shortened, and Recharts thins them.
  return names.every((name) => fits(format(name))) ? { format, interval: 0 } : { format };
}

/** The sprint axis, labelled for the plot's width (it reads the chart's layout). */
function SprintAxis({ names }: { names: readonly string[] }) {
  const plot = usePlotArea();
  const { format, interval } = sprintAxisTicks(names, plot?.width);
  if (!format) return <ColumnNames columns={names.length} />;
  return <XAxis {...baseAxis} dataKey="name" tickFormatter={format} interval={interval} />;
}

/* -------------------------------------------------------------------------- */
/*  The velocity chart                                                         */
/* -------------------------------------------------------------------------- */

/** Committed and completed by sprint, with the rolling velocity (and the trend once there's enough). */
export function VelocityChart({ data, width, height }: VelocityChartProps) {
  const chartMotion = useChartMotion();
  const legend = useMemo(() => velocityLegendPayload(data), [data]);
  // Stable between renders: Recharts renders `content` as a component.
  const legendContent = useMemo(
    () =>
      function VelocityLegend(props: DefaultLegendContentProps) {
        return <DefaultLegendContent {...props} payload={legend} />;
      },
    [legend]
  );
  const names = useMemo(() => data.map((r) => r.name), [data]);
  const hasRolling = data.some((r) => isNum(r.rollingAvg));
  const hasTrend = data.some((r) => isNum(r.trend));
  return (
    <ComposedChart
      width={width}
      height={height}
      data={data}
      margin={{ top: 20, right: 20, left: 0, bottom: 0 }}
      barGap={GROUP_GAP}
      // ChartCard hides the plot from assistive tech behind its summary and
      // table, so the SVG mustn't be a tab stop.
      accessibilityLayer={false}
    >
      <CartesianGrid {...ruledRows} />
      <SprintAxis names={names} />
      <YAxis {...valueAxis} />
      <Tooltip
        contentStyle={chartTheme.tooltipStyle}
        cursor={{ fill: chartTheme.gridColor }}
        itemSorter={asDrawn}
      />
      <Legend
        // Remounted when its entries change, so the chart re-measures its height.
        key={legend.map((e) => e.value).join("|")}
        wrapperStyle={{ paddingTop: "16px", ...chartTheme.legendStyle }}
        content={legendContent}
      />
      <BarGroup places={data.length} bars={2}>
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="committed"
          name="Committed"
          fill={colors.cyan}
          fillOpacity={COMMITTED_OPACITY}
          stroke={colors.cyan}
          strokeWidth={1.5}
        />
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="completed"
          name="Completed"
          fill={colors.cyan}
        >
          {data.map((row, i) => (
            <Cell key={i} fill={row.grade ? GRADE_FILL[row.grade] : colors.cyan} />
          ))}
          {data.length <= WRITTEN_BARS && <BarValues />}
        </Bar>
      </BarGroup>
      {hasRolling && (
        <Line
          {...chartMotion}
          dataKey="rollingAvg"
          name="Velocity (last 3)"
          stroke={colors.magenta}
          strokeWidth={2}
          dot={false}
          connectNulls
        />
      )}
      {/* Drawn only once there's a trend, so the legend never names an empty line. */}
      {hasTrend && (
        <Line
          {...chartMotion}
          dataKey="trend"
          name="Trend"
          stroke={colors.amber}
          strokeWidth={1.5}
          strokeDasharray={TREND_DASH}
          dot={false}
        />
      )}
    </ComposedChart>
  );
}

interface ForecastChartProps {
  data: VelocityChartRow[];
  /** Markers for lasting changes, keyed for React. */
  markers: { key: string; annotation: CausalAnnotationData }[];
}

/**
 * Completed points with the forecast band and change points, for
 * Advanced analysis. Sizes itself: it sits in a ChartFigure, not a ChartCard.
 */
export function ForecastChart({ data, markers }: ForecastChartProps) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ForecastPlot data={data} markers={markers} />
    </ResponsiveContainer>
  );
}

/** The band's low and high at a sprint; null where there is none. */
const bandOf = (r: VelocityChartRow): [number, number] | null =>
  r.band80Lower === undefined || r.band80Upper === undefined
    ? null
    : [r.band80Lower, r.band80Upper];

function ForecastPlot({
  data,
  markers,
  width,
  height,
}: ForecastChartProps & { width?: number; height?: number }) {
  const chartMotion = useChartMotion();
  return (
    <ComposedChart
      width={width}
      height={height}
      data={data}
      margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
      // ChartFigure hides the plot behind its summary and table.
      accessibilityLayer={false}
    >
      <CartesianGrid {...ruledRows} />
      <ColumnNames columns={data.length} />
      <YAxis {...valueAxis} />
      <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
      <Legend
        content={rangeLegend}
        wrapperStyle={{ paddingTop: "16px", ...chartTheme.legendStyle }}
        itemSorter={null}
      />
      {/* The 80% band, drawn behind the lines. */}
      <Area
        dataKey={bandOf}
        name="80% range"
        stroke="none"
        fill={colors.cyan}
        fillOpacity={RANGE_OPACITY}
        isAnimationActive={false}
      />
      <Line
        {...chartMotion}
        dataKey="completed"
        name="Completed"
        stroke={colors.cyan}
        legendType="plainline"
        strokeWidth={2}
        dot={dotMark(colors.cyan)}
        connectNulls
      />
      <Line
        {...chartMotion}
        dataKey="forecast"
        name="Forecast"
        stroke={colors.cyan}
        legendType="plainline"
        strokeWidth={2}
        strokeDasharray="5 5"
        dot={false}
        connectNulls
      />
      {/* Lasting changes, anchored to the sprint's name. */}
      {markers.map((m) => (
        <CausalLine key={m.key} annotation={m.annotation} />
      ))}
    </ComposedChart>
  );
}
