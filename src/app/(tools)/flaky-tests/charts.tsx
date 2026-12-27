"use client";

// Recharts lives here so the flaky-tests page loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { ControlLimits } from "@/lib/analytics/control-chart";

/** ChartCard's ResponsiveContainer injects these. */
interface SizeProps {
  width?: number;
  height?: number;
}

/** A word too long for one line of the axis, cut to what the line holds. */
const cutWord = (word: string) => (word.length < 18 ? word : `${word.slice(0, 16)}…`);

/**
 * A test's name on the axis: 24 characters over two lines. A word one line
 * can't hold goes on to the second after a ".", "/" or "_" ("LoginService."
 * "signsTheU…"), or the chart's edge cuts off its start.
 */
export const shortName = (name: string) => {
  const s = name.replace(/\S{18,}/g, (word) => {
    const head = /^.{0,15}[./_]/.exec(word)?.[0];
    return head ? `${head} ${cutWord(word.slice(head.length))}` : cutWord(word);
  });
  return s.length > 24 ? `${s.slice(0, 23).replace(/…$/, "")}…` : s;
};

/** A tooltip no wider than a phone's chart, whatever the name in it. */
const WRAPPED = { maxWidth: 190, whiteSpace: "normal", overflowWrap: "anywhere" } as const;

/** The worst offenders as horizontal bars, so long test names fit a phone. */
export function FlakiestTestsChart({
  data,
  width,
  height,
}: SizeProps & {
  data: Array<{ name: string; failureRatePct: number; flagged: boolean }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <BarChart
      accessibilityLayer={false}
      width={width}
      height={height}
      data={data.map((d) => ({ ...d, label: shortName(d.name) }))}
      layout="vertical"
      margin={{ top: 4, right: 16, left: 0, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} horizontal={false} />
      <XAxis
        type="number"
        unit="%"
        domain={[0, 100]}
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        type="category"
        dataKey="label"
        width={120}
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={false}
        tickLine={false}
      />
      {/* The name in full: two on the axis can be cut to the same letters. */}
      <Tooltip
        contentStyle={{ ...chartTheme.tooltipStyle, ...WRAPPED }}
        labelFormatter={(label, items) => items[0]?.payload?.name ?? label}
        formatter={(v) => `${v}%`}
      />
      <Bar {...chartMotion} dataKey="failureRatePct" name="Failure rate" radius={[0, 4, 4, 0]}>
        {data.map((d, i) => (
          <Cell
            key={`cell-${i}`}
            fill={d.flagged ? chartTheme.colors.red : chartTheme.colors.cyan}
          />
        ))}
      </Bar>
    </BarChart>
  );
}

/** New flaky tests per week (quiet weeks as 0). */
export function WeeklyNewChart({
  data,
  width,
  height,
}: SizeProps & { data: Array<{ week: string; count: number }> }) {
  const chartMotion = useChartMotion();
  return (
    <BarChart
      accessibilityLayer={false}
      width={width}
      height={height}
      data={data}
      margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
    >
      <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} vertical={false} />
      <XAxis
        dataKey="week"
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        allowDecimals={false}
        tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
        axisLine={false}
        tickLine={false}
      />
      <Tooltip contentStyle={chartTheme.tooltipStyle} />
      <Bar
        {...chartMotion}
        dataKey="count"
        name="New flaky tests"
        fill={chartTheme.colors.cyan}
        radius={[4, 4, 0, 0]}
      />
    </BarChart>
  );
}

/** The weekly count with its XmR limits (Advanced analysis). */
export function WeeklyControlChart({
  data,
  control,
}: {
  data: Array<{ week: string; count: number }>;
  control: ControlLimits;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* Right: room for the limits' names beside the plot. */}
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ top: 8, right: 32, left: -12, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} vertical={false} />
        <XAxis
          dataKey="week"
          tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <ReferenceLine
          y={control.centerLine}
          stroke={chartTheme.colors.cyan}
          strokeDasharray="2 4"
          strokeOpacity={0.55}
          label={{ value: "X̄", fill: chartTheme.colors.cyan, fontSize: 11, position: "right" }}
          ifOverflow="extendDomain"
        />
        <ReferenceLine
          y={control.ucl}
          stroke={chartTheme.colors.red}
          strokeDasharray="2 4"
          strokeOpacity={0.55}
          label={{ value: "UCL", fill: chartTheme.colors.red, fontSize: 11, position: "right" }}
          ifOverflow="extendDomain"
        />
        <ReferenceLine
          y={control.lcl}
          stroke={chartTheme.colors.green}
          strokeDasharray="2 4"
          strokeOpacity={0.55}
          label={{ value: "LCL", fill: chartTheme.colors.green, fontSize: 11, position: "right" }}
          ifOverflow="extendDomain"
        />
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="count"
          name="New flaky tests"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={{ fill: chartTheme.colors.cyan, r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
