/**
 * LLM evaluation regression detection: are a series' last three runs lower
 * than the ones before by more than its runs differ anyway?
 *
 * The test is a t-test on the run-to-run spread, taken as the larger of the
 * two windows pooled and the recent window alone (three calm runs after a
 * calm history can't make one bad run look certain). It asks for one chance
 * in a hundred, because the page looks again after every run. The bands it
 * replaced called t = 3 "95% conf", which with three runs can be nearer 90%, and
 * flagged from t = 2: over 1,500 simulated histories of a prompt that never
 * changed, 49% had been flagged at least once by their 20th run. Now it is
 * 11%, and a real drop of 10 points (runs 3 points apart) is still caught in
 * 87% of ten-run series.
 *
 * When every run in both windows scored the same (pass/fail grading, a
 * deterministic suite) there is no spread to test against: the drop is
 * exact, so it is reported as such (`constantRuns`) instead of dropped.
 *
 * A series can pool runs from several models (the LLM Eval Tracker groups
 * by prompt version and dataset), so when samples carry their model each
 * finding lists the models in each window, and `modelChangeLabel` says
 * when a drop crosses a model change.
 *
 * It reads one question set asked again and again. Whether a prompt is better
 * on questions like these is lib/evals/compare.ts.
 */

import type { LLMEval } from "@/lib/stores/workspace-types";
import { studentTCdf, studentTQuantile } from "./distributions";

export interface EvalSample {
  /** Identifier you want to group by, e.g. `${prompt}|${dataset}`. */
  group: string;
  /** 0..1 metric — accuracy, faithfulness, relevance, etc. */
  score: number;
  recordedAt: string; // ISO timestamp
  /** The model that produced the run. Not part of the group: it only
   *  labels the finding, so a drop across a model change says so. */
  model?: string;
}

export interface RegressionFinding {
  group: string;
  baselineMean: number;
  recentMean: number;
  /** delta in the metric units (recent - baseline). Negative is bad. */
  delta: number;
  /**
   * The 90% range of the change, in the metric's units. Null when
   * `constantRuns`: the drop is exact, so there's nothing to estimate.
   */
  range: { low: number; high: number } | null;
  /** The chance of a drop this size when nothing changed. Null when `constantRuns`. */
  pValue: number | null;
  /** Every baseline run scored the same, and so did every recent run. */
  constantRuns?: boolean;
  baselineN: number;
  recentN: number;
  /** The models in the baseline window, each once, in the order they first
   *  ran. Absent when no sample in the series carries a model. */
  baselineModels?: string[];
  /** The models in the recent window, as `baselineModels`. */
  recentModels?: string[];
}

/**
 * What a series is, for the alert and the AI prompt. The LLM Eval Tracker
 * groups by `${promptVersion}|${dataset}` on purpose, so runs from different
 * models under one prompt version are one series.
 */
export const SERIES_BOUNDARY_NOTE =
  "Each series is a prompt version and dataset, not a model: runs from every model logged under it are compared together.";

/** How the alert and the AI prompt describe a `constantRuns` finding, in place of the likely range. */
export const CONSTANT_RUNS_NOTE = "constant scores before and after: an exact drop";

/** "Δ -6.0 pts · likely -9.8 to -2.2" for the alert and the AI prompt. */
export function dropText(f: Pick<RegressionFinding, "delta" | "range">): string {
  const change = `Δ ${(f.delta * 100).toFixed(1)} pts`;
  if (!f.range) return `${change} · ${CONSTANT_RUNS_NOTE}`;
  const points = (v: number) => (v * 100).toFixed(1);
  return `${change} · likely ${points(f.range.low)} to ${points(f.range.high)}`;
}

/** Models named per window in `modelChangeLabel`; the rest are counted. */
const MAX_MODELS_SHOWN = 3;

function listModels(models: string[], formatName: (name: string) => string): string {
  const shown = models.slice(-MAX_MODELS_SHOWN).map(formatName).join(", ");
  const hidden = models.length - Math.min(models.length, MAX_MODELS_SHOWN);
  return hidden > 0 ? `(+${hidden} earlier) ${shown}` : shown;
}

/**
 * "model change: Violet-A → Violet-B" when the recent window's models are
 * not the baseline's, for the alert and the AI prompt; null when they are
 * the same (one model sliding) or a window has no model. `formatName` lets
 * the prompt sanitise each name. At most three models are named per window,
 * the latest; earlier ones are counted.
 */
export function modelChangeLabel(
  f: Pick<RegressionFinding, "baselineModels" | "recentModels">,
  formatName: (name: string) => string = (name) => name
): string | null {
  const before = f.baselineModels ?? [];
  const after = f.recentModels ?? [];
  if (before.length === 0 || after.length === 0) return null;
  // Each list holds a model once, so equal length + containment = same set.
  if (before.length === after.length && before.every((m) => after.includes(m))) return null;
  return `model change: ${listModels(before, formatName)} → ${listModels(after, formatName)}`;
}

/** The window's models, each once, in the order they first ran. */
function distinctModels(runs: EvalSample[]): string[] {
  const out: string[] = [];
  for (const s of runs) {
    const m = typeof s.model === "string" ? s.model.trim() : "";
    if (m && !out.includes(m)) out.push(m);
  }
  return out;
}

function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

/** Sum of squared distances from the mean. */
function squares(xs: number[]): number {
  const m = mean(xs);
  return xs.reduce((sum, x) => sum + (x - m) * (x - m), 0);
}

/**
 * Below this a standard error is rounding left over from averaging equal
 * scores (three 0.7s leave a variance near 1e-32, three 0.75s exactly 0),
 * not spread. Scores that differ at all give a far larger one.
 */
const SE_EPSILON = 1e-12;
/** A drop smaller than this between constant windows is rounding in the means. */
const DELTA_EPSILON = 1e-9;

/** Runs in each window. */
const WINDOW = 3;
/** Runs a series needs before its last ones are checked. */
export const REGRESSION_MIN_RUNS = WINDOW * 2;
/** The chance of a false alarm accepted at each look. */
const MAX_P = 0.01;

/** The standard error of (recent − baseline); 0 when neither window varies. */
function changeError(baseline: number[], recent: number[]): number {
  const recentSquares = squares(recent);
  const pooled = (squares(baseline) + recentSquares) / (baseline.length + recent.length - 2);
  const spread = Math.max(pooled, recentSquares / (recent.length - 1));
  return Math.sqrt(spread * (1 / baseline.length + 1 / recent.length));
}

// Quote ambiguous components so that a literal "|" cannot move between
// the two fields. Reserve the unquoted label for a missing version.
function groupField(value: string): string {
  return /[|"\\]/.test(value) || value === "No version" ? JSON.stringify(value) : value;
}

/** What the LLM Eval Tracker's runs are compared as: one series per prompt version and dataset. */
export function evalSamples(evals: readonly LLMEval[]): EvalSample[] {
  return evals.map((e) => ({
    group: `${e.promptVersion ? groupField(e.promptVersion) : "No version"}|${groupField(e.dataset)}`,
    score: e.score,
    recordedAt: e.recordedAt,
    model: e.model,
  }));
}

/** Series with enough runs to be checked, so that "no regressions" can mean it. */
export function checkedSeries(samples: readonly EvalSample[]): number {
  const runs = new Map<string, number>();
  for (const s of samples) runs.set(s.group, (runs.get(s.group) ?? 0) + 1);
  return Array.from(runs.values()).filter((n) => n >= REGRESSION_MIN_RUNS).length;
}

/**
 * Find groups whose last three samples have a lower mean than the baseline
 * (everything before them) by more than run-to-run noise explains.
 * Returns one finding per regressed group, sorted by largest negative
 * delta first.
 */
export function detectRegressions(samples: readonly EvalSample[]): RegressionFinding[] {
  const byGroup = new Map<string, EvalSample[]>();
  for (const s of samples) {
    const arr = byGroup.get(s.group) ?? [];
    arr.push(s);
    byGroup.set(s.group, arr);
  }

  const findings: RegressionFinding[] = [];
  for (const [group, list] of Array.from(byGroup.entries())) {
    if (list.length < REGRESSION_MIN_RUNS) continue;
    const sorted = [...list].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    const recent = sorted.slice(-WINDOW);
    const baseline = sorted.slice(0, sorted.length - WINDOW);

    const aScores = baseline.map((s) => s.score);
    const bScores = recent.map((s) => s.score);
    const baselineMean = mean(aScores);
    const recentMean = mean(bScores);
    const delta = recentMean - baselineMean;
    if (delta >= 0) continue; // only report regressions

    const baselineModels = distinctModels(baseline);
    const recentModels = distinctModels(recent);
    const models =
      baselineModels.length > 0 || recentModels.length > 0 ? { baselineModels, recentModels } : {};

    const error = changeError(aScores, bScores);
    if (error < SE_EPSILON) {
      // Both windows constant: the drop is exact, not noise, so it is
      // reported without a range (unless it is only rounding in the means).
      if (delta > -DELTA_EPSILON) continue;
      findings.push({
        group,
        baselineMean,
        recentMean,
        delta,
        range: null,
        pValue: null,
        constantRuns: true,
        baselineN: baseline.length,
        recentN: recent.length,
        ...models,
      });
      continue;
    }
    const df = sorted.length - 2;
    const pValue = studentTCdf(delta / error, df);
    if (pValue > MAX_P) continue;
    const half = studentTQuantile(0.95, df) * error;

    // A score is at least 0, so no drop is more than all of the baseline.
    findings.push({
      group,
      baselineMean,
      recentMean,
      delta,
      range: { low: Math.max(-baselineMean, delta - half), high: delta + half },
      pValue,
      baselineN: baseline.length,
      recentN: recent.length,
      ...models,
    });
  }

  findings.sort((a, b) => a.delta - b.delta); // most-negative first
  return findings;
}
