// @vitest-environment node
/**
 * The LLM Eval Tracker's regression detector (SYS-02). A drop between two
 * windows whose runs all scored the same (pass/fail grading, a deterministic
 * suite) has no spread for a t-test, so it used to come out as t = 0 and be
 * dropped, or, when the mean picked up rounding, as t ≈ 1e15 at "99% conf".
 * Now it is reported as an exact drop (`constantRuns`, no range), and a tested
 * drop has its likely range.
 *
 * A series is a prompt version and dataset, so it can pool models (E17): a
 * Violet-A → Violet-B switch used to read like one model sliding. Each finding
 * now lists the models in each window, and `modelChangeLabel` names the
 * change when the windows' models differ.
 */

import { describe, expect, it } from "vitest";
import { detectRegressions, dropText, modelChangeLabel } from "@/lib/analytics/eval-regression";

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
    const [f, ...rest] = detectRegressions(series([1, 1, 1, 0, 0, 0]));
    expect(rest).toEqual([]);
    expect(f).toMatchObject({
      group: "v1|pass-fail",
      baselineMean: 1,
      recentMean: 0,
      delta: -1,
      range: null,
      pValue: null,
      constantRuns: true,
      baselineN: 3,
      recentN: 3,
    });
  });

  it("flags a longer all-pass history 1 ×5 → 0 ×3", () => {
    const f = detectRegressions(series([1, 1, 1, 1, 1, 0, 0, 0]));
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ constantRuns: true, baselineN: 5, recentN: 3 });
  });

  it("treats a constant whose mean picks up rounding (0.92 → 0.70) like any other", () => {
    // Three 0.7s average to 0.6999999999999998 with a variance near 1e-32;
    // dividing by that gave t ≈ 1e15 and "99% conf".
    const f = detectRegressions(series([0.92, 0.92, 0.92, 0.7, 0.7, 0.7]));
    expect(f).toHaveLength(1);
    expect(f[0].range).toBeNull();
    expect(f[0].pValue).toBeNull();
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
        const f = detectRegressions(series([hi, hi, hi, lo, lo, lo]));
        if (f.length !== 1) missed.push(`${hi}→${lo}`);
        else if (!f[0].constantRuns) tested.push(`${hi}→${lo}`);
      }
    expect(missed).toEqual([]);
    expect(tested).toEqual([]);
  });

  it("stays quiet when the scores don't move, even when the means differ by rounding", () => {
    expect(detectRegressions(series([1, 1, 1, 1, 1, 1]))).toEqual([]);
    // 0.7 ×5 averages to 0.7 exactly, 0.7 ×3 to 0.6999999999999998.
    expect(detectRegressions(series([0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7, 0.7]))).toEqual([]);
  });

  it("reports only drops", () => {
    expect(detectRegressions(series([0, 0, 0, 1, 1, 1]))).toEqual([]);
  });
});

describe("detectRegressions: windows with spread keep the t-test", () => {
  it("flags 1,1,0.99 → 0.01,0,0 with a narrow range", () => {
    const [f] = detectRegressions(series([1, 1, 0.99, 0.01, 0, 0]));
    expect(f.pValue).toBeLessThan(1e-6);
    expect(f.range!.low).toBeGreaterThan(-1);
    expect(f.range!.high).toBeLessThan(-0.98);
    expect(f.constantRuns).toBeUndefined();
  });

  it("tests a constant baseline against a recent window with spread", () => {
    const [f] = detectRegressions(series([1, 1, 1, 0.1, 0, 0.05]));
    expect(f.pValue).toBeLessThan(0.01);
    // A score can't fall by more than all of it.
    expect(f.range!.low).toBe(-1);
    expect(f.constantRuns).toBeUndefined();
  });

  it("stays quiet on noise", () => {
    expect(detectRegressions(series([0.8, 0.85, 0.9, 0.8, 0.85, 0.9]))).toEqual([]);
  });

  it("doesn't call a drop that three runs can't back (it was 95% conf)", () => {
    // 80, 84, 82 → 77, 74, 78: the old t was 3.4, but by chance that comes up 1 time in 70.
    expect(detectRegressions(series([0.8, 0.84, 0.82, 0.77, 0.74, 0.78]))).toEqual([]);
    // The same drop after a longer history is one.
    const [f] = detectRegressions(
      series([0.8, 0.84, 0.82, 0.81, 0.83, 0.82, 0.8, 0.84, 0.77, 0.74, 0.78])
    );
    expect(f.pValue).toBeLessThan(0.01);
    expect(dropText(f)).toBe("Δ -5.7 pts · likely -8.3 to -3.1");
  });

  it("isn't sure of a drop that is one bad run after a flawless history", () => {
    expect(detectRegressions(series([...Array(17).fill(1), 1, 1, 0.97]))).toEqual([]);
  });

  it("rarely flags a prompt that never changes, looked at after every run", () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const noise = () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
    let flagged = 0;
    for (let k = 0; k < 400; k++) {
      const runs = Array.from({ length: 20 }, () => 0.8 + 0.03 * noise());
      for (let n = 6; n <= 20; n++) {
        if (detectRegressions(series(runs.slice(0, n))).length > 0) {
          flagged++;
          break;
        }
      }
    }
    // 49% with the bands this replaced.
    expect(flagged / 400).toBeLessThan(0.15);
  });

  it("needs six runs in a group", () => {
    expect(detectRegressions(series([1, 1, 0, 0, 0]))).toEqual([]);
  });
});

/** One series, one run a day, each run with its model. */
function modelSeries(runs: [model: string, score: number][], group = "2|fixed-panel") {
  return runs.map(([model, score], i) => ({
    group,
    score,
    model,
    recordedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));
}

describe("detectRegressions: the models in each window", () => {
  it("names a Violet-A → Violet-B switch (the E17 sequence)", () => {
    const [f, ...rest] = detectRegressions(
      modelSeries([
        ["Violet-A", 0.88],
        ["Violet-A", 0.89],
        ["Violet-A", 0.9],
        ["Violet-B", 0.32],
        ["Violet-B", 0.31],
        ["Violet-B", 0.3],
      ])
    );
    expect(rest).toEqual([]);
    expect(f).toMatchObject({ baselineModels: ["Violet-A"], recentModels: ["Violet-B"] });
    expect(f.pValue).toBeLessThan(0.01);
    expect(modelChangeLabel(f)).toBe("model change: Violet-A → Violet-B");
  });

  it("names no change when one model slides", () => {
    const [f] = detectRegressions(
      modelSeries([
        ["Lime", 1],
        ["Lime", 1],
        ["Lime", 1],
        ["Lime", 0],
        ["Lime", 0],
        ["Lime", 0],
      ])
    );
    expect(f).toMatchObject({
      constantRuns: true,
      baselineModels: ["Lime"],
      recentModels: ["Lime"],
    });
    expect(modelChangeLabel(f)).toBeNull();
  });

  it("lists each model once, in the order it first ran, and the same set in any order is no change", () => {
    const [f] = detectRegressions(
      modelSeries([
        ["A", 0.9],
        ["B", 0.91],
        ["A", 0.9],
        ["B", 0.3],
        ["A", 0.31],
        ["B", 0.3],
      ])
    );
    expect(f).toMatchObject({ baselineModels: ["A", "B"], recentModels: ["B", "A"] });
    expect(modelChangeLabel(f)).toBeNull();
  });

  it("names a partial change with every model on each side", () => {
    const [f] = detectRegressions(
      modelSeries([
        ["A", 0.9],
        ["A", 0.91],
        ["A", 0.9],
        ["A", 0.3],
        ["B", 0.31],
        ["B", 0.3],
      ])
    );
    expect(modelChangeLabel(f)).toBe("model change: A → A, B");
  });

  it("names the latest three baseline models and counts the earlier ones", () => {
    const [f] = detectRegressions(
      modelSeries([
        ["A", 0.9],
        ["B", 0.91],
        ["C", 0.9],
        ["D", 0.92],
        ["E", 0.9],
        ["F", 0.3],
        ["F", 0.31],
        ["F", 0.3],
      ])
    );
    expect(f.baselineModels).toEqual(["A", "B", "C", "D", "E"]);
    expect(modelChangeLabel(f)).toBe("model change: (+2 earlier) C, D, E → F");
    expect(modelChangeLabel(f, (name) => name.toLowerCase())).toBe(
      "model change: (+2 earlier) c, d, e → f"
    );
  });

  it("leaves the model lists out when the samples carry no model", () => {
    const [f] = detectRegressions(series([1, 1, 1, 0, 0, 0]));
    expect(f).not.toHaveProperty("baselineModels");
    expect(f).not.toHaveProperty("recentModels");
    expect(modelChangeLabel(f)).toBeNull();
  });

  it("ignores blank model names", () => {
    const [f] = detectRegressions(
      modelSeries([
        ["Violet-A", 0.88],
        [" ", 0.89],
        ["Violet-A ", 0.9],
        ["", 0.32],
        ["Violet-B", 0.31],
        ["Violet-B", 0.3],
      ])
    );
    expect(f).toMatchObject({ baselineModels: ["Violet-A"], recentModels: ["Violet-B"] });
  });
});
