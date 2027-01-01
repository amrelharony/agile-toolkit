/**
 * Is one prompt version (or model) really better than another on a dataset?
 *
 * An eval score is the average of the test cases someone happened to pick, so
 * it comes with a margin: 84% on 50 cases could be 74% or 91% on cases like
 * them. The rules are Evan Miller's, "Adding Error Bars to Evals" (Anthropic,
 * 4 Nov 2024, https://arxiv.org/abs/2411.00640): report the standard error
 * beside the score, add the two versions' variances to compare them, and when
 * both answered the same cases, compare case by case, which needs far fewer.
 * MLflow does the last with McNemar's test for right-or-wrong scores
 * (8 Dec 2026, https://mlflow.org/articles/ab-testing-prompts/); so does
 * `compareCaseByCase`.
 *
 * A case's score lies between 0 and 1, so the share formula p(1 − p) is the
 * most its variance can be: graded scores (0.7 on a case) get a margin that is
 * too wide, never too narrow. Running the same cases again doesn't shrink it.
 * Small-sample corrections and the 90% level are the NPS page's
 * (lib/nps/margin.ts).
 *
 * Without the number of cases, three runs or more still show whether a gap is
 * larger than the runs' own wobble, on those cases only.
 *
 * Pure; server-safe.
 */

import { studentTQuantile } from "@/lib/analytics/distributions";
import { averageScore, runSizes } from "@/lib/evals/runs";
import type { LLMEval } from "@/lib/stores/workspace-types";

const Z90 = 1.645;
/** The z for an 80% chance to see a gap that is there. */
const Z_POWER = 0.842;
/** Runs a version needs before their spread says something. */
const MIN_RUNS = 3;
/** Test cases one run can claim. */
export const EVAL_CASES_MAX = 1_000_000;

/** A whole number of test cases, or undefined for anything else. */
export function validCases(v: unknown): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= EVAL_CASES_MAX
    ? v
    : undefined;
}

export interface EvalRange {
  low: number;
  high: number;
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The 90% range of a score on this many cases (Agresti-Coull); null without them. */
export function scoreRange(score: number, cases: number | undefined): EvalRange | null {
  if (cases === undefined) return null;
  const n = cases + Z90 * Z90;
  const p = (clamp(score) * cases + (Z90 * Z90) / 2) / n;
  const half = Z90 * Math.sqrt((p * (1 - p)) / n);
  return { low: clamp(p - half), high: clamp(p + half) };
}

/** Every run of one prompt version on one model, on one dataset. */
export interface EvalEntry {
  key: string;
  /** "v3 · Violet-A", for the page and the verdict. */
  label: string;
  promptVersion: string | null;
  model: string;
  runs: number;
  /** The mean of its runs, each weighed by the share of the dataset it covers. */
  score: number;
  /** Test cases behind a run: the latest run that says. */
  cases: number | undefined;
  range: EvalRange | null;
  lastRunAt: string;
  /** The specific run for binary paired comparisons, distinct from a mean. */
  pairedRun?: { score: number; cases: number | undefined };
  /** The runs' own variance; null under MIN_RUNS. */
  runVariance: number | null;
}

const time = (iso: string) => new Date(iso).getTime() || 0;

/**
 * The dataset's versions, the one that ran last first. A version with a full
 * run goes by its full runs: three answers graded by hand after one of 200
 * cases turned "80%, likely 75 to 84%" into "40%, likely 11 to 79%".
 */
export function evalEntries(evals: readonly LLMEval[], dataset: string): EvalEntry[] {
  const log = evals.filter((e) => e.dataset === dataset && Number.isFinite(e.score));
  const sizeOf = runSizes(log);
  const groups = new Map<string, LLMEval[]>();
  for (const e of log) {
    const key = JSON.stringify([e.promptVersion ?? null, e.model]);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }
  return Array.from(groups, ([key, list]): EvalEntry => {
    const full = list.filter((r) => sizeOf(r).full);
    const runs = [...(full.length > 0 ? full : list)].sort(
      (a, b) => time(b.recordedAt) - time(a.recordedAt)
    );
    const { promptVersion, model, recordedAt } = runs[0];
    const score = averageScore(runs, log) ?? 0;
    const cases = runs.map((r) => validCases(r.cases)).find((c) => c !== undefined);
    return {
      key,
      label: `${promptVersion ?? "No version"} · ${model}`,
      promptVersion: promptVersion ?? null,
      model,
      runs: runs.length,
      score,
      cases,
      range: scoreRange(score, cases),
      lastRunAt: recordedAt,
      ...(runs.length > 1
        ? { pairedRun: { score: runs[0].score, cases: validCases(runs[0].cases) } }
        : {}),
      runVariance:
        runs.length < MIN_RUNS
          ? null
          : runs.reduce((sum, r) => sum + (r.score - score) ** 2, 0) / (runs.length - 1),
    };
  }).sort((a, b) => time(b.lastRunAt) - time(a.lastRunAt));
}

export interface EvalComparison {
  /** `to` minus `from`. */
  difference: number;
  /** The 90% range of the difference. */
  range: EvalRange;
  /** Whether that range leaves out zero. */
  clear: boolean;
  /**
   * "cases": holds for other questions like these. "runs": only that the gap
   * is larger than the runs' wobble, on these questions.
   */
  basis: "cases" | "runs";
  /** Cases each version would need for a gap this size to show; null when clear, level or by runs. */
  casesNeeded: number | null;
}

/** Agresti and Caffo's comparison: one more right and one more wrong answer in each. */
function adjusted(score: number, cases: number): { p: number; variance: number } {
  const n = cases + 2;
  const p = (clamp(score) * cases + 1) / n;
  return { p, variance: (p * (1 - p)) / n };
}

/** Half the width of the range the runs' own spread gives; null without runs enough. */
function runHalf(from: EvalEntry, to: EvalEntry): number | null {
  if (from.runVariance === null || to.runVariance === null) return null;
  const df = from.runs + to.runs - 2;
  const pooled = (from.runVariance * (from.runs - 1) + to.runVariance * (to.runs - 1)) / df;
  return studentTQuantile(0.95, df) * Math.sqrt(pooled * (1 / from.runs + 1 / to.runs));
}

/** Two significant digits, up: "about 1,200 cases". */
function roundUp(n: number): number {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return Math.ceil(n / step) * step;
}

/** Null when neither the cases nor the runs say how far a score can be off. */
export function compareEntries(from: EvalEntry, to: EvalEntry): EvalComparison | null {
  const difference = to.score - from.score;
  const byRuns = runHalf(from, to);
  let half = byRuns;
  let middle = difference;
  const basis = from.cases !== undefined && to.cases !== undefined ? "cases" : "runs";
  let casesNeeded: number | null = null;
  if (from.cases !== undefined && to.cases !== undefined) {
    const a = adjusted(from.score, from.cases);
    const b = adjusted(to.score, to.cases);
    middle = b.p - a.p;
    half = Math.max(Z90 * Math.sqrt(a.variance + b.variance), byRuns ?? 0);
    const spread = a.p * (1 - a.p) + b.p * (1 - b.p);
    if (Math.abs(middle) <= half && Math.abs(difference) >= 0.005) {
      const needed = roundUp(((Z90 + Z_POWER) ** 2 * spread) / difference ** 2);
      // Enough cases already: it is the runs that disagree, and more cases won't settle that.
      if (needed > Math.min(from.cases, to.cases)) casesNeeded = needed;
    }
  }
  if (half === null) return null;
  // Runs that never vary leave nothing to weigh the gap against.
  if (basis === "runs" && half < 1e-9) return null;
  return {
    difference,
    range: { low: Math.max(-1, middle - half), high: Math.min(1, middle + half) },
    clear: Math.abs(middle) > half,
    basis,
    casesNeeded,
  };
}

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;
const signed = (v: number) => {
  const n = Math.round(v * 100) + 0;
  return n > 0 ? `+${n}` : `${n}`;
};
const gapPoints = (v: number) => {
  const n = (Math.abs(v) * 100).toFixed(1).replace(/\.0$/, "");
  return `${n} ${n === "1" ? "point" : "points"}`;
};

/** The comparison in a sentence or two. */
export function comparisonText(from: EvalEntry, to: EvalEntry, c: EvalComparison | null): string {
  const scores = `${to.label} scores ${percent(to.score)}, ${from.label} ${percent(from.score)}`;
  if (!c) {
    return `${scores}. Whether that gap is real can't be told yet: log each run with its number of test cases, or at least ${MIN_RUNS} runs of each.`;
  }
  const range = `likely ${signed(c.range.low)} to ${signed(c.range.high)} points`;
  const onlyThese =
    c.basis === "runs"
      ? " This compares the runs only. Add the number of test cases to know if it holds for other questions."
      : "";
  if (c.clear) {
    return `${to.label} is ${c.difference > 0 ? "better" : "worse"} than ${from.label} by ${gapPoints(c.difference)} (${range}).${onlyThese}`;
  }
  const needed =
    c.casesNeeded === null
      ? ""
      : ` A gap this small takes about ${c.casesNeeded.toLocaleString("en-US")} cases each to show.`;
  return `Too close to call. ${scores}: the real difference is ${range}.${needed}${onlyThese}`;
}

export interface CaseByCase {
  /** The chance of a split at least this uneven when neither is better (exact McNemar). */
  pValue: number;
  clear: boolean;
}

/**
 * Both versions ran the same right-or-wrong cases: only the ones where they
 * disagree say anything. Null without any.
 */
export function compareCaseByCase(onlyFrom: number, onlyTo: number): CaseByCase | null {
  const n = onlyFrom + onlyTo;
  if (n === 0) return null;
  // P(X ≤ the smaller side) for n fair coins, doubled; in logs, so n can be large.
  const k = Math.min(onlyFrom, onlyTo);
  let logTerm = -n * Math.LN2;
  let tail = Math.exp(logTerm);
  for (let i = 1; i <= k; i++) {
    logTerm += Math.log((n - i + 1) / i);
    tail += Math.exp(logTerm);
  }
  const pValue = Math.min(1, 2 * tail);
  return { pValue, clear: pValue < 0.1 };
}

/** The case-by-case result in a sentence. */
export function caseByCaseText(
  from: EvalEntry,
  to: EvalEntry,
  onlyFrom: number,
  onlyTo: number
): string {
  const first = from.pairedRun ?? from,
    second = to.pairedRun ?? to;
  const nCases = first.cases;
  if (!nCases || !second.cases)
    return "Add the test case count to both runs before comparing them case by case.";
  if (nCases !== second.cases)
    return "The two runs have different case counts. Compare runs on the same set of cases.";
  if (
    ![onlyFrom, onlyTo].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    onlyFrom + onlyTo > nCases
  )
    return `The disagreements must add up to at most ${nCases}, the number of test cases.`;
  const left = first.score * nCases,
    right = second.score * nCases;
  if ([left, right].some((n) => Math.abs(n - Math.round(n)) > 1e-6))
    return "The recorded scores do not give whole numbers of correct cases. Check the scores and case counts for these binary runs.";
  const both = Math.round(left) - onlyFrom;
  if (both < 0 || both !== Math.round(right) - onlyTo || both + onlyFrom + onlyTo > nCases)
    return `These counts do not match the scores. ${from.label} had ${Math.round(left)} correct and ${to.label} had ${Math.round(right)} out of ${nCases}. Check the cases only one got right.`;
  const r = compareCaseByCase(onlyFrom, onlyTo);
  if (!r) return "They agree on every case, so neither is better on this dataset.";
  const n = onlyFrom + onlyTo;
  const split = `Of the ${n} ${n === 1 ? "case" : "cases"} where they differ, ${to.label} got ${onlyTo} right and ${from.label} ${onlyFrom}`;
  if (!r.clear) return `Too close to call. ${split}: a split like that is common by chance.`;
  const [better, other] = onlyTo > onlyFrom ? [to, from] : [from, to];
  return `${better.label} is better than ${other.label}, case by case. ${split}.`;
}
