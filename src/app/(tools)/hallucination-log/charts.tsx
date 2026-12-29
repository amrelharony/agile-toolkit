"use client";

// Recharts lives here so the hallucination log loads it only when a chart
// mounts. Import this module through next/dynamic, never statically.
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import {
  asDrawn,
  baseAxis,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import {
  BarGroup,
  BarValues,
  GROUP_GAP,
  barMark,
  columnMark,
  legendWithPale,
} from "@/components/charts/marks";
import { ruledColumns, ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import type { CauseCount } from "@/lib/hallucinations/causes";

export function SeverityCountsChart({
  data,
}: {
  data: Array<{ severity: string; count: number }>;
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 22, right: 8 }} accessibilityLayer={false}>
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="severity" />
        {/* Whole incidents: one open incident gave an axis of 0.25, 0.5 and 0.75. */}
        <YAxis {...valueAxis} allowDecimals={false} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} />
        <Bar {...chartMotion} {...columnMark} dataKey="count" fill={chartTheme.colors.red}>
          <BarValues />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

const CLOSED_OPACITY = 0.2;
const causeLegend = legendWithPale({ closed: CLOSED_OPACITY });

/**
 * Open incidents by cause, with the closed ones as a second, lighter bar.
 * Across, so every cause is named on a phone: along the bottom,
 * "context-window" pushed others off. ChartFigure hides the plot behind its
 * summary and table, so the SVG mustn't be a tab stop.
 */
export function CauseCountsChart({ data }: { data: CauseCount[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" barGap={GROUP_GAP} accessibilityLayer={false}>
        <CartesianGrid {...ruledColumns} />
        <XAxis {...valueAxis} type="number" allowDecimals={false} />
        <YAxis {...baseAxis} type="category" dataKey="cause" width={100} interval={0} />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} content={causeLegend} />
        <BarGroup lying places={data.length} bars={2}>
          <Bar {...chartMotion} {...barMark} dataKey="open" fill={chartTheme.colors.purple} />
          <Bar
            {...chartMotion}
            {...barMark}
            dataKey="closed"
            fill={chartTheme.colors.purple}
            fillOpacity={CLOSED_OPACITY}
            stroke={chartTheme.colors.purple}
          />
        </BarGroup>
      </BarChart>
    </ResponsiveContainer>
  );
}
