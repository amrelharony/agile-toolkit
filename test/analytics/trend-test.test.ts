import { describe, expect, it } from "vitest";
import { mannKendall } from "@/lib/analytics/trend-test";

/** Every order of `values` (repeats and all), by brute force. */
function* orders(values: number[]): Generator<number[]> {
  if (values.length <= 1) {
    yield values;
    return;
  }
  for (let i = 0; i < values.length; i++) {
    for (const rest of Array.from(orders([...values.slice(0, i), ...values.slice(i + 1)]))) {
      yield [values[i], ...rest];
    }
  }
}

const sOf = (x: number[]) => {
  let s = 0;
  for (let i = 0; i < x.length; i++)
    for (let j = i + 1; j < x.length; j++) s += Math.sign(x[j] - x[i]);
  return s;
};

const bruteP = (x: number[]) => {
  let far = 0;
  let all = 0;
  for (const o of Array.from(orders(x))) {
    all++;
    if (Math.abs(sOf(o)) >= Math.abs(sOf(x))) far++;
  }
  return far / all;
};

describe("mannKendall on short series", () => {
  it("REGRESSION: six quarters that only rise are a trend", () => {
    // 2 of the 720 orders are as steady; the old floor of 10 points said "none".
    const r = mannKendall([1, 2, 3, 4, 5, 6]);
    expect(r).toMatchObject({ s: 15, trend: "up", significant: true });
    expect(r.pValue).toBeCloseTo(2 / 720, 12);
    expect(mannKendall([6, 5, 4, 3, 2, 1]).trend).toBe("down");
  });

  it("matches the published exact tail: n = 8, S = 16 is one-sided 0.031", () => {
    // Hollander & Wolfe's table of Kendall's S.
    expect(mannKendall([1, 2, 3, 4, 8, 7, 6, 5]).s).toBe(16);
    expect(mannKendall([1, 2, 3, 4, 8, 7, 6, 5]).pValue / 2).toBeCloseTo(0.0305, 3);
  });

  it("equals counting every order, with and without repeated values", () => {
    for (const x of [
      [3, 1, 4, 2, 5],
      [1, 1, 2, 2, 3],
      [0, 0, 0, 1, 2, 2],
      [0, 2, 1, 2, 3, 3, 4],
      [5, 5, 5, 5, 5, 4],
      [2, 1, 2, 1, 2, 1, 3],
    ]) {
      expect(mannKendall(x).pValue, x.join(",")).toBeCloseTo(bruteP(x), 12);
    }
  });

  it("raises a false alarm on at most 5% of orders", () => {
    for (const values of [
      [1, 2, 3, 4, 5],
      [1, 2, 3, 4, 5, 6],
      [0, 0, 1, 1, 2, 3],
      [1, 2, 3, 4, 5, 6, 7],
    ]) {
      let alarms = 0;
      let all = 0;
      for (const o of Array.from(orders(values))) {
        all++;
        if (mannKendall(o).significant) alarms++;
      }
      expect(alarms / all).toBeLessThanOrEqual(0.05);
    }
  });

  it("every value the same is no trend, at any length", () => {
    for (const n of [5, 6, 10, 11, 26]) {
      const r = mannKendall(Array(n).fill(2));
      expect(r).toMatchObject({ s: 0, z: 0, trend: "none" });
      expect(r.pValue).toBeCloseTo(1, 6);
    }
  });

  it("says nothing below five points", () => {
    expect(mannKendall([1, 2, 3, 4])).toMatchObject({ pValue: 1, significant: false });
  });
});

describe("mannKendall past ten points", () => {
  it("keeps its p-value when no value repeats", () => {
    // S = 11, variance 11·10·27 / 18 = 165.
    const r = mannKendall([4, 9, 2, 7, 11, 1, 5, 10, 8, 3, 12]);
    expect(r.s).toBe(11);
    expect(r.z).toBeCloseTo(10 / Math.sqrt(165), 12);
    expect(r.pValue).toBeCloseTo(0.4363, 3);
  });

  it("REGRESSION: corrects for repeated counts, which hid a trend", () => {
    // Incidents a week, from mostly none to one every week.
    const r = mannKendall([0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1]);
    expect(r.s).toBe(28);
    // Variance 212.67 with no correction gave p = 0.064 and "no trend".
    expect(r.z).toBeCloseTo(27 / Math.sqrt(156), 12);
    expect(r.pValue).toBeCloseTo(0.0306, 4);
    expect(r.trend).toBe("up");
  });
});
