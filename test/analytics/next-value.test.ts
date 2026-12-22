import { describe, expect, it } from "vitest";
import { NEXT_VALUE_WINDOW, nextValue } from "@/lib/analytics/next-value";

describe("nextValue", () => {
  it("is the mean with a t prediction interval", () => {
    // 20, 30, 40, 30: mean 30, s = √(200/3) = 8.165; t(3) = 1.638; × √1.25.
    const r = nextValue([20, 30, 40, 30])!;
    expect(r.value).toBe(30);
    expect(r.high80).toBeCloseTo(30 + 1.638 * 8.165 * Math.sqrt(1.25), 2);
    expect(r.low80).toBeCloseTo(30 - 1.638 * 8.165 * Math.sqrt(1.25), 2);
    expect(r.n).toBe(4);
  });

  it("reads the latest six, gives no range under three, and never goes below 0", () => {
    expect(nextValue([500, 500, 10, 10, 10, 10, 10, 10])).toEqual({
      value: 10,
      low80: 10,
      high80: 10,
      n: NEXT_VALUE_WINDOW,
    });
    expect(nextValue([8, 12])).toEqual({ value: 10, low80: null, high80: null, n: 2 });
    expect(nextValue([0, 0, 12])!.low80).toBe(0);
    expect(nextValue([])).toBeNull();
    expect(nextValue([Number.NaN, 7])!.value).toBe(7);
  });

  it("holds about 80% of the time on a steady team, from four periods on", () => {
    let a = 7;
    const rand = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const points = () =>
      30 + 6 * Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
    for (const n of [4, 6, 10]) {
      let held = 0;
      for (let k = 0; k < 4000; k++) {
        const r = nextValue(Array.from({ length: n }, points))!;
        const y = points();
        if (y >= r.low80! && y <= r.high80!) held++;
      }
      expect(held / 4000).toBeGreaterThan(0.77);
      expect(held / 4000).toBeLessThan(0.83);
    }
  });
});
