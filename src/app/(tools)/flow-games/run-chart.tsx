"use client";

import { useId } from "react";
import { Chart } from "@/components/charts/lazy-chart";
import { CHART_COLORS, chartTheme } from "@/components/charts/chart-theme";
import { ChartFigure } from "@/components/shared/chart-card";
import { chartTable, type RunChart } from "@/lib/flow-games/model";

const axis = { fill: chartTheme.axisColor, fontSize: 12 };

/** About how wide one character of the 12 px axis text is. */
const CHAR_PX = 6.5;
/** Room kept clear between two groups' labels, so "Round 1" and "Round 2" never touch. */
const LABEL_GAP_PX = 10;

/** Words into lines of at most `max` characters; a longer word keeps a line of its own. */
export function wrapLabel(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A group's name, as much as its width holds in three lines: all of it, else
 * "Round 2" of "Round 2: one at a time", else its number. A phone gives each
 * of ten rounds some 25 px, and whole names ran into each other and the legend.
 */
export function groupLabel(text: string, max: number): string[] {
  for (const t of [text, text.split(":")[0]]) {
    const lines = wrapLabel(t, max);
    if (lines.length <= 3 && lines.every((l) => l.length <= max)) return lines;
  }
  return [/\d+/.exec(text)?.[0] ?? text];
}

interface TickProps {
  x?: number | string;
  y?: number | string;
  /** The axis's width: the groups share it. */
  width?: number | string;
  visibleTicksCount?: number;
  payload?: { value?: unknown };
}

/**
 * A group's name under its bars, wrapped to the group's width: Recharts
 * drops a label it thinks will overlap, so on a phone the first group
 * ("Batches of 20") lost its name.
 */
function WrapTick({ x = 0, y = 0, width = 0, visibleTicksCount = 1, payload }: TickProps) {
  const cx = Number(x);
  const band = Number(width) / Math.max(1, visibleTicksCount);
  const max =
    band > 0 ? Math.max(1, Math.floor((band - LABEL_GAP_PX) / CHAR_PX)) : Number.POSITIVE_INFINITY;
  return (
    <text x={cx} y={Number(y)} textAnchor="middle" fill={axis.fill} fontSize={axis.fontSize}>
      {groupLabel(String(payload?.value ?? ""), max).map((line, i) => (
        <tspan key={i} x={cx} dy={i === 0 ? "0.71em" : "1.2em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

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
                <XAxis
                  dataKey="name"
                  tick={(props: TickProps) => <WrapTick {...props} />}
                  interval={0}
                  height={44}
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
