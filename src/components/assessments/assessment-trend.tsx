"use client";

/**
 * A check's rounds over time: one line per dimension through the lazy
 * `Chart` (Recharts loads only when it draws), from 2 rounds. It claims a
 * direction only from MIN_SAMPLE.trend (6) rounds a dimension scored in,
 * comparing its last three with its first three; below that it says "Too
 * few rounds to call a direction." With one round, `NotEnoughData` says
 * how many more to save. The summary and the table carry every number, so
 * the drawing is hidden from screen readers.
 *
 * Pass rounds already read through `roundsFor` (one tool, check and
 * audience); rounds of another check are skipped.
 */

import { Chart } from "@/components/charts/lazy-chart";
import {
  asDrawn,
  baseAxis,
  CHART_COLORS,
  chartLegend,
  chartTheme,
  valueAxis,
} from "@/components/charts/chart-theme";
import { dotMark } from "@/components/charts/mark-shapes";
import { ruledRows } from "@/components/charts/ruled-grid";
import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { changeText, scoreText } from "@/lib/assessments/format";
import { CHANGE_NOTABLE, trendOf, type TrendPoint } from "@/lib/assessments/score";
import { scaleRange } from "@/lib/assessments/bands";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound } from "@/lib/stores/workspace-types";

/** Rounds before the trend draws at all. */
export const TREND_MIN_ROUNDS = 2;
/** The chart colours that are each their own: the sixth is close to the second, the seventh to the first. */
const LINE_COLORS = 5;
/** Line `i`'s look. Past the last colour a line takes one again, dashed: no two look the same. */
export const lineLook = (i: number) => ({
  color: CHART_COLORS[i % LINE_COLORS],
  dash: i < LINE_COLORS ? undefined : "6 3",
});
/**
 * How wide line `i` is: wider for each later line that runs over it from one round
 * to the next, so that it still shows on both sides of them.
 */
export function lineWidth(points: readonly TrendPoint[], ids: readonly string[], i: number) {
  const at = (k: number, id: string) => points[k].dims[id];
  const covers = (id: string) =>
    points.some(
      (_, k) =>
        k > 0 &&
        typeof at(k, id) === "number" &&
        typeof at(k - 1, id) === "number" &&
        at(k, id) === at(k, ids[i]) &&
        at(k - 1, id) === at(k - 1, ids[i])
    );
  return 2 + 4 * ids.slice(i + 1).filter(covers).length;
}
/** Rounds at either end compared for a direction. */
const ENDS = 3;

export const TOO_FEW_FOR_DIRECTION = "Too few rounds to call a direction.";

/** "3 Nov 2026": British, read in UTC so a day never shifts. */
function dayText(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

export interface TrendDirection {
  id: string;
  label: string;
  /** Null below MIN_SAMPLE.trend scored rounds. */
  direction: "rising" | "falling" | "steady" | null;
  /** The last three rounds' mean less the first three's, from MIN_SAMPLE.trend rounds. */
  delta: number | null;
}

/** Each dimension's direction over `points`, claimed only from MIN_SAMPLE.trend scored rounds. */
export function trendDirections(
  inst: AssessmentInstrument,
  points: readonly TrendPoint[]
): TrendDirection[] {
  const { min, max } = scaleRange(inst.scale);
  const notable = CHANGE_NOTABLE * (max - min);
  return inst.dimensions.map((d) => {
    const scores = points
      .map((p) => p.dims[d.id])
      .filter((s): s is number => typeof s === "number");
    if (scores.length < MIN_SAMPLE.trend) {
      return { id: d.id, label: d.label, direction: null, delta: null };
    }
    const delta = mean(scores.slice(-ENDS)) - mean(scores.slice(0, ENDS));
    const direction =
      Math.abs(delta) >= notable - 1e-9 ? (delta > 0 ? "rising" : "falling") : "steady";
    return { id: d.id, label: d.label, direction, delta };
  });
}

/** The trend's one sentence. */
export function trendSummary(inst: AssessmentInstrument, points: readonly TrendPoint[]): string {
  const n = points.length;
  const dirs = trendDirections(inst, points).filter((d) => d.direction !== null);
  if (dirs.length === 0) return `${n} rounds so far. ${TOO_FEW_FOR_DIRECTION}`;
  const parts = dirs.map((d) =>
    d.direction === "steady"
      ? `${d.label} steady`
      : `${d.label} ${d.direction} (${changeText(d.delta as number)})`
  );
  return `Over ${n} rounds: ${parts.join(", ")}.`;
}

/** The rounds as table rows: a row per round, a column per dimension. */
export function trendTableOf(
  inst: AssessmentInstrument,
  points: readonly TrendPoint[]
): ChartTable {
  return {
    columns: ["Round", ...inst.dimensions.map((d) => d.label)],
    caption: "Each round's scores by dimension",
    rows: points.map((p) => [
      dayText(p.date),
      ...inst.dimensions.map((d) => {
        const s = p.dims[d.id];
        return typeof s === "number" ? scoreText(s) : NO_VALUE;
      }),
    ]),
  };
}

export function AssessmentTrend({
  instrument,
  rounds,
  label = "Scores over time",
  className,
}: {
  instrument: AssessmentInstrument;
  rounds: readonly AssessmentRound[];
  label?: string;
  className?: string;
}) {
  const points = trendOf(instrument, rounds);
  if (points.length < TREND_MIN_ROUNDS) {
    return (
      <NotEnoughData
        have={points.length}
        need={TREND_MIN_ROUNDS}
        unit={["round", "rounds"]}
        action="Save"
        what="it over time"
        className={className}
      />
    );
  }
  const { min, max } = scaleRange(instrument.scale);
  // "__round" can't be a dimension id (DIMENSION_ID_RE starts with a letter).
  const data = points.map((p) => ({ ...p.dims, __round: dayText(p.date) }));
  const ids = instrument.dimensions.map((d) => d.id);
  return (
    <div className={className} data-testid="assessment-trend">
      <ChartFigure
        label={label}
        summary={trendSummary(instrument, points)}
        table={trendTableOf(instrument, points)}
      >
        <Chart height={220}>
          {({
            CartesianGrid,
            Legend,
            Line,
            LineChart,
            ResponsiveContainer,
            Tooltip,
            XAxis,
            YAxis,
          }) => (
            <ResponsiveContainer width="100%" height="100%">
              {/* ChartFigure hides the plot behind its summary and table, so the
                  SVG mustn't be a tab stop. */}
              <LineChart
                data={data}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid {...ruledRows} />
                <XAxis {...baseAxis} dataKey="__round" />
                <YAxis {...valueAxis} domain={[min, max]} allowDecimals={false} />
                <Tooltip contentStyle={chartTheme.tooltipStyle} itemSorter={asDrawn} />
                <Legend {...chartLegend} />
                {instrument.dimensions.map((d, i) => (
                  <Line
                    key={d.id}
                    type="monotone"
                    dataKey={d.id}
                    name={d.label}
                    stroke={lineLook(i).color}
                    strokeWidth={lineWidth(points, ids, i)}
                    strokeDasharray={lineLook(i).dash}
                    legendType="plainline"
                    dot={dotMark(lineLook(i).color)}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          )}
        </Chart>
      </ChartFigure>
    </div>
  );
}
