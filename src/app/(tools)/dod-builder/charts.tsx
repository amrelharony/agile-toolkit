"use client";

// Recharts lives here so the DoD builder loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, columnMark, dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { LIMIT_LABEL_MARGIN, PctLimitLines } from "@/components/charts/pct-limit-lines";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { axisSprint, type AdherenceControl, type AdherencePoint } from "./adherence";

/** Each sprint's done stories meeting the DoD, as a %, oldest first. */
export function DodAdherenceChart({ data }: { data: AdherencePoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={200}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <BarChart
        data={data}
        margin={{ top: 22, right: 12, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" tickFormatter={axisSprint} />
        <YAxis {...valueAxis} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v, _n, item) => {
            const p = (item as { payload?: AdherencePoint } | undefined)?.payload;
            return [p ? `${v}% (${p.meeting} of ${p.done})` : `${v}%`, "Meeting the DoD"];
          }}
        />
        <Bar
          {...chartMotion}
          {...columnMark}
          dataKey="pct"
          name="Meeting the DoD"
          fill={chartTheme.colors.cyan}
        >
          <BarValues format={(v) => `${v}%`} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** The same series with p-chart limits, for Advanced analysis. */
export function DodControlChart({
  data,
  control,
}: {
  data: AdherencePoint[];
  control: AdherenceControl;
}) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart
        data={data}
        margin={{ top: 8, right: LIMIT_LABEL_MARGIN, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" tickFormatter={axisSprint} />
        <YAxis {...valueAxis} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => [`${Number(v).toFixed(0)}%`, "Adherence"]}
        />
        <PctLimitLines control={control} />
        <Line
          type="monotone"
          dataKey="pct"
          name="Adherence"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
