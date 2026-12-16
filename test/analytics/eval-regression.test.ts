// @vitest-environment node
/**
 * The LLM Eval Tracker's regression detector (SYS-02). A drop between two
 * windows whose runs all scored the same (pass/fail grading, a deterministic
 * suite) has no spread for a t-test, so it used to come out as t = 0 and be
 * dropped, or, when the mean picked up rounding, as t ≈ 1e15 at "99% conf".
 * Now it is reported as an exact drop (`constantRuns`, no t, no confidence),
 * and a tested drop keeps its t-stat and band.
 */

import { describe, expect, it } from "vitest";
import { detectRegressions } from "@/lib/analytics/eval-regression";

// The page's settings (llm-eval-tracker-client.tsx).
const OPTS = { minSamples: 3, recentWindow: 3, minConfidence: 0.7 };

/** One series, one run a day, grouped the way the page groups them. */
function series(scores: number[], group = "v1|pass-fail") {
  return scores.map((score, i) => ({
    group,
    score,
    recordedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));
}

describe("detectRegressions: constant windows", () => {
  it("flags a perfect collapse 1,1,1 → 0,0,0 as an exact drop", () => {
    const [f, ...rest] = detectRegressions(series([1, 1, 1, 0, 0, 0]), OPTS);
    expect(rest).toEqual([]);
    expect(f).toMatchObject({
      group: "v1|pass-fail",
      baselineMean: 1,
      recentMean: 0,
      delta: -1,
      tStat: null,
      confidence: null,
      constantRuns: true,
      baselineN: 3,
      recentN: 3,
    });
  });

  it("flags a longer all-pass history 1 ×5 → 0 ×3", () => {
    const f = detectRegressions(series([1, 1, 1, 1, 1, 0, 0, 0]), OPTS);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ constantRuns: true, baselineN: 5, recentN: 3 });
  });

  it("treats a constant whose mean picks up rounding (0.92 → 0.70) like any other", () => {
    // Three 0.7s average to 0.6999999999999998 with a variance near 1e-32;
    // dividing by that gave t ≈ 1e15 and "99% conf".
    const f = detectRegressions(series([0.92, 0.92, 0.92, 0.7, 0.7, 0.7]), OPTS);
    expect(f).toHaveLength(1);
    expect(f[0].tStat).toBeNull();
    expect(f[0].confidence).toBeNull();
    expect(f[0].constantRuns).toBe(true);
    expect(f[0].delta).toBeCloseTo(-0.22, 12);
  });

  it("flags every constant → lower constant step on a grid of scores", () => {
    const grid = [0, 0.1, 0.2, 0.25, 0.3, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.92, 0.95, 1];
    const missed: string[] = [];
    const tested: string[] = [];
    for (const hi of grid)
      for (const lo of grid) {
        if (lo >= hi) continue;
        const f = detectRegressions(series([hi, hi, hi, lo, lo, lo]), OPTS);
        if (f.length !== 1) missed.push(`${hi}→${lo}`);
        else if (!f[0].constantRuns) tested.push(`${hi}→${lo}`);
      }
    expect(missed).toEqual([]);
    expect(tested).toEqual([]);
  });

  it("stays quiet when the scores don't move, even when the means differ by rounding", () => {
    expect(detectRegressions(series([1, 1, 1, 1, 1, 1]), OPTS)).toEqual([]);
    // 0.7 ×5 averages to 0.7 exactly, 0.7 ×3 to 0.6999999999999998.
    expect(detectRegressions(series([0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7]), OPTS)).toEqual([]);
  });

  it("reports only drops", () => {
    expect(detectRegressions(series([0, 0, 0, 1, 1, 1]), OPTS)).toEqual([]);
  });
});

describe("detectRegressions: windows with spread keep the t-test", () => {
  it("flags 1,1,0.99 → 0.01,0,0 at the top band", () => {
    const [f] = detectRegressions(series([1, 1, 0.99, 0.01, 0, 0]), OPTS);
    expect(f.confidence).toBe(0.99);
    expect(f.tStat).toBeGreaterThan(100);
    expect(f.constantRuns).toBeUndefined();
  });

  it("tests a constant baseline against a recent window with spread", () => {
    const [f] = detectRegressions(series([1, 1, 1, 0.1, 0, 0.05]), OPTS);
    expect(f.tStat).toBeGreaterThan(4);
    expect(f.constantRuns).toBeUndefined();
  });

  it("stays quiet on noise", () => {
    expect(detectRegressions(series([0.8, 0.85, 0.9, 0.8, 0.85, 0.9]), OPTS)).toEqual([]);
  });

  it("needs six runs in a group", () => {
    expect(detectRegressions(series([1, 1, 0, 0, 0]), OPTS)).toEqual([]);
  });
});
