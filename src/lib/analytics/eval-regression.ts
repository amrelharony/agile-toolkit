/**
 * LLM evaluation regression detection.
 *
 * Two complementary checks:
 *
 *   1. Two-sample mean shift between consecutive windows of eval scores
 *      using Welch's t-statistic — flags when a model upgrade or prompt
 *      change has measurably moved accuracy. When every run in both
 *      windows scored the same (pass/fail grading, a deterministic suite)
 *      there is no spread to test against: the drop is exact, so it is
 *      reported as such (`constantRuns`, no t-stat) instead of dropped.
 *
 *   2. Per-prompt drift: for any (prompt, dataset) pair, compare the
 *      most recent score against the rolling baseline (mean - k*std)
 *      and flag if the latest run breaches the lower bound.
 *
 * A series can pool runs from several models (the LLM Eval Tracker groups
 * by prompt version and dataset), so when samples carry their model each
 * finding lists the models in each window, and `modelChangeLabel` says
 * when a drop crosses a model change.
 *
 * Both return null when there's not enough data to make a confident
 * call, which the caller renders as "more data needed."
 */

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
  /** Welch t-statistic (absolute). Higher = more confident. Null when
   *  `constantRuns`: with no spread in either window there is no t. */
  tStat: number | null;
  /** Approx. 0..1 significance, 1 = highly likely real. Null when
   *  `constantRuns`: the drop is exact, so there's nothing to estimate. */
  confidence: number | null;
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

/** How the alert and the AI prompt describe a `constantRuns` finding, in place of "t · % conf". */
export const CONSTANT_RUNS_NOTE =
  "constant scores before and after: an exact drop, no confidence figure";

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

function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) * (x - m);
  return s / (xs.length - 1);
}

/**
 * Below this a standard error is rounding left over from averaging equal
 * scores (three 0.7s leave a variance near 1e-32, three 0.75s exactly 0),
 * not spread. Scores that differ at all give a far larger one.
 */
const SE_EPSILON = 1e-12;
/** A drop smaller than this between constant windows is rounding in the means. */
const DELTA_EPSILON = 1e-9;

/**
 * Welch's t-test for unequal variances. Returns the absolute t-stat, or
 * null when both windows are constant: there is no spread to measure the
 * gap against. (Dividing by the rounding sliver used to give t≈1e15 for
 * some constants and t=0 for others, so the same kind of step was flagged
 * or missed depending on the score.)
 * We don't bother with p-value tables — the caller bins t into a
 * coarse confidence band that's good enough for UI display.
 */
function welchT(a: number[], b: number[]): number | null {
  if (a.length < 2 || b.length < 2) return 0;
  const ma = mean(a);
  const mb = mean(b);
  const va = variance(a);
  const vb = variance(b);
  const se = Math.sqrt(va / a.length + vb / b.length);
  if (se < SE_EPSILON) return null;
  return Math.abs(ma - mb) / se;
}

/** Map an absolute t-stat to a 0..1 confidence band. */
function tToConfidence(t: number): number {
  if (t < 1) return 0.05;
  if (t < 1.5) return 0.2;
  if (t < 2) return 0.5;
  if (t < 2.5) return 0.7;
  if (t < 3) return 0.85;
  if (t < 4) return 0.95;
  return 0.99;
}

export interface RegressionOptions {
  /** Min samples per side to report a finding. Default 3. */
  minSamples?: number;
  /** Window size for the "recent" side. Default 3. */
  recentWindow?: number;
  /** Confidence threshold (0..1). Default 0.7 — t≈2.5+. */
  minConfidence?: number;
}

/**
 * Find groups whose most recent N samples have a statistically
 * lower mean than the baseline (everything before the recent window).
 * Returns one finding per regressed group, sorted by largest negative
 * delta first.
 */
export function detectRegressions(
  samples: EvalSample[],
  opts: RegressionOptions = {}
): RegressionFinding[] {
  const minSamples = opts.minSamples ?? 3;
  const recentWindow = opts.recentWindow ?? 3;
  const minConfidence = opts.minConfidence ?? 0.7;

  const byGroup = new Map<string, EvalSample[]>();
  for (const s of samples) {
    const arr = byGroup.get(s.group) ?? [];
    arr.push(s);
    byGroup.set(s.group, arr);
  }

  const findings: RegressionFinding[] = [];
  for (const [group, list] of Array.from(byGroup.entries())) {
    if (list.length < minSamples * 2) continue;
    const sorted = [...list].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );
    const recent = sorted.slice(-recentWindow);
    const baseline = sorted.slice(0, sorted.length - recentWindow);
    if (baseline.length < minSamples || recent.length < minSamples) continue;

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

    const t = welchT(aScores, bScores);
    if (t === null) {
      // Both windows constant: the drop is exact, not noise, so it is
      // reported without a t-stat (unless it is only rounding in the means).
      if (delta > -DELTA_EPSILON) continue;
      findings.push({
        group,
        baselineMean,
        recentMean,
        delta,
        tStat: null,
        confidence: null,
        constantRuns: true,
        baselineN: baseline.length,
        recentN: recent.length,
        ...models,
      });
      continue;
    }
    const confidence = tToConfidence(t);
    if (confidence < minConfidence) continue;

    findings.push({
      group,
      baselineMean,
      recentMean,
      delta,
      tStat: t,
      confidence,
      baselineN: baseline.length,
      recentN: recent.length,
      ...models,
    });
  }

  findings.sort((a, b) => a.delta - b.delta); // most-negative first
  return findings;
}

/**
 * Compute the rolling-mean baseline for a single group, returning the
 * lower bound (mean - k * std) used to gate "is this run a drop?"
 * Returns null if there aren't enough samples to form a baseline.
 */
export function rollingLowerBound(scores: number[], k = 2): number | null {
  if (scores.length < 4) return null;
  const m = mean(scores);
  const v = variance(scores);
  return m - k * Math.sqrt(v);
}
