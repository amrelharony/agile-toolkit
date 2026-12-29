"use client";

// Recharts lives here so the DORA scorecard loads it only when a trend
// chart mounts. Import this module through next/dynamic, never statically.
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  getNiceTickValues,
  useYAxisScale,
} from "recharts";
import { liftSideLabels } from "@/components/charts/side-labels";
import { baseAxis, chartTheme, valueAxis } from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/marks";
import { ruledRows } from "@/components/charts/ruled-grid";
import { fmt } from "@/lib/charts/chart-text";
import { DORA_BANDS, reachedAt, type DoraMetric } from "@/lib/dora/bands";
import { plotted, type DoraTrendRow } from "./chart-text";

const { colors } = chartTheme;

/** Each metric keeps one theme colour across its chart, its legend and the KPI tiles. */
const STROKE: Record<DoraMetric, string> = {
  deployFreqPerWeek: colors.cyan,
  leadTimeHours: colors.amber,
  changeFailRate: colors.red,
  mttrHours: colors.purple,
};

const BOUNDARIES = [
  { key: "elite", label: "Elite" },
  { key: "high", label: "High" },
  { key: "medium", label: "Medium" },
] as const;

/** The share of the plot's height (142 px) a line's name takes: two closer than this print over each other. */
const NAME_ROOM = 0.085;

/**
 * The band lines that carry their name: one too close to a better band's, on
 * a scale stretched by a big number, is drawn without it.
 */
export function namedBoundaries(lines: readonly number[], values: readonly (number | null)[]) {
  // The scale ends at its top tick, up to half as high again as the highest value.
  const ticks = getNiceTickValues([0, Math.max(0, ...values.map((v) => v ?? 0))], 5);
  const room = ticks[ticks.length - 1] * NAME_ROOM;
  const named: number[] = [];
  for (const y of lines) if (named.every((n) => Math.abs(n - y) >= room)) named.push(y);
  return named;
}

/** The bands' boundaries, their names right of the plot: clear of the last dot and of each other. */
function BandLines({ bands }: { bands: { label: string; y: number; named: boolean }[] }) {
  const yOf = useYAxisScale();
  const names = bands
    .filter((b) => b.named)
    .map((b) => ({ ...b, at: yOf?.(b.y) ?? 0 }))
    .sort((a, b) => b.at - a.at);
  const lifted = liftSideLabels(names.map((b) => b.at));
  return bands.map((b) => {
    const i = names.findIndex((n) => n.label === b.label);
    return (
      <ReferenceLine
        key={b.label}
        y={b.y}
        stroke={chartTheme.axisColor}
        strokeDasharray="2 4"
        strokeOpacity={0.6}
        // Only the boundaries inside the plotted range: a month of lead
        // time would squash a team that ships in days into the floor.
        // "hidden" would drop the line but leave half its name at the top.
        ifOverflow="discard"
        label={
          i < 0
            ? undefined
            : {
                value: b.label,
                fill: chartTheme.axisColor,
                fontSize: 12,
                position: "right",
                dx: 4,
                dy: lifted[i] - names[i].at,
              }
        }
      />
    );
  });
}

/**
 * One DORA metric across the quarters, in its own unit (the old chart put
 * deploys a week and lead-time hours on one axis, which flattened the
 * deploy line), with the band boundaries of the cited report as dashed
 * lines where they fall inside the plotted range.
 */
export function MetricTrendChart({ metric, data }: { metric: DoraMetric; data: DoraTrendRow[] }) {
  const points = data.map((r) => ({ quarter: r.quarter, value: plotted(r, metric) }));
  const scale = metric === "changeFailRate" ? 100 : 1;
  const cuts = DORA_BANDS.cut[metric];
  const lineAt = (key: (typeof BOUNDARIES)[number]["key"]) => reachedAt(metric, cuts[key]) * scale;
  const named = namedBoundaries(
    BOUNDARIES.map((b) => lineAt(b.key)),
    points.map((p) => p.value)
  );
  return (
    <ResponsiveContainer width="100%" height={180}>
      {/* ChartFigure hides the plot behind its summary and table, so the SVG
          mustn't be a tab stop. */}
      <LineChart
        data={points}
        // Right: room for "Medium"; left: for a four-digit tick.
        margin={{ top: 8, right: 58, left: -8, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid {...ruledRows} />
        <XAxis {...baseAxis} dataKey="quarter" interval="preserveStartEnd" />
        <YAxis {...valueAxis} width={48} />
        {/* Rounded: a rate kept as 0.07 plots as 7.000000000000001. */}
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          formatter={(v) => (typeof v === "number" ? fmt(v, 2) : v)}
        />
        <BandLines
          bands={BOUNDARIES.map((b) => ({
            label: b.label,
            y: lineAt(b.key),
            named: named.includes(lineAt(b.key)),
          }))}
        />
        <Line
          type="monotone"
          dataKey="value"
          name="Value"
          stroke={STROKE[metric]}
          strokeWidth={2}
          dot={dotMark(STROKE[metric])}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
