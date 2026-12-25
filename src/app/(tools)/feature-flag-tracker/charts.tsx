"use client";

// Recharts lives here so the feature-flag tracker loads it only when a
// chart mounts. Import this module through next/dynamic, never statically.
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { chartTheme } from "@/components/charts/chart-theme";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { SurvivalCurvePoint } from "@/lib/analytics/survival";
import type { AgeBucket } from "./analysis";

/** Kaplan-Meier curve: the share of flags still live after N days. */
export function FlagSurvivalChart({ data }: { data: readonly SurvivalCurvePoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={[...data]}
        margin={{ top: 8, right: 16, left: 0, bottom: 8 }}
      >
        <CartesianGrid stroke={chartTheme.gridColor} strokeDasharray="3 3" />
        <XAxis
          dataKey="t"
          // To scale: as categories, 2 to 3 days took the same width as 5 to 30.
          type="number"
          domain={[0, (last: number) => Math.max(1, last)]}
          allowDecimals={false}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickFormatter={(v) => `${v}d`}
        />
        <YAxis
          domain={[0, 1]}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickFormatter={(v) => `${Math.round(v * 100)}%`}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${(Number(v) * 100).toFixed(0)}%`, "Still live"]}
          labelFormatter={(v) => `${v} days`}
        />
        <Line
          type="stepAfter"
          dataKey="survival"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Flags not retired (on or off), by age band. */
export function FlagAgeChart({ data }: { data: readonly AgeBucket[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        accessibilityLayer={false}
        data={[...data]}
        margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} vertical={false} />
        {/* The narrow Y axis and 11 px keep the five names apart on a phone. */}
        <XAxis
          dataKey="bucket"
          tick={{ fill: chartTheme.axisColor, fontSize: 11 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          interval={0}
          tickFormatter={(v: string) => v.replace(" days", "d").replace("Over ", ">")}
        />
        <YAxis
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          allowDecimals={false}
          width={44}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [String(v), "Flags not retired"]}
        />
        <Bar
          {...chartMotion}
          dataKey="count"
          name="Flags not retired"
          fill={chartTheme.colors.cyan}
          radius={[4, 4, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
