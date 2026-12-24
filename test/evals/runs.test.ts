import { describe, expect, it } from "vitest";
import { averageScore, comparableRuns, gradedRun, leftOutText, runSizes } from "@/lib/evals/runs";

const run = (score: number, cases?: number, dataset = "refunds-v2") => ({ score, cases, dataset });
/** Answers graded in a row in Live Eval Run. */
const byHand = (score: number, cases: number, dataset?: string) => ({
  ...run(score, cases, dataset),
  gradedByHand: true,
});
const times = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

describe("averageScore: a run weighs the share of its dataset it covers", () => {
  it("82% on 200 cases and three hand-graded answers of 100% is 82.3%, not 91%", () => {
    expect(averageScore([run(0.82, 200), run(1, 3)])).toBeCloseTo((0.82 * 200 + 3) / 203, 10);
  });

  it("is the plain mean when every run has the same number of cases, or none says", () => {
    expect(averageScore([run(0.8, 200), run(0.9, 200)])).toBe((0.8 + 0.9) / 2);
    expect(averageScore([run(0.8), run(0.9)])).toBe((0.8 + 0.9) / 2);
  });

  it("counts a run that doesn't say as a full one", () => {
    // Of 40 or more cases beside a handful, of 200 beside a run of 200.
    expect(averageScore([run(0.8), byHand(0, 4)])).toBeCloseTo(0.8 / 1.1, 10);
    expect(averageScore([run(0.8), run(0.6, 200)])).toBeCloseTo(0.7, 10);
  });

  it("takes the size of the dataset from the whole log when given one", () => {
    const log = [run(0.8, 200), run(0.8, 200), run(1, 2)];
    expect(averageScore(log.slice(1), log)).toBeCloseTo((0.8 + 0.01) / 1.01, 10);
  });

  it("gives datasets of different sizes the same say", () => {
    expect(averageScore([run(0.6, 1000, "a"), run(0.8, 50, "b")])).toBeCloseTo(0.7, 10);
  });

  it("is null without a run, and the score of a single one", () => {
    expect(averageScore([])).toBeNull();
    expect(averageScore([run(0.5, 3)])).toBeCloseTo(0.5, 10);
  });

  it("reads a count that can't be right as not said", () => {
    const sizeOf = runSizes([run(0.8, 200), run(0.8, 0), run(0.8, -5), run(0.8, 2.5)]);
    for (const cases of [0, -5, 2.5, NaN, undefined]) {
      expect(sizeOf(run(0.8, cases))).toMatchObject({ cases: undefined, share: 1, full: true });
    }
  });

  it("one answer graded by hand counts for little under a dataset name of its own too", () => {
    // Four runs of 200 and one good answer: 84.0% while that answer was a full run.
    const full = times(4, () => run(0.8, 200));
    for (const dataset of ["Refunds-v2", "tone-check"]) {
      expect(averageScore([...full, byHand(1, 1, dataset)])).toBeCloseTo(
        (3.2 + 1 / 40) / 4.025,
        10
      );
    }
    // A long sitting is as good as a full run.
    expect(averageScore([run(0.8, 200), byHand(1, 60, "tone-check")])).toBeCloseTo(0.9, 10);
  });
});

describe("comparableRuns: a handful of answers isn't compared with full runs", () => {
  const full = Array.from({ length: 9 }, () => run(0.8, 200));

  it("leaves out runs on under a quarter of the largest run's cases", () => {
    const { runs, leftOut } = comparableRuns([...full, run(0, 3), run(0.5, 49), run(0.7, 50)]);
    expect(runs).toHaveLength(10);
    expect(leftOut.map((r) => r.cases)).toEqual([3, 49]);
  });

  it("leaves out under 10 answers graded by hand when the other runs don't say", () => {
    const old = Array.from({ length: 9 }, () => run(0.8));
    const { leftOut } = comparableRuns([...old, byHand(0, 9), byHand(0, 10)]);
    expect(leftOut.map((r) => r.cases)).toEqual([9]);
  });

  it("takes a run logged with its number at its word: a dataset can have eight cases", () => {
    const old = Array.from({ length: 9 }, () => run(0.8));
    expect(comparableRuns([...old, run(0.5, 8), run(0.5, 8), run(0.5, 8)]).leftOut).toEqual([]);
    expect(comparableRuns([run(0.8, 8), run(0.8, 8), byHand(1, 1)]).leftOut).toHaveLength(1);
  });

  it("keeps everything when the runs are all alike, however small", () => {
    expect(comparableRuns([run(1, 3), run(0, 3), run(1, 5)]).leftOut).toEqual([]);
    expect(comparableRuns([run(1), run(0)]).leftOut).toEqual([]);
    expect(comparableRuns([])).toEqual({ runs: [], leftOut: [] });
  });

  it("judges each dataset by its own largest run", () => {
    const small = run(0.9, 12, "smoke-v1");
    expect(comparableRuns([...full, small]).runs).toContain(small);
  });

  it("one very large run doesn't shut out runs on 100 cases or more", () => {
    const { leftOut } = comparableRuns([run(0.8, 1000), ...full, run(0.8, 100), run(0.8, 99)]);
    expect(leftOut.map((r) => r.cases)).toEqual([99]);
  });

  it("a long sitting by hand doesn't shut out full runs of a small dataset", () => {
    const small = times(6, () => run(0.9, 8));
    expect(comparableRuns([...small, byHand(0.8, 50)]).leftOut).toEqual([]);
  });
});

describe("a dataset that is only graded by hand has no full run to hold it against", () => {
  // Before a sitting was one run, every answer was a row without a number.
  const old = [...times(27, () => run(1)), ...times(3, () => run(0))];

  it("counts the old rows as one answer each, and compares all of them", () => {
    const log = [...old, byHand(0.25, 8)];
    expect(comparableRuns(log)).toEqual({ runs: log, leftOut: [] });
    expect(runSizes(log)(old[0])).toMatchObject({ cases: 1, share: 1 / 40, full: false });
    // Three right, one wrong, then 2 right of 8: 5 of 12, not 85% as with five full runs.
    expect(averageScore([run(1), run(1), run(1), run(0), byHand(0.25, 8)], log)).toBeCloseTo(
      5 / 12,
      10
    );
  });

  it("still leaves out single answers beside longer sittings, but no sitting of five", () => {
    const sittings = times(6, () => byHand(0.8, 50));
    const { leftOut } = comparableRuns([...sittings, byHand(0, 1), byHand(0, 4), byHand(0.4, 5)]);
    expect(leftOut.map((r) => r.cases)).toEqual([1, 4]);
    expect(comparableRuns(times(3, () => byHand(1, 1))).leftOut).toEqual([]);
  });

  it("doesn't take them for full runs once one says how large the dataset is", () => {
    const { runs, leftOut } = comparableRuns([...old, run(0.8, 200)]);
    expect(runs).toHaveLength(1);
    expect(leftOut).toHaveLength(30);
    expect(leftOutText(leftOut)).toContain("30 runs are left out");
    expect(leftOutText(leftOut)).toContain("they cover only 1 test case each.");
  });

  it("can't tell old rows apart when all were right: those stay full runs", () => {
    const right = times(4, () => run(1));
    expect(runSizes(right)(right[0])).toMatchObject({ cases: undefined, full: true });
    expect(comparableRuns([...right, byHand(0.4, 5)]).leftOut).toHaveLength(1);
  });

  it("counts answers graded by hand without a number as one", () => {
    const odd = { score: 1, dataset: "refunds-v2", gradedByHand: true };
    expect(runSizes([run(0.8, 200), odd])(odd)).toMatchObject({ cases: 1, comparable: false });
  });
});

describe("leftOutText", () => {
  it("says which run and why, and counts several", () => {
    expect(leftOutText([])).toBeNull();
    expect(leftOutText([run(0, 3)])).toBe(
      "1 run is left out of the regression check: it covers only 3 test cases of “refunds-v2”. A score on so few swings too far to compare with the other runs."
    );
    expect(leftOutText([run(0, 1)])).toContain("it covers only 1 test case of “refunds-v2”");
    expect(leftOutText([run(0, 3), run(0, 4)])).toBe(
      "2 runs are left out of the regression check: they cover only 3 to 4 test cases each. A score on so few swings too far to compare with the other runs."
    );
    expect(leftOutText([run(0, 3), run(0, 3)])).toContain("they cover only 3 test cases each.");
  });
});

describe("gradedRun: answers graded in a row are one run", () => {
  it("is their mean, and how many there are", () => {
    expect(gradedRun([1])).toEqual({ score: 1, cases: 1, gradedByHand: true });
    expect(gradedRun([1, 1, 1, 1, 0])).toMatchObject({ score: 0.8, cases: 5 });
    expect(gradedRun([1, 0, 1])).toMatchObject({ score: 0.6667, cases: 3 });
    expect(gradedRun([0.7, 0.7, 0.7])).toMatchObject({ score: 0.7, cases: 3 });
  });
});
