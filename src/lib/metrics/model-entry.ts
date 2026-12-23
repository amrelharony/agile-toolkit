/**
 * The measurements of a Model Comparison row (`ModelEntry`) and their rules,
 * from lib/metrics/validate: prices and latencies 0 or more, the context
 * window a whole number above 0, the eval score 0 to 1, and a p95 latency
 * never below its p50. A model that is free, or with equal percentiles,
 * passes.
 *
 * The page's Add model, `tool.model_comparison.add_model`, the generic
 * `workspace.model.create` / `.update` and the readers that rank rows (the
 * page's table, `list_state`'s picks) all use these, so an agent can't save
 * what the page refuses and a row stored before the rules is never ranked on
 * a value that breaks them.
 *
 * Pure and server-safe.
 */

import { z } from "zod";
import type { ModelEntry } from "@/lib/stores/workspace-types";
import { isOrdered, metricProblem, metricSchema, type MetricKind } from "./validate";

export type ModelMetricField =
  | "inputCostPer1k"
  | "outputCostPer1k"
  | "contextWindow"
  | "latencyP50Ms"
  | "latencyP95Ms"
  | "evalScore";

/** In the page's column order. */
export const MODEL_METRIC_FIELDS: readonly ModelMetricField[] = [
  "inputCostPer1k",
  "outputCostPer1k",
  "contextWindow",
  "latencyP50Ms",
  "latencyP95Ms",
  "evalScore",
];

const KIND: Readonly<Record<ModelMetricField, MetricKind>> = {
  inputCostPer1k: "nonNegative",
  outputCostPer1k: "nonNegative",
  contextWindow: "positiveInteger",
  latencyP50Ms: "nonNegative",
  latencyP95Ms: "nonNegative",
  evalScore: "fraction",
};

/** How the page names each measurement in a note about a row. */
export const MODEL_METRIC_LABELS: Readonly<Record<ModelMetricField, string>> = {
  inputCostPer1k: "input cost",
  outputCostPer1k: "output cost",
  contextWindow: "context window",
  latencyP50Ms: "p50",
  latencyP95Ms: "p95",
  evalScore: "eval score",
};

/**
 * The table shows the eval score as a percentage, so a percentage typed in
 * its place (89 for 0.89) is the likely slip; the message says how to write it.
 */
export const EVAL_SCORE_MESSAGE = "Use a score from 0 to 1, like 0.89 for 89%.";

/** A p95 below its p50: the message goes on the p95, the field typed second. */
export const P95_BELOW_P50 = "Use a p95 of at least the p50.";

/**
 * The same order problem on the p50: for a stored row (either may be the
 * wrong one) and for an update that changed only the p50.
 */
export const P50_ABOVE_P95 = "Use a p50 of at most the p95.";

const MESSAGE: Partial<Record<ModelMetricField, string>> = { evalScore: EVAL_SCORE_MESSAGE };

/** The measurements of a row, a draft or a write; any may be missing. */
export type ModelMetrics = Partial<Record<ModelMetricField, unknown>>;

/** Field → why its value can't be stored. Empty when every value can. */
export type ModelMetricProblems = Partial<Record<ModelMetricField, string>>;

/**
 * Why each measurement can't be stored, field by field; `{}` when all can.
 * A missing one is fine (not measured). A p95 below its p50 is the p95's
 * problem, checked only when both are otherwise good numbers.
 */
export function modelMetricProblems(m: ModelMetrics): ModelMetricProblems {
  const out: ModelMetricProblems = {};
  for (const f of MODEL_METRIC_FIELDS) {
    const problem = metricProblem(KIND[f], m[f], MESSAGE[f]);
    if (problem) out[f] = problem;
  }
  if (!out.latencyP50Ms && !out.latencyP95Ms && !isOrdered(m.latencyP50Ms, m.latencyP95Ms)) {
    out.latencyP95Ms = P95_BELOW_P50;
  }
  return out;
}

/**
 * Why a stored row's measurements aren't ranked, field by field, as the
 * readers report it (the page's "Not ranked" note, `list_state`'s `invalid`,
 * the AI prompt): `modelMetricProblems`, except that a p95 below its p50
 * names both, since one of the two is wrong and nothing says which.
 */
export function modelRowProblems(m: ModelMetrics): ModelMetricProblems {
  const problems = modelMetricProblems(m);
  if (problems.latencyP95Ms !== P95_BELOW_P50) return problems;
  // Rebuilt in column order, so the p50 comes before the p95.
  const out: ModelMetricProblems = {};
  for (const f of MODEL_METRIC_FIELDS) {
    const problem = f === "latencyP50Ms" ? P50_ABOVE_P95 : problems[f];
    if (problem) out[f] = problem;
  }
  return out;
}

/**
 * A row's `field` as a ranking may use it: undefined when it isn't measured
 * or breaks its rule. A p50 and p95 out of order are both left out, and so
 * is a p50 whose p95 breaks its own rule (below 0, or not a number), though
 * only the p95 is named then: the order can't be checked against it, so the
 * p50 is never the fastest on a p95 that may be below it.
 */
export function rankableMetric(m: ModelEntry, field: ModelMetricField): number | undefined {
  const problems = modelRowProblems(m);
  if (problems[field]) return undefined;
  if (field === "latencyP50Ms" && problems.latencyP95Ms) return undefined;
  const v = m[field];
  return typeof v === "number" ? v : undefined;
}

/**
 * The problems a write would save. A create (`current` undefined) answers
 * for every measurement, a p50/p95 out of order on the p95 as Add model and
 * `add_model` do. An update answers only for those it changes, and for the
 * p50/p95 order when it changes either, named on the one it changed (the
 * p95 if both), so the error names a field the caller sent. A row stored
 * before these rules can still be renamed or moved on without first fixing
 * a value the write leaves alone; a write that sets a bad value is refused.
 */
export function modelWriteProblems(
  next: ModelMetrics,
  current?: ModelMetrics
): ModelMetricProblems {
  const all = modelMetricProblems(next);
  if (!current) return all;
  const changed = (f: ModelMetricField) => next[f] !== current[f];
  const out: ModelMetricProblems = {};
  for (const f of MODEL_METRIC_FIELDS) {
    const problem = all[f];
    if (!problem) continue;
    if (f === "latencyP95Ms" && problem === P95_BELOW_P50) {
      // The order is checked only when neither latency has its own problem,
      // so this never replaces a message on the p50.
      if (changed("latencyP95Ms")) out.latencyP95Ms = problem;
      else if (changed("latencyP50Ms")) out.latencyP50Ms = P50_ABOVE_P95;
    } else if (changed(f)) {
      out[f] = problem;
    }
  }
  return out;
}

/** "field: message; field: message", for an agent's error. */
export function modelProblemsText(problems: ModelMetricProblems): string {
  return MODEL_METRIC_FIELDS.filter((f) => problems[f])
    .map((f) => `${f}: ${problems[f]}`)
    .join("; ");
}

/**
 * The measurements as an action's params: each optional, bounded by its rule
 * and described in the page's units. Pair it with `refineModelMetricOrder`
 * on the object for the p50/p95 order.
 */
export const MODEL_METRIC_PARAMS = {
  inputCostPer1k: metricSchema("nonNegative")
    .optional()
    .describe("USD per 1k input tokens, 0 or more."),
  outputCostPer1k: metricSchema("nonNegative")
    .optional()
    .describe("USD per 1k output tokens, 0 or more."),
  contextWindow: metricSchema("positiveInteger")
    .optional()
    .describe("Context window in tokens, a whole number above 0."),
  latencyP50Ms: metricSchema("nonNegative").optional().describe("Median latency in ms, 0 or more."),
  latencyP95Ms: metricSchema("nonNegative")
    .optional()
    .describe("95th-percentile latency in ms, at least latencyP50Ms."),
  evalScore: metricSchema("fraction", EVAL_SCORE_MESSAGE)
    .optional()
    .describe("Eval score from 0 to 1 (0.89, not 89); the page shows it as a percentage."),
};

/** The p50/p95 order as a zod refinement, its issue on `latencyP95Ms`. */
export function refineModelMetricOrder(
  v: { latencyP50Ms?: number; latencyP95Ms?: number },
  ctx: z.RefinementCtx
): void {
  if (!isOrdered(v.latencyP50Ms, v.latencyP95Ms)) {
    ctx.addIssue({ code: "custom", path: ["latencyP95Ms"], message: P95_BELOW_P50 });
  }
}
