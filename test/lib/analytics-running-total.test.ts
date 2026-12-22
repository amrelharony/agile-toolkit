import { describe, expect, it } from "vitest";
import { runningTotal, t80 } from "@/lib/analytics/next-value";

describe("runningTotal", () => {
  it("carries the average change on, inside a range that widens with distance", () => {
    // 4, 6, 5, 5 a day.
    const one = runningTotal([0, 4, 10, 15, 20], 1);
    const four = runningTotal([0, 4, 10, 15, 20], 4);
    expect(one?.value).toBe(25);
    expect(four?.value).toBe(40);
    // s = 0.816, t = 1.638: 1.638 x 0.816 x sqrt(4 + 16/4) = 3.78.
    expect(four?.high80).toBeCloseTo(43.78, 2);
    expect(four?.low80).toBeCloseTo(36.22, 2);
    const width = (f: typeof one) => (f?.high80 ?? 0) - (f?.low80 ?? 0);
    expect(width(four)).toBeGreaterThan(width(one) * 2);
  });

  it("works for a total that falls, and needs three changes", () => {
    expect(runningTotal([40, 35, 30, 25], 2)?.value).toBe(15);
    expect(runningTotal([40, 35, 30], 2)).toBeNull();
    expect(runningTotal([40, 35, 30, 25], 0)).toBeNull();
  });

  it("reads t past its table close to the published values", () => {
    expect(t80(3)).toBe(1.638);
    expect(t80(15)).toBeCloseTo(1.341, 2);
    expect(t80(30)).toBeCloseTo(1.31, 2);
  });
});
