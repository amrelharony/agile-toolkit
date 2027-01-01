/**
 * The DORA Scorecard's samples: one per quarter in the workspace singleton
 * `doraScorecards` / DORA_DOC_ID, ordered by quarter, checked the same way
 * on the page and in tool.dora_scorecard (add, update), and summed up the
 * same way for both (the latest quarter, its bands, the averages). Pure,
 * and safe for the agent's server bundle.
 */

import type { DoraSample, DoraScorecard } from "@/lib/stores/workspace-types";
import { dashQuarter, isDashQuarter, quarterBounds, quarterIndex } from "@/lib/roadmap/quarters";
import { localDay } from "@/lib/sprints/series";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  DORA_BANDS,
  DORA_METRICS,
  bandRank,
  doraBand,
  formatHours,
  measurement,
  type DoraBand,
  type DoraMetric,
} from "./bands";

/** The one scorecard document (MUST match what the page and the agent read). */
export const DORA_DOC_ID = "doraScorecard:current";

/** The longest description a sample keeps. */
export const DORA_DESCRIPTION_MAX = 2000;

/**
 * Whether a row came from "Load an example" (`example-` ids, the
 * components/tool-frame/example-data rule, held to it by a test). Not
 * imported: that module is "use client", which the agent's server bundle
 * can't call into.
 */
export const isExampleSample = (s: { id?: string } | null | undefined) =>
  typeof s?.id === "string" && s.id.startsWith("example-");

/** The stored samples that are objects with a quarter, examples left out unless asked for. */
export function usableSamples(
  doc: DoraScorecard | null | undefined,
  { includeExamples = false }: { includeExamples?: boolean } = {}
): DoraSample[] {
  const raw: unknown = doc?.samples;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is DoraSample =>
      typeof s === "object" &&
      s !== null &&
      typeof (s as DoraSample).id === "string" &&
      (includeExamples || !isExampleSample(s as DoraSample))
  );
}

/**
 * Oldest quarter first. A quarter that can't be read (an agent's old free
 * text, "Q1 2026") sorts after the readable ones, by its text; two samples
 * for one quarter keep their stored order.
 */
export function sortSamples(samples: readonly DoraSample[]): DoraSample[] {
  return samples
    .map((s, i) => ({ s, i, q: quarterIndex(s.quarter) }))
    .sort((a, b) => {
      if (a.q !== b.q) {
        if (a.q === 0) return 1;
        if (b.q === 0) return -1;
        return a.q - b.q;
      }
      if (a.q === 0) {
        const t = String(a.s.quarter ?? "").localeCompare(String(b.s.quarter ?? ""));
        if (t !== 0) return t;
      }
      return a.i - b.i;
    })
    .map(({ s }) => s);
}

/** The sample for the latest quarter (not the last one added), or null. */
export function latestSample(samples: readonly DoraSample[]): DoraSample | null {
  const readable = sortSamples(samples).filter((s) => quarterIndex(s.quarter) !== 0);
  return readable[readable.length - 1] ?? null;
}

/** The sample already logged for `quarter`, other than `exceptId`. */
export function sampleFor(
  samples: readonly DoraSample[],
  quarter: string,
  exceptId?: string
): DoraSample | undefined {
  const q = quarterIndex(quarter);
  if (q === 0) return undefined;
  return samples.find((s) => s.id !== exceptId && quarterIndex(s.quarter) === q);
}

/**
 * The quarters that have a sample, in the dash form the picker lists
 * ("2026 Q3" from an older write reads as "2026-Q3"), other than `exceptId`'s.
 */
export function loggedQuarters(samples: readonly DoraSample[], exceptId?: string): Set<string> {
  const out = new Set<string>();
  for (const s of samples) {
    if (s.id === exceptId) continue;
    const q = quarterIndex(s.quarter);
    if (q !== 0) out.add(dashQuarter(q));
  }
  return out;
}

/**
 * A sample's four numbers, any of which may be missing or wrong (a draft, an
 * agent's patch); null is a metric not measured, which is valid.
 */
export type DoraNumbers = Partial<Record<DoraMetric | "reworkRate", number | null>>;

export type DoraField = DoraMetric | "reworkRate" | "quarter" | "description";

/**
 * Why a quarter can't take a new sample, or null when it can: it must be a
 * "YYYY-Qn" quarter that has started, with no sample yet (other than
 * `exceptId`, the one being edited).
 */
export function quarterError(
  quarter: string,
  samples: readonly DoraSample[],
  today: string,
  exceptId?: string
): string | null {
  if (!quarter) return "Pick a quarter.";
  if (!isDashQuarter(quarter)) return "Use a quarter like 2026-Q3.";
  const bounds = quarterBounds(quarter);
  if (bounds && bounds.start > today) return `${quarter} hasn't started yet.`;
  if (sampleFor(samples, quarter, exceptId)) return `${quarter} already has a sample.`;
  return null;
}

const NEEDS: Record<DoraMetric, string> = {
  deployFreqPerWeek: "Enter the deploys a week, 0 or more.",
  leadTimeHours: "Enter the lead time in hours, 0 or more.",
  changeFailRate: "Enter the change failure rate.",
  mttrHours: "Enter the time to restore in hours, 0 or more.",
};

/** Why a change failure rate can't go with 0 deploys: there is no deploy to fail. */
export const NO_DEPLOYS_RATE =
  "With 0 deploys there is no change failure rate: it is not measured (null).";

/**
 * Why each of the four numbers can't be saved: missing, not a number,
 * negative, or (change failure) over 100%. A rate is never clamped: 140%
 * is an error to fix, not a silent 100%. Null is a metric not measured
 * this quarter, which is saved as null (no band, a gap in the trend). A
 * change failure rate needs a deploy to fail: beside 0 deploys a week it
 * must be null, never a 0% that would band Elite.
 */
export function numberErrors(
  values: DoraNumbers
): Partial<Record<DoraMetric | "reworkRate", string>> {
  const errors: Partial<Record<DoraMetric | "reworkRate", string>> = {};
  const rework = values.reworkRate;
  // Optional: DORA added it after the scorecard's first samples were saved.
  if (rework !== undefined && rework !== null) {
    if (!Number.isFinite(rework) || rework < 0 || rework > 1) {
      errors.reworkRate = "Use a rate from 0% to 100%.";
    } else if (values.deployFreqPerWeek === 0) {
      errors.reworkRate = "With 0 deploys there is no rework rate: leave it out.";
    }
  }
  for (const m of DORA_METRICS) {
    const v = values[m];
    if (v === null) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) errors[m] = NEEDS[m];
    else if (m === "changeFailRate" && v > 1) errors[m] = "Use a rate from 0% to 100%.";
  }
  if (
    values.deployFreqPerWeek === 0 &&
    typeof values.changeFailRate === "number" &&
    !errors.changeFailRate
  ) {
    errors.changeFailRate = NO_DEPLOYS_RATE;
  }
  return errors;
}

/**
 * A sample's deployment rework rate (0..1), or null when it wasn't
 * recorded. It is shown beside the four and never banded: the scorecard's
 * bands come from the 2023 report, which didn't measure it.
 * https://dora.dev/guides/dora-metrics/
 */
export const reworkRateOf = (s: Pick<DoraSample, "reworkRate" | "deployFreqPerWeek">) =>
  typeof s.reworkRate === "number" &&
  s.reworkRate >= 0 &&
  s.reworkRate <= 1 &&
  s.deployFreqPerWeek !== 0
    ? s.reworkRate
    : null;

/** Its name everywhere, and its value as the scorecard shows it. */
export const REWORK_LABEL = "Deployment rework rate";
export const reworkText = (rate: number | null): string =>
  rate === null ? "—" : `${measurement(rate * 100)}%`;

/** How a sample falls short of its whole quarter (see `sampleCoverage`). */
export type SampleCoverage = "running" | "early";

/**
 * Whether a sample covers only part of its quarter: "running" while the
 * quarter is still on (its numbers are the weeks so far), "early" once it
 * has ended if the sample was last saved before that (`updatedAt`, stamped
 * on every save), null when it covers the whole quarter or can't tell (an
 * older sample without a stamp).
 */
export function sampleCoverage(
  s: Pick<DoraSample, "quarter" | "updatedAt">,
  today: string
): SampleCoverage | null {
  const bounds = quarterBounds(s.quarter);
  if (!bounds || today < bounds.start) return null;
  if (today <= bounds.end) return "running";
  const saved = localDay(s.updatedAt);
  return saved !== null && saved <= bounds.end ? "early" : null;
}

/**
 * A sample's `metric` as the scorecard reads it: the stored number, or null
 * when it wasn't measured (stored as null, or missing or not a number in an
 * older or hand-edited row). A change failure rate beside 0 deploys a week
 * is null too: with no deploy there is no rate, whatever an older sample
 * holds (the old form made one be typed, and 0% banded Elite). The page,
 * its exports, the AI prompt and tool.dora_scorecard all read a sample's
 * numbers through this.
 */
export function measuredValue(
  s: Partial<Pick<DoraSample, DoraMetric>>,
  metric: DoraMetric
): number | null {
  const v = s[metric];
  if (metric === "changeFailRate" && s.deployFreqPerWeek === 0) return null;
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
}

/** A sample's numbers with the counts a filled one keeps. */
type CountedSample = Partial<Pick<DoraSample, DoraMetric | "derivedFrom">>;

const countOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** How many of the releases behind a filled change failure rate failed; null for a typed rate. */
export function failureCount(s: CountedSample): { failed: number; releases: number } | null {
  const releases = countOf(s.derivedFrom?.releases);
  if (releases === 0 || measuredValue(s, "changeFailRate") === null) return null;
  const failed = countOf(s.derivedFrom?.rolledBack) + countOf(s.derivedFrom?.fixed);
  return { failed: Math.min(failed, releases), releases };
}

/**
 * How one failure more or fewer would move a change failure rate by more
 * than one band ("one more would make it Low"), or null when neither does.
 */
function failureSwing(c: { failed: number; releases: number }): string | null {
  const band = (failed: number) => doraBand("changeFailRate", failed / c.releases) ?? "Low";
  const at = bandRank(band(c.failed));
  const far = (failed: number) =>
    failed >= 0 && failed <= c.releases && Math.abs(bandRank(band(failed)) - at) > 1;
  if (far(c.failed + 1)) return `one more would make it ${band(c.failed + 1)}`;
  return far(c.failed - 1) ? `one fewer would make it ${band(c.failed - 1)}` : null;
}

/** Why a filled change failure rate has no band; null when it has one, or is typed. */
export function failureSwingOf(s: CountedSample): string | null {
  const c = failureCount(s);
  return c && failureSwing(c);
}

/**
 * Whether too little is behind a filled number to give it a band.
 *
 * Change failure rate: one failure more or fewer would move the band by more
 * than one step. With 6 releases a quarter, none failed read Elite and one
 * read Low, so the band showed chance. It asks how far one failure moves the
 * band and not for a number of releases, which would hide real trouble: 3 of
 * 6 is Low whichever way the next one goes.
 *
 * Time to restore: fewer incidents than an average needs. One or two say how
 * long those took, not how long the team usually takes.
 */
export function tooFewToBand(s: CountedSample, metric: DoraMetric): boolean {
  if (metric === "mttrHours") {
    const incidents = countOf(s.derivedFrom?.incidents);
    return incidents > 0 && incidents < MIN_SAMPLE.average;
  }
  return metric === "changeFailRate" && failureSwingOf(s) !== null;
}

/**
 * Whether a filled time to restore is an average over incidents of every
 * severity: a fill from before it was the median of SEV-1 and SEV-2, which
 * kept no longest one. The two don't compare: one long incident moves an
 * average by hours and the median not at all, and a SEV-4 left for the next
 * sprint makes the average days.
 */
export function restoreIsAverage(s: CountedSample): boolean {
  return (
    countOf(s.derivedFrom?.incidents) > 0 &&
    !Number.isFinite(s.derivedFrom?.longestRestoreHours) &&
    measuredValue(s, "mttrHours") !== null
  );
}

/**
 * What stands behind a filled number, beside its value: "4 of 16 releases
 * failed", "1 of 13 releases failed: no band, as one more would make it
 * Low", "the longest took 3 days". Null when there is nothing to add (a
 * typed number).
 */
export function metricDetail(s: CountedSample, metric: DoraMetric): string | null {
  const few = tooFewToBand(s, metric);
  if (metric === "changeFailRate") {
    const c = failureCount(s);
    if (!c) return null;
    const count = `${c.failed} of ${c.releases} release${c.releases === 1 ? "" : "s"} failed`;
    return few ? `${count}: no band, as ${failureSwing(c)}` : count;
  }
  if (metric !== "mttrHours") return null;
  const incidents = countOf(s.derivedFrom?.incidents);
  if (few) return `${incidents} incident${incidents === 1 ? "" : "s"}: too few for a band`;
  if (restoreIsAverage(s)) {
    return `an average of ${incidents} incidents of any severity: refill it from your data for the median of SEV-1 and SEV-2`;
  }
  const longest = countOf(s.derivedFrom?.longestRestoreHours);
  return incidents > 0 && longest > (measuredValue(s, metric) ?? Infinity)
    ? `the longest took ${formatHours(longest)}`
    : null;
}

/** Each metric's band for a sample: null for one not measured, or with too little behind it. */
export function sampleBands(s: CountedSample): Record<DoraMetric, DoraBand | null> {
  const out = {} as Record<DoraMetric, DoraBand | null>;
  for (const m of DORA_METRICS) {
    out[m] = tooFewToBand(s, m) ? null : doraBand(m, measuredValue(s, m));
  }
  return out;
}

/**
 * The weakest metrics of a sample: those in its worst band, in the
 * scorecard's order. Empty when no metric has a band.
 */
export function weakestMetrics(s: Pick<DoraSample, DoraMetric | "derivedFrom">): {
  metrics: DoraMetric[];
  band: DoraBand | null;
} {
  const bands = sampleBands(s);
  let worst = -1;
  for (const m of DORA_METRICS) {
    const b = bands[m];
    if (b) worst = Math.max(worst, bandRank(b));
  }
  if (worst < 0) return { metrics: [], band: null };
  const metrics = DORA_METRICS.filter((m) => bands[m] !== null && bandRank(bands[m]!) === worst);
  return { metrics, band: bands[metrics[0]] };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The rework rate over the quarters that recorded it; null when none did. */
function averageRework(samples: readonly DoraSample[]): number | null {
  const xs = samples.map(reworkRateOf).filter((v): v is number => v !== null);
  return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

/**
 * The scorecard as tool.dora_scorecard.list_state reports it: the samples
 * by quarter, the latest quarter's sample and bands, the averages (over the
 * quarters that measured each metric; null with none), and whose bands
 * they are.
 */
export function scorecardSummary(doc: DoraScorecard | null | undefined) {
  const all = usableSamples(doc, { includeExamples: true });
  const samples = sortSamples(all.filter((s) => !isExampleSample(s)));
  const latest = latestSample(samples);
  const avg = (m: DoraMetric) => {
    const xs = samples.map((s) => measuredValue(s, m)).filter((v): v is number => v !== null);
    return xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
  };
  return {
    exists: doc !== null && doc !== undefined,
    total: samples.length,
    latest,
    averages: {
      deployFreqPerWeek: avg("deployFreqPerWeek"),
      leadTimeHours: avg("leadTimeHours"),
      changeFailRate: avg("changeFailRate"),
      mttrHours: avg("mttrHours"),
      reworkRate: averageRework(samples),
    },
    bands: latest ? sampleBands(latest) : null,
    bandsSource: {
      report: DORA_BANDS.report,
      publisher: DORA_BANDS.publisher,
      year: DORA_BANDS.year,
      note: DORA_BANDS.note,
    },
    samples,
    examplesLeftOut: all.length - samples.length,
  };
}
