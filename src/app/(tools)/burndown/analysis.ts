/**
 * The advanced statistics on a burn: where the pace so far leads by the end
 * of the sprint, and how the pace of its first half compares with its second.
 * They read the working-day samples of the burn the page shows (the board's,
 * else the typed log's), so a weekend's flat run doesn't read as a stall, and
 * each runs only from its minimum sample (MIN_SAMPLE). Shared by Burndown and
 * Burnup. Pure.
 *
 * They read the same whole days as the headline (lib/sprints/burn
 * trendPoints), and there is no forecast where it names no finish. With
 * today's morning taken for a day without progress, the headline finished on
 * the last day and the forecast below it left 4.5 points; for a sprint
 * stalled for six days it still named a range. They read the same pace too
 * (paceLeft): points added on one day are more to do, not a day that went
 * backwards and widened the range.
 *
 * What is not here, and why. A trend test on points done: a running total
 * can only rise, so it always finds a trend. CUSUM on the burn: on the ten
 * working days of a sprint it can't reach its own threshold, so it always
 * said the pace had not changed.
 */

import { enoughData } from "@/lib/analytics/min-sample";
import { runningTotal } from "@/lib/analytics/next-value";
import { cell, fmt, plural, NO_VALUE, type ChartText } from "@/lib/charts/chart-text";
import {
  paceFromPlan,
  paceLeft,
  type BurnDay,
  type BurnSeries,
  type BurnStatus,
} from "@/lib/sprints/burn";
import { doneForPace, noProjectionWords } from "@/lib/sprints/metrics";
import type { ForecastChartRow } from "./charts";

export type BurnPick = "remaining" | "done";

export interface BurnSample {
  day: number;
  value: number;
}

/** Today while the sprint runs off the board: it isn't over, so it is no day's result yet. */
const unfinishedDay = (burn: BurnSeries) =>
  burn.source === "stories" && burn.phase === "running" ? burn.todayDay : null;

/**
 * The value `read` gives for the end of each working day that is over, up to
 * the last day read, with day 0 first: the plan, while nobody logged it and
 * the pace starts from it. A log day without a reading carries the one
 * before it. For a pace (`daysOff`), what a day off changed counts with the
 * working day before it, as in the headline's: on a Monday the forecast
 * started from Friday, whatever was done on Saturday.
 */
function workingSamples(
  burn: BurnSeries,
  read: (d: BurnDay) => number | null,
  daysOff = false
): BurnSample[] {
  if (burn.lastDay === null) return [];
  const today = unfinishedDay(burn);
  const planned = paceFromPlan(burn);
  const out: BurnSample[] = [];
  let carry: number | null = null;
  for (const d of burn.days) {
    if (d.day > burn.lastDay || d.day === today) break;
    if (d.from === "plan" && !planned) continue;
    carry = read(d) ?? carry;
    if (carry === null) continue;
    if (d.day === 0 || d.working) out.push({ day: d.day, value: carry });
    else if (daysOff && out.length > 0) out[out.length - 1].value = carry;
  }
  return out;
}

/** Points a working day over each half of the days sampled. */
export interface PaceHalves {
  first: number;
  second: number;
  /** Working days in each half; the middle day of an odd count is in the second. */
  firstDays: number;
  secondDays: number;
}

export interface BurnAnalysis {
  /** Working days sampled. */
  samples: BurnSample[];
  /** The forecast's rows (samples, then the working days still to come); empty below the minimum. */
  rows: ForecastChartRow[];
  /** Only from MIN_SAMPLE.trend samples. */
  halves: PaceHalves | null;
  forecastReady: boolean;
  /** Working days still to come after the last sample: the forecast's horizon. */
  horizon: number;
  /** Why there is no forecast though there are samples enough, as the headline says it. */
  quiet: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function burnAnalysis(
  burn: BurnSeries,
  pick: BurnPick,
  status?: Pick<BurnStatus, "noProjection" | "settled">
): BurnAnalysis {
  const samples = workingSamples(burn, (d) => d[pick]);
  const paced = (read: (d: BurnDay) => number | null) =>
    workingSamples(burn, read, true).map((s) => s.value);
  const left = paced((d) => paceLeft(burn, d, pick));
  // What came off is what was done or cut, whatever was added meanwhile.
  const pace = pick === "done" ? paced(doneForPace) : left;
  const n = samples.length;
  const lastDay = n > 0 ? samples[n - 1].day : -1;
  const ahead =
    burn.lastDay === null || status?.settled
      ? []
      : burn.days.filter((d) => d.day > lastDay && d.working).map((d) => d.day);
  const enough = enoughData(n, "forecast");
  // With no scope, no day is named for the points done to meet it either.
  const why = status?.noProjection
    ? noProjectionWords(status.noProjection).clause
    : pick === "done" && burn.scopeNow <= 0
      ? "there's no trend to project from yet"
      : null;
  const quiet = enough ? why : null;
  const forecastReady = enough && quiet === null;

  const rows: ForecastChartRow[] = [];
  if (forecastReady) {
    for (const s of samples) rows.push({ day: s.day, actual: s.value, forecast: null, band: null });
    // Points left can't go below 0. Points done don't come undone, and can't pass the scope.
    const last = paced((d) => d[pick])[n - 1];
    const floor = pick === "done" ? Math.min(last, burn.scopeNow) : 0;
    const cap = pick === "done" ? burn.scopeNow : Number.POSITIVE_INFINITY;
    // What is left then, or done of today's scope.
    const at = (v: number) =>
      round1(Math.min(cap, Math.max(floor, pick === "done" ? burn.scopeNow - v : v)));
    ahead.forEach((day, i) => {
      const f = runningTotal(left, i + 1);
      if (!f) return;
      const band = f.low80 === null || f.high80 === null ? null : [at(f.low80), at(f.high80)];
      rows.push({
        day,
        actual: null,
        forecast: at(f.value),
        band: band && [Math.min(...band), Math.max(...band)],
      });
    });
  }
  return {
    samples,
    rows,
    halves: enoughData(n, "trend") ? paceHalves(pace, pick) : null,
    forecastReady,
    horizon: ahead.length,
    quiet,
  };
}

function paceHalves(values: readonly number[], pick: BurnPick): PaceHalves {
  const days = values.length - 1;
  const firstDays = Math.floor(days / 2);
  const secondDays = days - firstDays;
  const sign = pick === "remaining" ? -1 : 1;
  return {
    first: (sign * (values[firstDays] - values[0])) / firstDays,
    second: (sign * (values[days] - values[firstDays])) / secondDays,
    firstDays,
    secondDays,
  };
}

/** The two halves in a sentence. */
export function paceSentence(h: PaceHalves, pick: BurnPick): string {
  const verb = pick === "remaining" ? "came off" : "were done";
  const first = `${fmt(round1(h.first))} points a day ${verb} over the first ${plural(h.firstDays, "working day")}`;
  return `${first}, and ${fmt(round1(h.second))} a day over the ${h.secondDays} since.`;
}

/** The forecast chart in words: where it ends, and the rows as a table. */
export function forecastText(analysis: BurnAnalysis, pick: BurnPick): ChartText {
  const what = pick === "remaining" ? "points left" : "points done";
  const last = analysis.rows[analysis.rows.length - 1];
  let summary: string;
  if (analysis.quiet) {
    summary = `No forecast: ${analysis.quiet}.`;
  } else if (!analysis.forecastReady) {
    summary = `Not enough working days for a forecast yet.`;
  } else if (analysis.horizon === 0 || !last || last.forecast === null) {
    summary = `No working days left to forecast; ${plural(analysis.samples.length, "working day")} sampled.`;
  } else {
    const band = last.band ? ` (80% range ${fmt(last.band[0])}–${fmt(last.band[1])})` : "";
    summary = `At the pace of ${plural(analysis.samples.length - 1, "working day")}: about ${fmt(
      last.forecast
    )} ${what} on day ${last.day}${band}.`;
  }
  return {
    summary,
    table: {
      caption: `Forecast of the ${what} by sprint day`,
      columns: [
        "Day",
        pick === "remaining" ? "Points left" : "Points done",
        "Forecast",
        "80% range",
      ],
      rows: analysis.rows.map((r) => [
        r.day,
        cell(r.actual),
        cell(r.forecast),
        r.band ? `${fmt(r.band[0])}–${fmt(r.band[1])}` : NO_VALUE,
      ]),
    },
  };
}
