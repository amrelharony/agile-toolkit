import { describe, expect, it } from "vitest";
import {
  caseByCaseText,
  compareCaseByCase,
  compareEntries,
  comparisonText,
  evalEntries,
  scoreRange,
  validCases,
} from "@/lib/evals/compare";
import type { LLMEval } from "@/lib/stores/workspace-types";

let n = 0;
const run = (promptVersion: string, score: number, cases?: number, model = "Lime"): LLMEval => ({
  id: `r${n}`,
  model,
  dataset: "faq",
  promptVersion,
  score,
  cases,
  recordedAt: new Date(Date.UTC(2026, 0, 1) + n++ * 3_600_000).toISOString(),
});
/** v1's runs first, so v2 is the newest entry. */
const pair = (...evals: LLMEval[]) => {
  const [to, from] = evalEntries(evals, "faq");
  return { to, from, c: compareEntries(from, to), text: "" };
};
const verdict = (...evals: LLMEval[]) => {
  const { to, from, c } = pair(...evals);
  return comparisonText(from, to, c);
};

describe("scoreRange", () => {
  it("is wide on few cases, narrow on many, and never past 0 or 1", () => {
    const small = scoreRange(0.84, 50)!;
    expect(small.low).toBeCloseTo(0.74, 2);
    expect(small.high).toBeCloseTo(0.91, 2);
    const big = scoreRange(0.84, 2000)!;
    expect(big.high - big.low).toBeLessThan(0.03);
    expect(scoreRange(1, 10)!.high).toBe(1);
    expect(scoreRange(1, 10)!.low).toBeLessThan(0.85);
    expect(scoreRange(0.84, undefined)).toBeNull();
  });
});

describe("compareEntries", () => {
  it("84% against 80% on 50 cases is too close to call, and says how many would do", () => {
    expect(verdict(run("v1", 0.8, 50), run("v2", 0.84, 50))).toBe(
      "Too close to call. v2 · Lime scores 84.0%, v1 · Lime 80.0%: the real difference is likely -9 to +17 points. A gap this small takes about 1,200 cases each to show."
    );
  });

  it("the same gap on 2,000 cases is real", () => {
    expect(verdict(run("v1", 0.8, 2000), run("v2", 0.84, 2000))).toBe(
      "v2 · Lime is better than v1 · Lime by 4 points (likely +2 to +6 points)."
    );
  });

  it("running the same cases again doesn't make a small set bigger", () => {
    const once = pair(run("v1", 0.8, 50), run("v2", 0.84, 50)).c!;
    const often = pair(
      ...[0.8, 0.8, 0.8, 0.8].map((s) => run("v1", s, 50)),
      ...[0.84, 0.84, 0.84, 0.84].map((s) => run("v2", s, 50))
    ).c!;
    expect(often.clear).toBe(false);
    expect(often.range).toEqual(once.range);
  });

  it("uses the runs' own spread when it is the larger", () => {
    const { c } = pair(
      ...[0.5, 0.9, 0.7].map((s) => run("v1", s, 5000)),
      ...[0.6, 0.95, 0.76].map((s) => run("v2", s, 5000))
    );
    expect(c!.clear).toBe(false);
    // 5,000 cases are plenty: more of them would not settle it.
    expect(c!.casesNeeded).toBeNull();
  });

  it("goes by a version's full runs, not by a few answers graded after them", () => {
    const full = [run("v1", 0.7, 200), run("v2", 0.8, 200)];
    const byHand = { ...run("v2", 0, 3), gradedByHand: true };
    const before = verdict(...full);
    expect(before).toMatch(/^v2 · Lime is better than v1 · Lime by 10 points/);
    expect(verdict(...full, byHand)).toBe(before);
    expect(pair(...full, byHand).to).toMatchObject({ score: 0.8, cases: 200, runs: 1 });
    // A version with nothing else is what those answers say, on that few cases.
    expect(pair(full[0], byHand).to).toMatchObject({ score: 0, cases: 3, runs: 1 });
    // A run on a third of the cases counts for a third.
    expect(pair(...full, run("v2", 0.6, 60)).to.score).toBeCloseTo((0.8 + 0.3 * 0.6) / 1.3, 6);
  });

  it("without cases, three runs each compare on these cases only", () => {
    const text = verdict(
      ...[0.7, 0.71, 0.7].map((s) => run("v1", s)),
      ...[0.8, 0.81, 0.8].map((s) => run("v2", s))
    );
    expect(text).toMatch(/^v2 · Lime is better than v1 · Lime by 10 points/);
    expect(text).toMatch(/This compares the runs only\. Add the number of test cases/);
  });

  it("has no verdict without cases or runs enough, or when runs never vary", () => {
    expect(verdict(run("v1", 0.8), run("v2", 0.9))).toMatch(/can't be told yet: log each run/);
    const same = pair(
      ...[0.7, 0.7, 0.7].map((s) => run("v1", s)),
      ...[0.8, 0.8, 0.8].map((s) => run("v2", s))
    );
    expect(same.c).toBeNull();
  });

  it("calls a level pair too close, without a number of cases", () => {
    const { c } = pair(run("v1", 0.8, 50), run("v2", 0.8, 50));
    expect(c).toMatchObject({ clear: false, casesNeeded: null });
  });

  it("calls equal versions different in about 10% of tries or fewer", () => {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const score = (p: number, cases: number) =>
      Array.from({ length: cases }, () => (random() < p ? 1 : 0)).reduce<number>(
        (a, b) => a + b,
        0
      ) / cases;
    for (const [p, cases] of [
      [0.8, 30],
      [0.95, 50],
      [0.6, 100],
    ]) {
      let called = 0;
      for (let k = 0; k < 2000; k++) {
        if (pair(run("v1", score(p, cases), cases), run("v2", score(p, cases), cases)).c!.clear)
          called++;
      }
      expect(called / 2000).toBeLessThan(0.125);
    }
  });
});

describe("evalEntries", () => {
  it("keeps versions and models apart, the latest first, and other datasets out", () => {
    const list = evalEntries(
      [
        run("v1", 0.8, 50),
        run("v1", 0.7, 50, "Violet"),
        { ...run("v9", 0.1), dataset: "other" },
        run("v1", 0.9),
      ],
      "faq"
    );
    expect(list.map((e) => [e.label, e.runs, e.cases])).toEqual([
      // The latest run didn't say; the one before did.
      ["v1 · Lime", 2, 50],
      ["v1 · Violet", 1, 50],
    ]);
    expect(list[0].score).toBeCloseTo(0.85);
  });

  it("reads only a whole number of cases", () => {
    expect([50, 0, -1, 2.5, "50", NaN].map(validCases)).toEqual([
      50,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("compareCaseByCase", () => {
  it("is the exact two-sided coin test on the cases where they differ", () => {
    expect(compareCaseByCase(1, 8)!.pValue).toBeCloseTo(20 / 512, 10);
    expect(compareCaseByCase(4, 4)!.pValue).toBe(1);
    expect(compareCaseByCase(0, 0)).toBeNull();
    expect(compareCaseByCase(40_000, 60_000)!.clear).toBe(true);
    expect(compareCaseByCase(50_000, 50_010)!.pValue).toBeGreaterThan(0.9);
  });

  it("refuses impossible totals and mismatched margins before offering a decision", () => {
    const { from, to } = pair(run("v1", 0.8, 100), run("v2", 0.6, 100));
    expect(caseByCaseText(from, to, 11, 100)).toMatch(/at most 100/);
    for (const [a, b] of [
      [5, 50],
      [45, 25],
      [0, 0],
    ])
      expect(caseByCaseText(from, to, a, b)).toMatch(/do not match/);
    expect(caseByCaseText(from, to, 20, 0)).toMatch(/^v1 .*is better/);
    expect(caseByCaseText(from, { ...to, cases: 90 }, 20, 0)).toMatch(/different case counts/);
  });

  it("settles on 50 shared cases what the two scores alone can't", () => {
    // 42 and 47 right of the same 50: five gained, none lost.
    const { from, to, c } = pair(run("v1", 0.84, 50), run("v2", 0.94, 50));
    expect(c!.clear).toBe(false);
    expect(caseByCaseText(from, to, 0, 5)).toBe(
      "v2 · Lime is better than v1 · Lime, case by case. Of the 5 cases where they differ, v2 · Lime got 5 right and v1 · Lime 0."
    );
    expect(caseByCaseText(from, to, 3, 5)).toMatch(/do not match/);
    expect(caseByCaseText(from, to, 3, 8)).toMatch(/^Too close to call/);
    expect(caseByCaseText(from, to, 0, 0)).toMatch(/do not match/);
    expect(caseByCaseText(from, from, 0, 0)).toMatch(/agree on every case/);
  });
});
