/**
 * The Hypothesis Tracker page's reading of the list: the status filter and
 * its counts, a target in words, the rows the validation rate counts, and
 * the time to learn behind "Advanced analysis". Every number comes from
 * lib/hypotheses (the agent actions read it too) or lib/analytics; this
 * file only arranges it for the page, its export and its tests.
 */

import type {
  Hypothesis,
  HypothesisMeasuredBy,
  HypothesisStatus,
  HypothesisTarget,
  ProductMetric,
} from "@/lib/stores/workspace-types";
import { durationsFromTimeRanges, kaplanMeier, medianSurvivalTime } from "@/lib/analytics/survival";
import { enoughData } from "@/lib/analytics/min-sample";
import type { ChartTable } from "@/lib/charts/chart-text";
import {
  HYPOTHESIS_TEXT_MAX,
  HYPOTHESIS_UNIT_MAX,
  emptyHypothesisDraft,
  formatMetric,
  isResolved,
  missingFields,
  validationRate,
  type HypothesisDraft,
  type MissingField,
  type ValidationRate,
} from "@/lib/hypotheses/model";
import { isValueCheck } from "@/lib/hypotheses/value-steps";
import { isExampleId } from "@/lib/utils/example-id";

export const STATUS_LABEL: Record<HypothesisStatus, string> = {
  drafted: "Drafted",
  running: "Running",
  validated: "Validated",
  invalidated: "Invalidated",
  inconclusive: "Inconclusive",
};

/** A status as the page shows it; an unknown stored one reads as itself. */
export const statusLabel = (s: string) => STATUS_LABEL[s as HypothesisStatus] ?? s;

/** What a hand-off draft still needs, in the page's words. */
export const MISSING_LABEL: Record<MissingField, string> = {
  willDo: "what we'll do",
  successMetric: "the success metric",
};

export const missingText = (fields: readonly MissingField[]) =>
  fields.map((f) => MISSING_LABEL[f]).join(" and ");

/* ── The status filter ───────────────────────────────────────────────── */

export type StatusFilter =
  | "all"
  | "open"
  | "validated"
  | "invalidated"
  | "inconclusive"
  | "needs-detail";

/** The filter's options, in order. "Open" is drafted or running: no result yet. */
export const STATUS_FILTERS: readonly (readonly [StatusFilter, string])[] = [
  ["all", "All"],
  ["open", "Open"],
  ["validated", "Validated"],
  ["invalidated", "Invalidated"],
  ["inconclusive", "Inconclusive"],
  ["needs-detail", "Needs detail"],
];

export function matchesFilter(h: Hypothesis, filter: StatusFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "open":
      return !isResolved(h.status);
    case "needs-detail":
      return missingFields(h).length > 0;
    default:
      return h.status === filter;
  }
}

/** How many rows each option shows, for its label: "Open (3)". */
export function filterCounts(list: readonly Hypothesis[]): Record<StatusFilter, number> {
  const counts = Object.fromEntries(STATUS_FILTERS.map(([f]) => [f, 0])) as Record<
    StatusFilter,
    number
  >;
  for (const h of list) {
    for (const [f] of STATUS_FILTERS) if (matchesFilter(h, f)) counts[f] += 1;
  }
  return counts;
}

/* ── The kind filter (P2.5) ──────────────────────────────────────────── */

/** Experiments are the tests the team frames; value checks follow shipped work. */
export type KindFilter = "all" | "experiments" | "value-checks";

/** The kind filter's options, in order. */
export const KIND_FILTERS: readonly (readonly [KindFilter, string])[] = [
  ["all", "All"],
  ["experiments", "Experiments"],
  ["value-checks", "Value checks"],
];

export function matchesKind(h: Hypothesis, kind: KindFilter): boolean {
  if (kind === "all") return true;
  return kind === "value-checks" ? isValueCheck(h) : !isValueCheck(h);
}

/* ── `?metric=<id>`: a new hypothesis for a product metric ───────────── */

/** The product metric a `?metric=<id>` link names, or null. */
export function readMetricParam(search: URLSearchParams): string | null {
  const id = search.get("metric")?.trim();
  return id ? id : null;
}

const numText = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) ? String(n) : "";

/**
 * New hypothesis for a metric: measured by it, its direction and unit,
 * and its latest reading (else its baseline) as the baseline. Its target
 * is filled only when it is on the far side of that baseline (above a
 * rise's, below a fall's); otherwise the person types one.
 */
export function draftForMetric(
  m: ProductMetric,
  today: string
): { draft: HypothesisDraft; measuredBy: HypothesisMeasuredBy } {
  const readings = (Array.isArray(m.readings) ? m.readings : [])
    .filter((r) => Number.isFinite(r.value) && typeof r.date === "string" && r.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = readings.at(-1)?.value;
  const baseline = typeof latest === "number" ? latest : m.baseline;
  const direction = m.direction === "decrease" ? "decrease" : "increase";
  const beyond =
    typeof m.target === "number" &&
    Number.isFinite(m.target) &&
    (typeof baseline !== "number" ||
      (direction === "decrease" ? m.target < baseline : m.target > baseline));
  return {
    draft: {
      ...emptyHypothesisDraft(today),
      successMetric: m.name.trim().slice(0, HYPOTHESIS_TEXT_MAX),
      direction,
      unit: (m.unit ?? "").trim().slice(0, HYPOTHESIS_UNIT_MAX),
      baseline: numText(baseline),
      targetValue: beyond ? numText(m.target) : "",
    },
    measuredBy: { kind: "metric", metricId: m.id },
  };
}

/* ── Target ──────────────────────────────────────────────────────────── */

/** "at least 12% (from 10%)", "at most 3 days". */
export function targetText(t: HypothesisTarget): string {
  const bound = t.direction === "decrease" ? "at most" : "at least";
  const from =
    typeof t.baseline === "number" && Number.isFinite(t.baseline)
      ? ` (from ${formatMetric(t.baseline, t.unit)})`
      : "";
  return `${bound} ${formatMetric(t.value, t.unit)}${from}`;
}

const isNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** The ruler a target is read on: its two ends, and its lines, each a round number. */
export interface TargetScale {
  min: number;
  max: number;
  lines: { at: number; numbered: boolean }[];
}

/**
 * From where the number began (or zero) to a little past the target on its good
 * side, and as far as the result went. Numbers that can't be below zero, or a
 * share that can't be above 100%, stop there.
 */
export function targetScale(t: HypothesisTarget, actual?: number): TargetScale {
  const marks = [t.value, isNumber(t.baseline) ? t.baseline : 0];
  if (isNumber(actual)) marks.push(actual);
  const low = Math.min(...marks);
  // Everything on one number ("at most 0 bugs", none found) still needs a line to stand on.
  const high = Math.max(...marks) > low ? Math.max(...marks) : low + 4;
  const room = (high - low) * 0.2;
  const falls = t.direction === "decrease";
  let min = low - room * (falls ? 1 : 0.25);
  let max = high + room * (falls ? 0.25 : 1);
  if (low >= 0) min = Math.max(0, min);
  if (t.unit?.trim() === "%" && high <= 100) max = Math.min(100, max);

  const about = (max - min) / 6;
  const size = 10 ** Math.floor(Math.log10(about));
  const lead = [1, 2, 5].find((n) => n * size >= about) ?? 10;
  const parts = lead === 2 ? 4 : 5;
  const step = (lead * size) / parts;
  const lines: TargetScale["lines"] = [];
  for (let i = Math.ceil(min / step); i <= Math.floor(max / step); i++)
    lines.push({ at: Number((i * step).toPrecision(12)), numbered: i % parts === 0 });
  return { min, max, lines };
}

/* ── What the rate counts ────────────────────────────────────────────── */

export interface Counted {
  rows: Hypothesis[];
  /** True while only the example is on the page: the numbers are the example's. */
  example: boolean;
}

/**
 * The rows the validation rate and the time to learn count: the team's own,
 * as tool.hypothesis_tracker counts them. While the tracker holds only the
 * example, the example's rows are counted instead, so "Load an example"
 * shows a filled-in verdict.
 */
export function countedRows(list: readonly Hypothesis[]): Counted {
  const real = list.filter((h) => !isExampleId(h.id));
  if (real.length > 0 || list.length === 0) return { rows: real, example: false };
  return { rows: [...list], example: true };
}

/**
 * The rate over the counted rows. lib/hypotheses leaves example ids out by
 * default; these rows never mix the example's in with the team's own, so
 * every one of them counts.
 */
export const rateOf = (counted: Counted): ValidationRate =>
  validationRate(counted.rows, { includeExamples: true });

/** "60%", or "—" while no result is decisive (never 0%). */
export const rateText = (r: ValidationRate) =>
  r.rate === null ? "—" : `${Math.round(r.rate * 100)}%`;

/* ── Time to learn (Advanced analysis) ───────────────────────────────── */

export interface TimeToLearn {
  /** Hypotheses with a result and both days readable. */
  resolved: number;
  /** Enough results for the curve (MIN_SAMPLE.distribution). */
  enough: boolean;
  /** Median days from raised to result (Kaplan-Meier); null below the sample. */
  median: number | null;
  points: { t: number; survival: number }[];
  summary: string;
  table: ChartTable;
}

const DAYS = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/**
 * How long tests take to give a result: a Kaplan-Meier curve over the days
 * from raised to resolved, where a test still open counts as "not yet"
 * (censored at `now`). Only shown from MIN_SAMPLE.distribution results:
 * with fewer, one quick test makes the median.
 */
export function timeToLearn(rows: readonly Hypothesis[], now: Date): TimeToLearn {
  const obs = durationsFromTimeRanges(
    rows.map((h) => ({
      raisedAt: h.raisedAt,
      resolvedAt: isResolved(h.status) ? h.resolvedAt : undefined,
    })),
    now
  );
  const resolved = obs.filter((o) => o.event).length;
  const enough = enoughData(resolved, "distribution");
  const curve = enough ? kaplanMeier(obs) : [];
  const points = curve.map((p) => ({ t: p.t, survival: Math.round(p.survival * 1000) / 1000 }));
  const median = enough ? medianSurvivalTime(curve) : null;
  const table: ChartTable = {
    columns: ["After", "Still open"],
    rows: points.map((p) => [DAYS(p.t), `${Math.round(p.survival * 100)}%`]),
    caption: "Share of hypotheses still waiting for a result",
  };
  const summary = !enough
    ? ""
    : median === null
      ? `Over ${resolved} results, fewer than half of the tests have given a result yet.`
      : `Half of the tests gave a result within ${DAYS(median)} (over ${resolved} results; open ones count as still waiting).`;
  return { resolved, enough, median, points, summary, table };
}
