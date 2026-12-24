/**
 * The Pareto chart's "vital few" (lib/root-cause/pareto): named only when
 * the counts differ by more than chance, never splitting a tie, and with a
 * sentence that says why when there are none.
 */

import { describe, expect, it } from "vitest";
import { chiSquareSf, chiSquareSf1 } from "@/lib/analytics/distributions";
import { paretoRows, paretoSummary, vitalFew } from "@/lib/root-cause/pareto";
import { createRng } from "@/lib/utils/random";
import type { RootCauseCause } from "@/lib/stores/workspace-types";

const causes = (counts: number[]): RootCauseCause[] =>
  counts.map((count, i) => ({
    id: `c${i}`,
    category: "Tools",
    text: String.fromCharCode(65 + i),
    count,
  }));
const says = (...counts: number[]) => paretoSummary(paretoRows(causes(counts)));
const vital = (...counts: number[]) =>
  paretoRows(causes(counts))
    .filter((r) => r.vital)
    .map((r) => r.text);

describe("the chi-square upper tail", () => {
  it("matches the published 5% and 1% points", () => {
    // NIST/SEMATECH e-Handbook, table 1.3.6.7.4.
    for (const [x, df, p] of [
      [3.841, 1, 0.05],
      [5.991, 2, 0.05],
      [7.815, 3, 0.05],
      [11.07, 5, 0.05],
      [18.307, 10, 0.05],
      [79.082, 60, 0.05],
      [15.086, 5, 0.01],
      [88.379, 60, 0.01],
    ]) {
      expect(chiSquareSf(x, df)).toBeCloseTo(p, 4);
    }
  });

  it("agrees with the one-degree version, and handles the edges", () => {
    for (const x of [0.1, 1, 4, 25]) expect(chiSquareSf(x, 1)).toBe(chiSquareSf1(x));
    expect(chiSquareSf(0, 4)).toBe(1);
    expect(chiSquareSf(5000, 9)).toBe(0);
    expect(chiSquareSf(3, 0)).toBeNaN();
    expect(chiSquareSf(3, 2.5)).toBeNaN();
    expect(chiSquareSf(NaN, 3)).toBeNaN();
  });
});

describe("a vital few", () => {
  it("is named when it's there", () => {
    expect(says(20, 3, 2, 1, 1)).toBe("2 of 5 causes account for 85% of the counts: “A” and “B”.");
    expect(says(8, 1, 1)).toBe("One cause accounts for 80% of the counts: “A”.");
    // One cause with half the counts stands out though no few reach 80%.
    expect(says(12, 3, 3, 3, 3)).toBe("One cause accounts for 50% of the counts: “A”.");
    expect(says(9, 8, 1, 1, 1, 1, 1, 1)).toBe(
      "2 of 8 causes account for 74% of the counts: “A” and “B”."
    );
  });

  it("isn't named for causes nobody counted: each starts at 1", () => {
    expect(says(1, 1, 1, 1, 1)).toBe(
      "No few causes stand out: all 5 are level. Count how often each one happens to rank them."
    );
    expect(vital(1, 1, 1, 1, 1)).toEqual([]);
    expect(says(7, 7, 7)).toBe(
      "No few causes stand out: all 3 are level. Weigh them all, or sort them another way."
    );
  });

  it("isn't named while the gaps could be chance", () => {
    expect(says(6, 2, 2, 2, 2)).toBe(
      "No few causes stand out yet: “A” leads with 6 of 14 counts, and a gap that size can be chance. Keep counting before you pick."
    );
    expect(says(4, 4, 4, 3, 3, 3)).toContain("yet: 3 causes lead with 4 each of 21 counts");
    expect(says(3, 3, 1)).toContain("yet: “A” and “B” lead with 3 each of 7 counts");
    expect(says(2, 1)).toMatch(/^No cause stands out yet: “A” leads with 2 of 3 counts/);
    // The same shape with five times the counts is more than chance.
    expect(says(30, 10, 10, 10, 10)).toBe("One cause accounts for 43% of the counts: “A”.");
  });

  it("isn't named when the counts fall off with no clear step", () => {
    expect(says(30, 25, 20, 16, 12, 9)).toBe(
      "No few causes stand out: the biggest, “A”, holds 27% of the counts. Weigh them all, or sort them another way."
    );
    expect(says(30, 30, 20, 16, 12, 9)).toContain(
      "“A” and “B” are the biggest, with 26% of the counts each."
    );
  });

  it("is never more than half of the causes", () => {
    // The first four of these seven reach 80%, but four of seven aren't a few.
    expect(says(14, 6, 5, 4, 3, 2, 1)).toBe("One cause accounts for 40% of the counts: “A”.");
    expect(says(20, 15, 10, 3, 2, 1, 1)).toBe(
      "3 of 7 causes account for 87% of the counts: “A”, “B” and “C”."
    );
    expect(says(9, 5, 2, 1, 1, 1)).toBe(
      "3 of 6 causes account for 84% of the counts: “A”, “B” and “C”."
    );
    expect(says(10, 9, 1)).toBe(
      "No few causes stand out: the biggest, “A”, holds 50% of the counts. Weigh them all, or sort them another way."
    );
    // Of two, one is half.
    expect(says(16, 4)).toBe("One cause accounts for 80% of the counts: “A”.");
  });

  it("never splits a tie", () => {
    const rng = createRng(11);
    for (let i = 0; i < 2000; i++) {
      const counts = Array.from({ length: 2 + Math.floor(rng() * 9) }, () =>
        Math.ceil(rng() ** 4 * 40)
      ).sort((a, b) => b - a);
      const few = vitalFew(counts);
      if (typeof few !== "number") continue;
      expect(few).toBeGreaterThanOrEqual(1);
      expect(few, counts.join()).toBeLessThanOrEqual(counts.length / 2);
      expect(counts[few], counts.join()).toBeLessThan(counts[few - 1]);
    }
  });

  it("is rarely found in level causes, and often in uneven ones", () => {
    const rng = createRng(2026);
    const share = (weights: number[], counted: number) => {
      const total = weights.reduce((a, b) => a + b, 0);
      let named = 0;
      for (let i = 0; i < 1000; i++) {
        const counts = weights.map(() => 0);
        for (let j = 0; j < counted; j++) {
          let u = rng() * total;
          let k = 0;
          while (k < weights.length - 1 && (u -= weights[k]) > 0) k++;
          counts[k]++;
        }
        const seen = counts.filter((c) => c > 0).sort((a, b) => b - a);
        if (typeof vitalFew(seen) === "number" && seen.length > 1) named++;
      }
      return named / 1000;
    };
    const level = [1, 1, 1, 1, 1, 1];
    for (const counted of [6, 10, 15, 25, 50]) expect(share(level, counted)).toBeLessThan(0.05);
    // Two causes behind 75% of the problem.
    expect(share([40, 35, 7, 6, 6, 6], 25)).toBeGreaterThan(0.8);
    expect(share([40, 35, 7, 6, 6, 6], 50)).toBeGreaterThan(0.95);
  });
});

describe("amounts that aren't counts", () => {
  it("skip the check against chance", () => {
    expect(vitalFew([4, 1, 0.5, 0.5], true)).toBe("chance");
    expect(vitalFew([4, 1, 0.5, 0.5], false)).toBe(2);
    expect(vitalFew([2.5, 2.5, 2.5], false)).toBe("level");
  });
});
