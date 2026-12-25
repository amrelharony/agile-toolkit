"use client";

// Recharts lives here so the cumulative-flow page loads it only when a
// chart mounts. Import this module through next/dynamic, never statically.
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ReferenceLine,
  ReferenceDot,
  ResponsiveContainer,
  LineChart,
  Line,
  useYAxisScale,
} from "recharts";
import { CausalLine, type CausalAnnotationData } from "@/components/charts/causal-annotation";
import { chartTheme } from "@/components/charts/chart-theme";
import { liftSideLabels } from "@/components/charts/side-labels";
import { useChartMotion } from "@/components/charts/use-chart-motion";
import { isoDayNumber } from "@/lib/sprints/calendar";
import type { FlowDay, FlowStage } from "@/lib/flow";
import type { WipLimits, WipSeriesPoint, WipSignal } from "./types";
import { CFDTooltip } from "./components/cfd-tooltip";
import { shortDay, stageColors } from "./stage-colors";

const { colors } = chartTheme;

/**
 * The stacked cumulative-flow area chart: one band per stage, keyed by
 * stage id. Recharts stacks areas in render order, first at the bottom; a
 * CFD puts Done at the bottom and the first (waiting) stage on top, so the
 * stages render in reverse board order while the legend keeps board order.
 *
 * The x axis is time, not a list of dates: typed snapshots on 1, 2 and 30
 * October sit 28 days apart, as they were.
 *
 * There's no WIP-limit line here: the stack's height is every item on the
 * board, not the WIP band, so a limit drawn against it reads wrong. The limit
 * is drawn on the WIP control chart instead.
 */
export function CumulativeFlowAreaChart({
  days,
  stages,
}: {
  days: readonly FlowDay[];
  stages: readonly FlowStage[];
}) {
  const chartMotion = useChartMotion();
  const data = days.map((d) => ({ x: isoDayNumber(d.date), date: d.date, ...d.counts }));
  const fills = stageColors(stages);
  const order = stages.map((s, i) => ({ stage: s, fill: fills[i] })).reverse();
  const workflowIndex = (label: unknown) => stages.findIndex((s) => s.label === label);
  return (
    <ResponsiveContainer width="100%" height={400}>
      {/* ChartFigure hides the plot from assistive tech behind its summary and
          table, so the SVG mustn't be a tab stop. */}
      <AreaChart
        data={data}
        margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          dataKey="x"
          type="number"
          domain={["dataMin", "dataMax"]}
          allowDecimals={false}
          tickFormatter={shortDay}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          allowDecimals={false}
        />
        <Tooltip content={<CFDTooltip formatLabel={shortDay} />} />
        <Legend
          wrapperStyle={{ ...chartTheme.legendStyle, paddingTop: 12 }}
          itemSorter={(item) => workflowIndex(item.value)}
          // A long name on one line: wrapped, a few of them took the plot's height on a phone.
          formatter={(value) => (
            <span
              dir="auto"
              title={String(value)}
              className="inline-block max-w-[12rem] truncate align-bottom sm:max-w-[20rem]"
            >
              {value}
            </span>
          )}
        />
        {order.map(({ stage, fill }) => (
          <Area
            {...chartMotion}
            key={stage.id}
            type="monotone"
            dataKey={stage.id}
            name={stage.label}
            stackId="1"
            stroke={fill}
            fill={fill}
            fillOpacity={0.55}
            strokeWidth={2}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** The XmR lines from the lowest up, each with its name for the right of the plot. */
const limitLines = (limits: WipLimits) =>
  [
    { name: "LCL", y: limits.lcl, color: colors.red, dash: "4 2" },
    { name: "X̄", y: limits.centerLine, color: chartTheme.axisColor, dash: "2 4" },
    { name: "UCL", y: limits.ucl, color: colors.red, dash: "4 2" },
  ].map((l) => ({ ...l, label: `${l.name} ${l.y.toFixed(1)}` }));

/** The px beside the plot that "UCL 12.3" takes, more for a WIP of hundreds. */
const limitNamesWidth = (limits: WipLimits | null): number =>
  Math.max(64, ...(limits ? limitLines(limits).map((l) => 8 + 7 * l.label.length) : []));

/** The XmR lines, each named to the right of the plot. */
function LimitLines({ limits }: { limits: WipLimits }) {
  const yOf = useYAxisScale();
  const lines = limitLines(limits).map((l) => ({ ...l, at: yOf?.(l.y) ?? 0 }));
  const at = liftSideLabels(lines.map((l) => l.at));
  return lines.map((l, i) => (
    <ReferenceLine
      key={l.name}
      y={l.y}
      stroke={l.color}
      strokeDasharray={l.dash}
      label={{
        value: l.label,
        fill: l.color,
        fontSize: 12,
        position: "right",
        dy: at[i] - l.at,
      }}
    />
  ));
}

/**
 * WIP over time with XmR limits, CUSUM markers and out-of-control dots, plus
 * the team's WIP limit when one is set (drawn on the series it limits).
 */
export function WipControlLineChart({
  wipSeries,
  wipLimits,
  wipLimit = null,
  cusumAnnotations,
  signals,
}: {
  wipSeries: WipSeriesPoint[];
  wipLimits: WipLimits | null;
  wipLimit?: number | null;
  cusumAnnotations: CausalAnnotationData[];
  signals: WipSignal[];
}) {
  const chartMotion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      {/* ChartFigure hides the plot from assistive tech (see above). */}
      <LineChart
        data={wipSeries}
        margin={{ top: 10, right: limitNamesWidth(wipLimits), left: 0, bottom: 0 }}
        accessibilityLayer={false}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.gridColor} />
        <XAxis
          dataKey="date"
          // The dates print wider than Recharts measures them: without a gap they ran together.
          minTickGap={24}
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: chartTheme.axisColor, fontSize: 12 }}
          axisLine={{ stroke: chartTheme.gridColor }}
          tickLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={chartTheme.tooltipStyle}
          labelStyle={{ color: chartTheme.axisColor }}
        />
        {wipLimits && <LimitLines limits={wipLimits} />}
        {wipLimit !== null && (
          <ReferenceLine
            y={wipLimit}
            stroke={colors.amber}
            strokeDasharray="6 3"
            ifOverflow="extendDomain"
            label={{
              value: `WIP limit ${wipLimit}`,
              fill: colors.amber,
              fontSize: 12,
              position: "insideTopLeft",
            }}
          />
        )}
        {cusumAnnotations.map((a, i) => (
          <CausalLine key={i} annotation={a} />
        ))}
        {/* Western Electric out-of-control markers: a dot at the offending
            sample, with the rule that fired as its SVG title. */}
        {signals.map((sig) => {
          const point = wipSeries[sig.index];
          if (!point) return null;
          return (
            <ReferenceDot
              key={`we-${sig.index}-${sig.rule}`}
              x={point.date}
              y={point.value}
              r={4}
              fill="var(--destructive)"
              stroke="var(--destructive)"
              ifOverflow="extendDomain"
            >
              <title>{`${sig.rule}: ${sig.description}`}</title>
            </ReferenceDot>
          );
        })}
        <Line
          {...chartMotion}
          type="monotone"
          dataKey="value"
          stroke={colors.cyan}
          strokeWidth={2}
          dot={{ r: 3, fill: colors.cyan }}
          activeDot={{ r: 5 }}
          name="WIP"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
