"use client";

// Recharts lives here so the Sprint Metrics route loads it only when a
// chart mounts. Import this module through next/dynamic.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  YAxis,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import { asDrawn, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { ColumnNames } from "@/components/charts/column-names";
import { BarGroup, BarValues, GROUP_GAP, columnMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { SayDoGrade } from "@/lib/sprints/metrics";
import type { ChurnPoint, SayDoPoint } from "./view";

const { colors } = chartTheme;

/*
 * Say/do grades wear the status colours: met green, close amber, missed
 * red, and over blue (saying less than the team could do isn't a win). The
 * table and the tooltip name the grade too, so colour is never the only cue.
 */
const GRADE_FILL: Record<SayDoGrade, string> = {
  met: colors.green,
  close: colors.amber,
  missed: colors.red,
  over: colors.blue,
};

/** The band's name past its right end, by a flag that stands on the 100% line. */
function MetFlag({
  viewBox,
}: {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
}) {
  const { x, y, width, height } = viewBox ?? {};
  if (x === undefined || y === undefined || width === undefined || height === undefined) {
    return null;
  }
  const foot = y + height / 2;
  const pole = x + width + 5;
  return (
    <g>
      <path
        d={`M${pole} ${foot - 19}L${pole + 12} ${foot - 14.5}L${pole} ${foot - 10}Z`}
        fill={colors.green}
      />
      <path
        d={`M${pole} ${foot}V${foot - 20}`}
        stroke="var(--text)"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <text x={pole - 1} y={foot + 14} fill={chartTheme.axisColor} fontSize={12}>
        Met
      </text>
    </g>
  );
}

/** Say/do % by sprint, with the 90–110% "met" band behind the bars. */
export function SayDoChart({ data }: { data: SayDoPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={240}>
      {/* ChartFigure hides the plot behind its summary and table. */}
      <BarChart
        data={data}
        margin={{ top: 22, right: 34, left: -16, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        {/* In the picture even when every sprint fell short of it. */}
        <ReferenceArea
          y1={90}
          y2={110}
          fill={colors.green}
          fillOpacity={0.08}
          ifOverflow="extendDomain"
          label={<MetFlag />}
        />
        <ReferenceLine y={100} stroke={chartTheme.axisColor} strokeDasharray="4 4" />
        <ColumnNames columns={data.length} labelEverySprint />
        <YAxis {...valueAxis} unit="%" allowDecimals={false} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          cursor={{ fill: chartTheme.gridColor }}
          formatter={(value) => (value == null ? "No commitment" : `${value}%`)}
        />
        <Bar {...chartMotion} {...columnMark} dataKey="pct" name="Say/do">
          {data.map((p, i) => (
            <Cell key={i} fill={p.grade ? GRADE_FILL[p.grade] : colors.cyan} />
          ))}
          <BarValues format={(v) => `${v}%`} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Points at a bar's end: a bar of none has no figure, and one below the line has no minus. */
const pointsMoved = (v: number) => (v === 0 ? "" : String(Math.abs(v)));

/** Carried-over points, and the scope that joined (up) or left (down) after day 0. */
export function ChurnChart({ data }: { data: ChurnPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart
        data={data}
        margin={{ top: 22, right: 12, left: -16, bottom: 0 }}
        stackOffset="sign"
        barGap={GROUP_GAP}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <ReferenceLine y={0} stroke={chartTheme.axisColor} />
        <ColumnNames columns={data.length} labelEverySprint />
        <YAxis
          {...valueAxis}
          allowDecimals={false}
          // Room for the figure under the lowest bar: it was printed over the sprint's name.
          padding={data.some((d) => d.removed < 0) ? { bottom: 18 } : undefined}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          cursor={{ fill: chartTheme.gridColor }}
          formatter={(value) => (typeof value === "number" ? Math.abs(value) : value)}
          itemSorter={asDrawn}
        />
        <Legend wrapperStyle={{ paddingTop: "8px", ...chartTheme.legendStyle }} itemSorter={null} />
        <BarGroup places={data.length} bars={2}>
          {/* The stack first: that is where the library stands it, whatever the order here. */}
          <Bar
            {...chartMotion}
            {...columnMark}
            dataKey="added"
            name="Scope added"
            stackId="scope"
            fill={colors.purple}
          >
            <BarValues format={pointsMoved} abreast={2} />
          </Bar>
          <Bar
            {...chartMotion}
            {...columnMark}
            dataKey="removed"
            name="Scope removed"
            stackId="scope"
            fill={colors.magenta}
          >
            <BarValues format={pointsMoved} abreast={2} />
          </Bar>
          <Bar
            {...chartMotion}
            {...columnMark}
            dataKey="carried"
            name="Carried over"
            fill={colors.amber}
          >
            <BarValues format={pointsMoved} abreast={2} />
          </Bar>
        </BarGroup>
      </BarChart>
    </ResponsiveContainer>
  );
}
