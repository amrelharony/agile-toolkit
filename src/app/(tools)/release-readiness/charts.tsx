"use client";

// Recharts lives here so the Release Readiness route loads it only when a
// chart mounts. release-readiness-client.tsx imports these via next/dynamic.
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  ReferenceLine,
} from "recharts";
import { baseAxis, chartTheme, nameTooltipStyle, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, barMark, dotMark } from "@/components/charts/marks";
import { useNameAxis } from "@/components/charts/name-axis";
import { ruledColumns, ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { PassControl, PassPoint, SkippedRow } from "./analysis";

const { colors } = chartTheme;

/**
 * Each ship's gate-pass rate against its p-chart limits. The centre line
 * and limits are labelled, so colour isn't the only cue.
 */
export function GatePassControlChart({
  data,
  control,
}: {
  data: readonly PassPoint[];
  control: PassControl;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        accessibilityLayer={false}
        data={[...data]}
        margin={{ top: 8, right: 28, left: -12, bottom: 0 }}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="label" tick={false} height={8} />
        <YAxis {...valueAxis} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${Number(v).toFixed(0)}%`, "Pass rate"]}
        />
        <ReferenceLine
          y={control.centerLinePct}
          stroke={colors.cyan}
          strokeDasharray="2 4"
          label={{ value: "Mean", fill: chartTheme.axisColor, fontSize: 12, position: "right" }}
          ifOverflow="extendDomain"
        />
        <ReferenceLine
          y={control.uclPct}
          stroke={colors.green}
          strokeDasharray="2 4"
          label={{ value: "UCL", fill: chartTheme.axisColor, fontSize: 12, position: "right" }}
          ifOverflow="extendDomain"
        />
        <ReferenceLine
          y={control.lclPct}
          stroke={colors.red}
          strokeDasharray="2 4"
          label={{ value: "LCL", fill: chartTheme.axisColor, fontSize: 12, position: "right" }}
          ifOverflow="extendDomain"
        />
        <Line
          type="monotone"
          dataKey="passRatePct"
          name="Pass rate"
          stroke={colors.cyan}
          strokeWidth={2}
          dot={dotMark(colors.cyan)}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/**
 * How often each gate was open at ship, as horizontal bars: the gate names
 * read across, so nine of them fit a phone without angled labels.
 */
export function SkippedGatesChart({ data }: { data: readonly SkippedRow[] }) {
  const chartMotion = useChartMotion();
  const nameAxis = useNameAxis(data.map((d) => d.label));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        accessibilityLayer={false}
        data={[...data]}
        layout="vertical"
        margin={{ top: 4, right: 36, left: 8, bottom: 4 }}
      >
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" allowDecimals={false} />
        <YAxis dataKey="label" {...nameAxis} />
        <Tooltip contentStyle={nameTooltipStyle} formatter={(v) => [String(v), "Open at ship"]} />
        <Bar
          {...chartMotion}
          {...barMark}
          dataKey="skipped"
          name="Open at ship"
          fill={colors.amber}
        >
          <BarValues lying />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
