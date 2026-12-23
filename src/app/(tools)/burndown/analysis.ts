/**
 * The advanced statistics on a burn: where the pace so far leads by the end
 * of the sprint, and how the pace of its first half compares with its second.
 * They read the working-day samples of the burn the page shows (the board's,
 * else the typed log's), so a weekend's flat run doesn't read as a stall, and
 * each runs only from its minimum sample (MIN_SAMPLE). Shared by Burndown and
 * Burnup. Pure.
 *
 * What is not here, and why. A trend test on points done: a running total
 * can only rise, so it always finds a trend. CUSUM on the burn: on the ten
 * working days of a sprint it can't reach its own threshold, so it always
 * said the pace had not changed.
 */

import { enoughData } from "@/lib/analytics/min-sample";
import { runningTotal } from "@/lib/analytics/next-value";
import { cell, fmt, plural, NO_VALUE, type ChartText } from "@/lib/charts/chart-text";
import type { BurnSeries } from "@/lib/sprints/burn";
import type { ForecastChartRow } from "./charts";

export type BurnPick = "remaining" | "done";

export interface BurnSample {
  day: number;
  value: number;
}

/**
 * The value at the end of each working day up to the last day read, with
 * day 0 (the starting point) always first. A log day without a reading
 * carries the one before it.
 */
export function workingSamples(burn: BurnSeries, pick: BurnPick): BurnSample[] {
  if (burn.lastDay === null) return [];
  const out: BurnSample[] = [];
  let carry: number | null = null;
  for (const d of burn.days) {
    if (d.day > burn.lastDay) break;
    const v = d[pick];
    if (typeof v === "number") carry = v;
    if (carry === null) continue;
    if (d.day === 0 || d.working) out.push({ day: d.day, value: carry });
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
  /** Working days left after the last day read: the forecast's horizon. */
  horizon: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function burnAnalysis(burn: BurnSeries, pick: BurnPick): BurnAnalysis {
  const samples = workingSamples(burn, pick);
  const values = samples.map((s) => s.value);
  const n = samples.length;
  const ahead =
    burn.lastDay === null
      ? []
      : burn.days.filter((d) => d.day > (burn.lastDay as number) && d.working).map((d) => d.day);
  const forecastReady = enoughData(n, "forecast");

  const rows: ForecastChartRow[] = [];
  if (forecastReady) {
    for (const s of samples) rows.push({ day: s.day, actual: s.value, forecast: null, band: null });
    // Points left can't go below 0. Points done don't come undone, and can't pass the scope.
    const last = values[n - 1];
    const floor = pick === "done" ? Math.min(last, burn.scopeNow) : 0;
    const cap = pick === "done" ? burn.scopeNow : Number.POSITIVE_INFINITY;
    const clamp = (v: number) => round1(Math.min(cap, Math.max(floor, v)));
    ahead.forEach((day, i) => {
      const f = runningTotal(values, i + 1);
      if (!f) return;
      rows.push({
        day,
        actual: null,
        forecast: clamp(f.value),
        band: f.low80 === null || f.high80 === null ? null : [clamp(f.low80), clamp(f.high80)],
      });
    });
  }
  return {
    samples,
    rows,
    halves: enoughData(n, "trend") ? paceHalves(values, pick) : null,
    forecastReady,
    horizon: ahead.length,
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
  if (!analysis.forecastReady) {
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
