import { describe, expect, it } from "vitest";
import { splitSeconds } from "@/lib/timer/split";
import { splitSeconds as fromCeremonyTimer } from "@/app/(tools)/ceremony-timer/agenda";

/** A time-box split by weight into whole seconds that add up exactly. */

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("splitSeconds", () => {
  it("splits a retro's hour and 90 minutes into whole minutes", () => {
    expect(splitSeconds(3600, [1, 3, 2, 2, 1])).toEqual([420, 1200, 780, 780, 420]);
    expect(splitSeconds(5400, [1, 3, 2, 2, 1])).toEqual([600, 1800, 1200, 1200, 600]);
  });

  it("always adds up to the total", () => {
    for (const total of [0, 59, 60, 61, 90, 125, 900, 3599, 3600, 7261]) {
      for (const weights of [[1], [1, 1], [1, 2, 3], [5, 1, 1, 1], [0.5, 0.25, 0.25]]) {
        const parts = splitSeconds(total, weights);
        expect(parts).toHaveLength(weights.length);
        expect(sum(parts)).toBe(total);
        expect(parts.every((p) => Number.isInteger(p) && p >= 0)).toBe(true);
      }
    }
  });

  it("falls back to half minutes, then seconds, when minutes can't give each part one", () => {
    // 90 s over 3 parts: half minutes each.
    expect(splitSeconds(90, [1, 1, 1])).toEqual([30, 30, 30]);
    // 61 s: seconds.
    expect(sum(splitSeconds(61, [1, 1]))).toBe(61);
  });

  it("gives a light part at least one unit when the total allows it", () => {
    const parts = splitSeconds(600, [100, 1, 1]);
    expect(parts.every((p) => p >= 60)).toBe(true);
    expect(sum(parts)).toBe(600);
  });

  it("treats weights that aren't positive numbers as equal shares", () => {
    expect(splitSeconds(600, [0, 0])).toEqual([300, 300]);
    expect(splitSeconds(600, [Number.NaN, -1])).toEqual([300, 300]);
  });

  it("returns nothing for no weights, and zeros for a bad total", () => {
    expect(splitSeconds(600, [])).toEqual([]);
    expect(splitSeconds(Number.NaN, [1, 1])).toEqual([0, 0]);
    expect(splitSeconds(-30, [1, 1])).toEqual([0, 0]);
  });

  it("is the same function the Ceremony Timer's agenda re-exports", () => {
    expect(fromCeremonyTimer).toBe(splitSeconds);
  });
});
