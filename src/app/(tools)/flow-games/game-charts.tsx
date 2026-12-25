"use client";

import { useId } from "react";
import { Chart } from "@/components/charts/lazy-chart";
import { CHART_COLORS, chartTheme } from "@/components/charts/chart-theme";
import { ChartFigure } from "@/components/shared/chart-card";
import { chartTable, type RunChart } from "@/lib/flow-games/model";

const axis = { fill: chartTheme.axisColor, fontSize: 12 };

function Heading({ id, chart }: { id: string; chart: RunChart }) {
  return (
    <h3 id={id} className="text-sm font-medium text-text">
      {chart.title}
    </h3>
  );
}

/**
 * A coin-flip kanban round's cumulative flow: Done, Checking and Doing
 * stacked by day, with the sentence under its heading and "View as table"
 * (the same rows). Recharts loads when the chart mounts.
 */
export function FlowAreaChart({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  const data = chart.rows.map((r) => ({ name: r.label, ...r.values }));
  return (
    <div className="min-w-0 space-y-2">
      <Heading id={titleId} chart={chart} />
      <ChartFigure labelledBy={titleId} summary={summary} table={chartTable(chart)}>
        <Chart height={240}>
          {({
            ResponsiveContainer,
            AreaChart,
            Area,
            CartesianGrid,
            XAxis,
            YAxis,
            Tooltip,
            Legend,
          }) => (
            <ResponsiveContainer width="100%" height="100%">
              {/* ChartFigure gives the plot its summary and table, so the SVG isn't a tab stop. */}
              <AreaChart
                data={data}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid
                  stroke={chartTheme.gridColor}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={axis}
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={chartTheme.tooltipStyle}
                  formatter={(v) => `${v} ${chart.unit}`}
                />
                <Legend wrapperStyle={chartTheme.legendStyle} />
                {chart.series.map((s, i) => (
                  <Area
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stackId="flow"
                    stroke={CHART_COLORS[i % CHART_COLORS.length]}
                    fill={CHART_COLORS[i % CHART_COLORS.length]}
                    fillOpacity={0.35}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          )}
        </Chart>
      </ChartFigure>
    </div>
  );
}

/**
 * One debt dice team's sprints: the value each sprint as bars, the value so
 * far and the never-invests line so far as lines, and the debt on its own
 * axis. "View as table" shows the same rows.
 */
export function DebtChartView({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  const data = chart.rows.map((r) => ({ name: r.label, ...r.values }));
  const [value, total, baseline, debt] = chart.series;
  return (
    <div className="min-w-0 space-y-2">
      <Heading id={titleId} chart={chart} />
      <ChartFigure labelledBy={titleId} summary={summary} table={chartTable(chart)}>
        <Chart height={260}>
          {({
            ResponsiveContainer,
            ComposedChart,
            Bar,
            Line,
            CartesianGrid,
            XAxis,
            YAxis,
            Tooltip,
            Legend,
          }) => (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={data}
                margin={{ top: 8, right: 4, left: -12, bottom: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid
                  stroke={chartTheme.gridColor}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={axis}
                  interval="preserveStartEnd"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis yAxisId="value" tick={axis} axisLine={false} tickLine={false} />
                <YAxis
                  yAxisId="debt"
                  orientation="right"
                  tick={axis}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip contentStyle={chartTheme.tooltipStyle} />
                <Legend wrapperStyle={chartTheme.legendStyle} />
                <Bar
                  yAxisId="value"
                  dataKey={value.key}
                  name={value.label}
                  fill={CHART_COLORS[0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="value"
                  dataKey={total.key}
                  name={total.label}
                  stroke={CHART_COLORS[1]}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="value"
                  dataKey={baseline.key}
                  name={baseline.label}
                  stroke={CHART_COLORS[3]}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="debt"
                  dataKey={debt.key}
                  name={debt.label}
                  stroke={CHART_COLORS[5]}
                  strokeWidth={2}
                  type="stepAfter"
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </Chart>
      </ChartFigure>
    </div>
  );
}
