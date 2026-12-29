"use client";

// Recharts lives here so the page loads it only when the Pareto chart
// mounts. Import this module through next/dynamic.
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { asDrawn, baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { BarValues, columnMark, dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { useChartMotion } from "@/components/charts/use-chart-motion";

export interface ParetoPoint {
  /** A short label for the axis. */
  name: string;
  /** The cause in full, for the tooltip. */
  cause: string;
  count: number;
  /** Running share, 0–100. */
  cumulative: number;
  vital: boolean;
}

const { colors } = chartTheme;

/**
 * The bars: the vital few solid in the main colour, the rest a faint fill
 * of a quieter colour inside a solid edge of it. The edge clears 3:1
 * against the card, and the fill is lighter, so the two kinds differ by
 * more than hue (blue and violet look alike to many colour-blind people).
 */
export const PARETO_BARS = {
  vital: { fill: colors.cyan },
  other: { fill: colors.purple, fillOpacity: 0.35, stroke: colors.purple, strokeWidth: 1.5 },
} as const;

/** Every cause with its own share of them all, 0–100: what its bar is drawn from. */
export function paretoShares(data: readonly ParetoPoint[]): (ParetoPoint & { share: number })[] {
  const total = data.reduce((sum, p) => sum + p.count, 0);
  return data.map((p) => ({ ...p, share: total > 0 ? (p.count / total) * 100 : 0 }));
}

/** A point of the running share; the first is the first bar's own top, so it needs none. */
function RunningDot({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) {
  if (index === 0 || cx === undefined || cy === undefined) return <g />;
  return <circle cx={cx} cy={cy} {...dotMark(colors.amber)} />;
}

/**
 * Causes as bars, most first, with the running share as a line that starts on the
 * first bar's top. One scale for both, the share of all that was counted: a count
 * and its share are one measure, and each bar prints its count. The vital few wear
 * the main colour, the rest a quieter one; the summary and the table say which is
 * which, so colour is never the only cue.
 */
export function ParetoChart({ data }: { data: ParetoPoint[] }) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart
        data={paretoShares(data)}
        margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="name" interval={0} />
        <YAxis
          {...valueAxis}
          domain={[0, 100]}
          ticks={[0, 25, 50, 75, 100]}
          tickFormatter={(v) => `${v}%`}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          labelFormatter={(_label, payload) =>
            (payload?.[0]?.payload as ParetoPoint | undefined)?.cause ?? ""
          }
          formatter={(value, name, item) =>
            name === "Running share"
              ? [`${value}%`, name]
              : [String((item.payload as ParetoPoint).count), name]
          }
          itemSorter={asDrawn}
        />
        <Bar {...chartMotion} {...columnMark} dataKey="share" name="How often">
          {data.map((p) => (
            <Cell key={p.name} {...(p.vital ? PARETO_BARS.vital : PARETO_BARS.other)} />
          ))}
          <BarValues of="count" />
        </Bar>
        <Line
          type="linear"
          dataKey="cumulative"
          name="Running share"
          stroke={colors.amber}
          strokeWidth={2}
          dot={RunningDot}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
