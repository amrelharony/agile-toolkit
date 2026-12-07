"use client";

import { useId } from "react";
import { Chart } from "@/components/charts/lazy-chart";
import { CHART_COLORS, chartTheme } from "@/components/charts/chart-theme";
import { ChartFigure } from "@/components/shared/chart-card";
import { chartTable, type RunChart } from "@/lib/flow-games/model";

const axis = { fill: chartTheme.axisColor, fontSize: 12 };

/**
 * A game's chart: one group of bars per batch size or round, one bar per
 * series, with the sentence under its heading and "View as table" (the
 * same rows). Recharts loads when the chart mounts.
 */
export function RunChartView({ chart, summary }: { chart: RunChart; summary: string }) {
  const titleId = useId();
  const data = chart.rows.map((r) => ({ name: r.label, ...r.values }));
  return (
    <div className="min-w-0 space-y-2">
      <h3 id={titleId} className="text-sm font-medium text-text">
        {chart.title}
      </h3>
      <ChartFigure labelledBy={titleId} summary={summary} table={chartTable(chart)}>
        <Chart height={240}>
          {({
            ResponsiveContainer,
            BarChart,
            Bar,
            CartesianGrid,
            XAxis,
            YAxis,
            Tooltip,
            Legend,
          }) => (
            <ResponsiveContainer width="100%" height="100%">
              {/* ChartFigure gives the plot its summary and table, so the SVG isn't a tab stop. */}
              <BarChart
                data={data}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid
                  stroke={chartTheme.gridColor}
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={chartTheme.tooltipStyle}
                  formatter={(v) => `${v} ${chart.unit}`}
                />
                <Legend wrapperStyle={chartTheme.legendStyle} />
                {chart.series.map((s, i) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label}
                    fill={CHART_COLORS[i % CHART_COLORS.length]}
                    maxBarSize={36}
                    isAnimationActive={false}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          )}
        </Chart>
      </ChartFigure>
    </div>
  );
}
