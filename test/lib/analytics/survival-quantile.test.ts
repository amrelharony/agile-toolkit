import { describe, expect, it } from "vitest";
import { kaplanMeier, medianSurvivalTime, survivalQuantile } from "@/lib/analytics/survival";
import { percentile } from "@/lib/sprints/metrics";

/**
 * The median and other quantiles off a Kaplan-Meier curve. With nothing
 * still waiting they are the nearest-rank ones every other tool quotes.
 */

const done = (...xs: number[]) => xs.map((duration) => ({ duration, event: true }));
const waiting = (...xs: number[]) => xs.map((duration) => ({ duration, event: false }));

describe("survivalQuantile", () => {
  it("is the nearest-rank quantile when nothing is waiting, at every size", () => {
    // (23/24) × (22/23) × … × (12/13) comes to 0.5000000000000001: the median
    // of 24 came out as the 13th value, not the 12th, and 77 more sizes to 300.
    for (let n = 1; n <= 300; n++) {
      const xs = Array.from({ length: n }, (_, i) => i + 1);
      const curve = kaplanMeier(done(...xs));
      expect(medianSurvivalTime(curve), `median of ${n}`).toBe(percentile(xs, 50));
      expect(survivalQuantile(curve, 0.85), `P85 of ${n}`).toBe(percentile(xs, 85));
    }
  });

  it("counts the waiting ones as longer than they've waited", () => {
    // Done at 1, 2 and 3; two more still waiting at 1.5 and 10. By hand:
    // 4/5 past 1, × 2/3 past 2 = 0.53, × 1/2 past 3 = 0.27: half by 3.
    const curve = kaplanMeier([...done(1, 2, 3), ...waiting(1.5, 10)]);
    expect(curve.map((p) => Number(p.survival.toFixed(2)))).toEqual([1, 0.8, 0.53, 0.27]);
    expect(medianSurvivalTime(curve)).toBe(3);
    // Over the finished ones alone it reads 2.
    expect(medianSurvivalTime(kaplanMeier(done(1, 2, 3)))).toBe(2);
  });

  it("has no median while fewer than half got there", () => {
    expect(medianSurvivalTime(kaplanMeier([...done(1, 2), ...waiting(9, 9, 9)]))).toBeNull();
    expect(survivalQuantile(kaplanMeier([]), 0.5)).toBeNull();
  });
});
