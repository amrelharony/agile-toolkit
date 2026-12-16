/**
 * lib/metrics: the one set of rules for stored measurements (audit FLOW-07,
 * E09, T091, S06). Prices and latencies are 0 or more, a context window a
 * whole number above 0, an eval score 0 to 1, a p95 never below its p50; a
 * free model with equal percentiles passes. An update is judged only on the
 * values it changes, so a row stored before the rules can still be edited.
 */

import { describe, expect, it } from "vitest";
import {
  NOT_A_NUMBER,
  isMetric,
  isOrdered,
  metricProblem,
  metricSchema,
} from "@/lib/metrics/validate";
import {
  EVAL_SCORE_MESSAGE,
  P50_ABOVE_P95,
  P95_BELOW_P50,
  modelMetricProblems,
  modelProblemsText,
  modelRowProblems,
  modelWriteProblems,
  rankableMetric,
} from "@/lib/metrics/model-entry";
import type { ModelEntry } from "@/lib/stores/workspace-types";

const row = (patch: Partial<ModelEntry> = {}): ModelEntry => ({
  id: "m1",
  name: "Model",
  vendor: "Acme",
  status: "evaluation",
  ...patch,
});

describe("metric rules", () => {
  it("takes 0 and refuses a negative, NaN or Infinity", () => {
    expect(isMetric("nonNegative", 0)).toBe(true);
    expect(isMetric("nonNegative", 0.012)).toBe(true);
    expect(isMetric("nonNegative", -0.012)).toBe(false);
    expect(metricProblem("nonNegative", -1)).toBe("Use 0 or more.");
    expect(metricProblem("nonNegative", Number.NaN)).toBe(NOT_A_NUMBER);
    expect(metricProblem("nonNegative", Number.POSITIVE_INFINITY)).toBe(NOT_A_NUMBER);
  });

  it("reads a missing value as not measured", () => {
    expect(metricProblem("fraction", undefined)).toBeNull();
    expect(metricProblem("fraction", null)).toBeNull();
  });

  it("takes a whole number above 0 for a positive integer", () => {
    expect(metricProblem("positiveInteger", 32000)).toBeNull();
    expect(metricProblem("positiveInteger", 0)).toBe("Use a whole number above 0.");
    expect(metricProblem("positiveInteger", -32000)).toBe("Use a whole number above 0.");
    expect(metricProblem("positiveInteger", 8000.5)).toBe("Use a whole number above 0.");
  });

  it("takes 0 to 1 for a fraction, ends included", () => {
    expect(metricProblem("fraction", 0)).toBeNull();
    expect(metricProblem("fraction", 1)).toBeNull();
    expect(metricProblem("fraction", 1.2)).toBe("Use a number from 0 to 1.");
    expect(metricProblem("fraction", 89, "own words")).toBe("own words");
  });

  it("puts a pair out of order only when both are numbers", () => {
    expect(isOrdered(400, 290)).toBe(false);
    expect(isOrdered(300, 300)).toBe(true);
    expect(isOrdered(undefined, 290)).toBe(true);
    expect(isOrdered(400, undefined)).toBe(true);
  });

  it("gives an action's params the same rule and message", () => {
    expect(metricSchema("nonNegative").safeParse(0).success).toBe(true);
    const negative = metricSchema("nonNegative").safeParse(-1);
    expect(negative.success).toBe(false);
    expect(negative.error?.issues[0].message).toBe("Use 0 or more.");
    expect(metricSchema("fraction").safeParse(1.2).success).toBe(false);
    expect(metricSchema("positiveInteger").safeParse(1.5).success).toBe(false);
    expect(metricSchema("nonNegative").safeParse(Number.NaN).success).toBe(false);
  });
});

describe("a Model Comparison row's measurements", () => {
  it("passes a free model with equal percentiles and eval 1", () => {
    expect(
      modelMetricProblems({
        inputCostPer1k: 0,
        outputCostPer1k: 0,
        latencyP50Ms: 0,
        latencyP95Ms: 0,
        evalScore: 1,
      })
    ).toEqual({});
  });

  it("names each value that breaks its rule (the audit's Outlier row)", () => {
    expect(
      modelMetricProblems({
        inputCostPer1k: -0.012,
        outputCostPer1k: -0.045,
        contextWindow: -32000,
        latencyP50Ms: -400,
        latencyP95Ms: -290,
        evalScore: 1.2,
      })
    ).toEqual({
      inputCostPer1k: "Use 0 or more.",
      outputCostPer1k: "Use 0 or more.",
      contextWindow: "Use a whole number above 0.",
      latencyP50Ms: "Use 0 or more.",
      latencyP95Ms: "Use 0 or more.",
      evalScore: EVAL_SCORE_MESSAGE,
    });
  });

  it("puts a p95 below its p50 on the p95 (the audit's 400 / 290 ms)", () => {
    expect(modelMetricProblems({ latencyP50Ms: 400, latencyP95Ms: 290 })).toEqual({
      latencyP95Ms: P95_BELOW_P50,
    });
  });

  it("names both the p50 and the p95 of a stored row out of order, since either may be wrong", () => {
    expect(modelRowProblems({ latencyP50Ms: 400, latencyP95Ms: 290 })).toEqual({
      latencyP50Ms: P50_ABOVE_P95,
      latencyP95Ms: P95_BELOW_P50,
    });
    // Any other problem is named as Add model names it.
    expect(modelRowProblems({ inputCostPer1k: -1, latencyP50Ms: 300, latencyP95Ms: 900 })).toEqual({
      inputCostPer1k: "Use 0 or more.",
    });
    // A p95 that breaks its own rule is that problem, not an order one.
    expect(modelRowProblems({ latencyP50Ms: 400, latencyP95Ms: -1 })).toEqual({
      latencyP95Ms: "Use 0 or more.",
    });
  });

  it("tells a percentage typed as the eval score how to write it", () => {
    expect(modelMetricProblems({ evalScore: 89 }).evalScore).toBe(
      "Use a score from 0 to 1, like 0.89 for 89%."
    );
  });

  it("ranks a value only when it keeps its rule, and a p50 only with its p95 in order", () => {
    expect(rankableMetric(row({ inputCostPer1k: -0.012 }), "inputCostPer1k")).toBeUndefined();
    expect(rankableMetric(row({ evalScore: 1.2 }), "evalScore")).toBeUndefined();
    expect(rankableMetric(row({ latencyP50Ms: 400, latencyP95Ms: 290 }), "latencyP50Ms")).toBe(
      undefined
    );
    expect(rankableMetric(row({ latencyP50Ms: 300, latencyP95Ms: 900 }), "latencyP50Ms")).toBe(300);
    expect(rankableMetric(row({ evalScore: 0, inputCostPer1k: -1 }), "evalScore")).toBe(0);
    expect(rankableMetric(row(), "evalScore")).toBeUndefined();
  });

  it("doesn't rank a p50 whose p95 breaks its own rule, though only the p95 is named", () => {
    // A p95 of -5 is below a p50 of 100 too, so that p50 is never the fastest.
    const negative = row({ latencyP50Ms: 100, latencyP95Ms: -5 });
    expect(modelRowProblems(negative)).toEqual({ latencyP95Ms: "Use 0 or more." });
    expect(rankableMetric(negative, "latencyP50Ms")).toBeUndefined();
    // Nor one whose p95 isn't a number (an import).
    const text = row({ latencyP50Ms: 100, latencyP95Ms: "fast" as unknown as number });
    expect(modelRowProblems(text)).toEqual({ latencyP95Ms: NOT_A_NUMBER });
    expect(rankableMetric(text, "latencyP50Ms")).toBeUndefined();
    // A p95 that isn't measured leaves the p50 ranked.
    expect(rankableMetric(row({ latencyP50Ms: 100 }), "latencyP50Ms")).toBe(100);
  });

  it("judges a create on every value and an update on the values it changes", () => {
    const legacy = row({ inputCostPer1k: -0.012, latencyP50Ms: 400, latencyP95Ms: 290 });
    expect(Object.keys(modelWriteProblems(legacy))).toEqual(["inputCostPer1k", "latencyP95Ms"]);
    // A status change leaves the stored values alone: it goes through.
    const deprecated: ModelEntry = { ...legacy, status: "deprecated" };
    expect(modelWriteProblems(deprecated, legacy)).toEqual({});
    // Setting a bad value is refused; fixing one goes through.
    expect(modelWriteProblems({ ...legacy, evalScore: 89 }, legacy)).toEqual({
      evalScore: EVAL_SCORE_MESSAGE,
    });
    expect(modelWriteProblems({ ...legacy, inputCostPer1k: 0.5 }, legacy)).toEqual({});
    // Touching either latency answers for their order, named on the one the
    // update changed (the p95 when it changed both, as a create names it).
    expect(modelWriteProblems({ ...legacy, latencyP50Ms: 500 }, legacy)).toEqual({
      latencyP50Ms: P50_ABOVE_P95,
    });
    expect(modelWriteProblems({ ...legacy, latencyP95Ms: 280 }, legacy)).toEqual({
      latencyP95Ms: P95_BELOW_P50,
    });
    expect(modelWriteProblems({ ...legacy, latencyP50Ms: 500, latencyP95Ms: 450 }, legacy)).toEqual(
      { latencyP95Ms: P95_BELOW_P50 }
    );
    expect(modelWriteProblems({ ...legacy, latencyP95Ms: 450 }, legacy)).toEqual({});
  });

  it("writes the problems out for an agent", () => {
    expect(
      modelProblemsText({ evalScore: EVAL_SCORE_MESSAGE, inputCostPer1k: "Use 0 or more." })
    ).toBe(`inputCostPer1k: Use 0 or more.; evalScore: ${EVAL_SCORE_MESSAGE}`);
  });
});
