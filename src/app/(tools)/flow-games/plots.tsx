"use client";

// Recharts lives here so that a game loads it only once it has a chart to draw:
// run-chart.tsx and game-charts.tsx import this module through next/dynamic.
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  CHART_COLORS,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import {
  BarGroup,
  BarValues,
  columnMark,
  dotMark,
  GROUP_GAP,
  legendWithPale,
} from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import type { RunChart } from "@/lib/flow-games/model";
import { groupLabel } from "./group-label";

/** One row for each group, as Recharts reads it. */
const rowsOf = (chart: RunChart) => chart.rows.map((r) => ({ name: r.label, ...r.values }));

/** About how wide one character of the axis' 12 px text is. */
const CHAR_PX = 6.5;
/** Room kept clear between two groups' labels, so "Round 1" and "Round 2" never touch. */
const LABEL_GAP_PX = 10;

interface TickProps {
  x?: number | string;
  y?: number | string;
  /** The axis's width: the groups share it. */
  width?: number | string;
  visibleTicksCount?: number;
  payload?: { value?: unknown };
}

/**
 * A group's name under its bars, wrapped to the group's width: Recharts
 * drops a label it thinks will overlap, so on a phone the first group
 * ("Batches of 20") lost its name.
 */
function WrapTick({ x = 0, y = 0, width = 0, visibleTicksCount = 1, payload }: TickProps) {
  const cx = Number(x);
  const band = Number(width) / Math.max(1, visibleTicksCount);
  const max =
    band > 0 ? Math.max(1, Math.floor((band - LABEL_GAP_PX) / CHAR_PX)) : Number.POSITIVE_INFINITY;
  return (
    <text x={cx} y={Number(y)} textAnchor="middle" {...baseAxis.tick}>
      {groupLabel(String(payload?.value ?? ""), max).map((line, i) => (
        <tspan key={i} x={cx} dy={i === 0 ? "0.71em" : "1.2em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** What was guessed or simulated, and the real figure it stands beside. */
const REAL_OF: Record<string, string> = { estimate: "actual", first: "realFirst", all: "realAll" };
const GUESS_OPACITY = 0.2;
/** What went wrong is red, wherever it stands among the series. */
const WRONG = "rejected";

/**
 * Each series' colour: one for each thing measured. A guess or a simulation wears
 * the colour of the real figure beside it, pale in an outline.
 */
export function seriesLooks(
  series: RunChart["series"]
): { key: string; label: string; color: string; pale: boolean }[] {
  const keys = series.map((s) => s.key);
  const realOf = (key: string) => (keys.includes(REAL_OF[key]) ? REAL_OF[key] : key);
  const measures = Array.from(new Set(keys.map(realOf)));
  return series.map((s) => ({
    ...s,
    color:
      s.key === WRONG
        ? chartTheme.colors.red
        : CHART_COLORS[measures.indexOf(realOf(s.key)) % CHART_COLORS.length],
    pale: realOf(s.key) !== s.key,
  }));
}

/** A group of bars for each batch size or round, one bar a series. */
export function RunPlot({ chart }: { chart: RunChart }) {
  const looks = useMemo(() => seriesLooks(chart.series), [chart.series]);
  const legend = useMemo(
    () =>
      legendWithPale(
        Object.fromEntries(looks.filter((s) => s.pale).map((s) => [s.label, GUESS_OPACITY]))
      ),
    [looks]
  );
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure gives the plot its summary and table, so the SVG isn't a tab stop. */}
      <BarChart
        data={rowsOf(chart)}
        margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
        barGap={GROUP_GAP}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="name"
          tick={(props: TickProps) => <WrapTick {...props} />}
          interval={0}
          height={52}
        />
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => `${v} ${chart.unit}`}
          itemSorter={asDrawn}
        />
        <Legend {...chartLegend} content={legend} />
        <BarGroup places={chart.rows.length} bars={looks.length}>
          {looks.map((s) => (
            <Bar
              {...columnMark}
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              {...(s.pale ? { fillOpacity: GUESS_OPACITY, stroke: s.color } : {})}
              isAnimationActive={false}
            />
          ))}
        </BarGroup>
      </BarChart>
    </ResponsiveContainer>
  );
}

const BAND_OPACITY = 0.35;
const bandLegend = legendWithPale(BAND_OPACITY);

/** The cards in each column, stacked by day, Done at the bottom. */
export function FlowPlot({ chart }: { chart: RunChart }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={rowsOf(chart)}
        margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" interval="preserveStartEnd" />
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => `${v} ${chart.unit}`}
          itemSorter={asDrawn}
        />
        <Legend {...chartLegend} content={bandLegend} />
        {chart.series.map((s, i) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stackId="flow"
            stroke={CHART_COLORS[i % CHART_COLORS.length]}
            fill={CHART_COLORS[i % CHART_COLORS.length]}
            fillOpacity={BAND_OPACITY}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Both of a team's charts share it, so a sprint's debt stands under its value. */
const debtMargin = { right: 12, left: -12, bottom: 0 };

/** The value each sprint, with the value so far beside a team's that never invests. */
export function DebtValuePlot({ chart }: { chart: RunChart }) {
  const [value, total, baseline] = chart.series;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={rowsOf(chart)}
        margin={{ top: 8, ...debtMargin }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" interval="preserveStartEnd" />
        <YAxis {...valueAxis} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} />
        <Bar
          {...columnMark}
          dataKey={value.key}
          name={value.label}
          fill={CHART_COLORS[0]}
          isAnimationActive={false}
        />
        <Line
          dataKey={total.key}
          name={total.label}
          stroke={CHART_COLORS[1]}
          strokeWidth={2}
          legendType="plainline"
          dot={dotMark(CHART_COLORS[1])}
          isAnimationActive={false}
        />
        <Line
          dataKey={baseline.key}
          name={baseline.label}
          stroke={CHART_COLORS[3]}
          strokeWidth={2}
          strokeDasharray="6 4"
          legendType="plainline"
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** The debt left after each sprint: on the value's own scale it read as if one could be paid with the other. */
export function DebtPlot({ chart }: { chart: RunChart }) {
  const debt = chart.series[3];
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rowsOf(chart)} margin={{ top: 22, ...debtMargin }} accessibilityLayer={false}>
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" interval="preserveStartEnd" />
        <YAxis {...valueAxis} allowDecimals={false} tickCount={3} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Bar
          {...columnMark}
          dataKey={debt.key}
          name={debt.label}
          fill={chartTheme.colors.red}
          isAnimationActive={false}
        >
          <BarValues />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
