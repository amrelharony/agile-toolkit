"use client";

import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Legend } from "@/components/charts/chart-legend";
import { asDrawn, baseAxis, chartLegend, chartTheme, valueAxis } from "./chart-theme";
import { dotMark } from "./marks";
import { ruledRows } from "./ruled-grid";
import { useChartMotion } from "./use-chart-motion";
import type { ForecastPoint } from "@/lib/analytics/forecasting";

export interface ForecastBandSeries {
  historical: { x: number | string; y: number }[];
  forecast: ForecastPoint[];
  label: string;
}

interface ForecastBandChartProps {
  series: ForecastBandSeries;
  xLabel?: string;
  yLabel?: string;
  height?: number;
  /**
   * When the underlying quantity can't be negative (story counts, points
   * remaining, etc.), set `clampLowerAtZero=true` to clip the lower band
   * at 0. For metrics that can legitimately go below 0 (velocity delta,
   * sentiment), keep this false. Defaults to `true` for backward compat
   * with the original behaviour.
   */
  clampLowerAtZero?: boolean;
}

export function ForecastBandChart({
  series,
  xLabel,
  yLabel,
  height = 320,
  clampLowerAtZero = true,
}: ForecastBandChartProps) {
  const chartMotion = useChartMotion();
  const data: Array<{
    x: number | string;
    actual?: number;
    yHat?: number;
    band80Lower?: number;
    band80Upper?: number;
    band95Lower?: number;
    band95Upper?: number;
  }> = [];

  series.historical.forEach((p) => {
    data.push({ x: p.x, actual: p.y });
  });

  if (series.historical.length > 0 && series.forecast.length > 0) {
    const lastHist = series.historical[series.historical.length - 1];
    data[data.length - 1] = {
      ...data[data.length - 1],
      yHat: lastHist.y,
      band80Lower: lastHist.y,
      band80Upper: lastHist.y,
      band95Lower: lastHist.y,
      band95Upper: lastHist.y,
    };
  }

  const clampLow = (v: number) => (clampLowerAtZero ? Math.max(0, v) : v);
  series.forecast.forEach((f) => {
    data.push({
      x: f.x,
      yHat: f.yHat,
      band80Lower: clampLow(f.lower80),
      band80Upper: f.upper80,
      band95Lower: clampLow(f.lower95),
      band95Upper: f.upper95,
    });
  });

  const boundaryX =
    series.historical.length > 0 ? series.historical[series.historical.length - 1].x : undefined;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 12, right: 24, bottom: 24, left: 12 }}>
        <CartesianGrid {...ruledRows} />
        <XAxis
          {...baseAxis}
          dataKey="x"
          label={
            xLabel
              ? {
                  value: xLabel,
                  position: "insideBottom",
                  offset: -6,
                  fill: chartTheme.axisColor,
                  fontSize: 12,
                }
              : undefined
          }
        />
        <YAxis
          {...valueAxis}
          label={
            yLabel
              ? {
                  value: yLabel,
                  angle: -90,
                  position: "insideLeft",
                  fill: chartTheme.axisColor,
                  fontSize: 12,
                }
              : undefined
          }
        />
        <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
        <Legend {...chartLegend} />
        {/*
         * True range areas: the dataKey returns [lower, upper] so Recharts
         * fills only between the two bounds. The previous approach painted
         * baseline-filled areas and "erased" below each lower bound with an
         * opaque background-coloured Area — but the 80%-band mask (drawn
         * last) also erased the [lower95, lower80] slice of the 95% band,
         * so the fan chart showed an upper 95% whisker with no lower one,
         * the 80% region rendered as compounded 0.08+0.18 opacity, and the
         * two unnamed mask series leaked into the Tooltip. Range areas need
         * no masks, so grid lines also stay visible under the bands.
         */}
        <Area
          {...chartMotion}
          dataKey={(d: (typeof data)[number]) =>
            d.band95Lower != null && d.band95Upper != null ? [d.band95Lower, d.band95Upper] : null
          }
          stroke="none"
          fill={chartTheme.colors.cyan}
          fillOpacity={0.08}
          name="95% band"
          connectNulls
        />
        <Area
          {...chartMotion}
          dataKey={(d: (typeof data)[number]) =>
            d.band80Lower != null && d.band80Upper != null ? [d.band80Lower, d.band80Upper] : null
          }
          stroke="none"
          fill={chartTheme.colors.cyan}
          fillOpacity={0.18}
          name="80% band"
          connectNulls
        />
        <Line
          {...chartMotion}
          dataKey="actual"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          dot={dotMark(chartTheme.colors.cyan)}
          name={series.label}
          connectNulls={false}
        />
        <Line
          {...chartMotion}
          dataKey="yHat"
          stroke={chartTheme.colors.cyan}
          strokeWidth={2}
          strokeDasharray="5 5"
          dot={false}
          name="Forecast"
          connectNulls
        />
        {boundaryX !== undefined && (
          <ReferenceLine
            x={boundaryX}
            stroke={chartTheme.colors.amber}
            strokeDasharray="2 2"
            label={{ value: "Now", fill: chartTheme.colors.amber, fontSize: 12 }}
          />
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
