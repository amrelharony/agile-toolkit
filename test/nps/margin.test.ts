import { describe, expect, it } from "vitest";
import { csatMove, csatRange, npsMove, npsRange } from "@/lib/nps/margin";

// Lewis and Sauro's worked example: https://measuringu.com/nps-significance-test/
const goToMeeting = { n: 36, detractors: 8, promoters: 15 };
const webEx = { n: 31, detractors: 12, promoters: 7 };

describe("NPS", () => {
  it("matches the published worked example: a move of 33 points, 90% range 3 to 62", () => {
    const move = npsMove(webEx, goToMeeting);
    expect(move?.clear).toBe(true);
    // They round each step (0.03 to 0.62); unrounded it is 3 to 62.
    expect(Math.abs((move?.low ?? 0) - 3)).toBeLessThanOrEqual(1);
    expect(Math.abs((move?.high ?? 0) - 62)).toBeLessThanOrEqual(1);
    expect(npsMove(goToMeeting, webEx)?.high).toBe(-(move?.low ?? 0));
  });

  it("does not call a 40-point move on ten answers each clear", () => {
    const from = { n: 10, promoters: 2, detractors: 4 }; // −20
    const to = { n: 10, promoters: 4, detractors: 2 }; // +20
    expect(npsMove(from, to)?.clear).toBe(false);
  });

  it("calls the same move clear on 100 answers each", () => {
    const from = { n: 100, promoters: 20, detractors: 40 };
    const to = { n: 100, promoters: 40, detractors: 20 };
    expect(npsMove(from, to)?.clear).toBe(true);
  });

  it("keeps a range when every answer agrees, and stays on the scale", () => {
    const r = npsRange({ n: 10, promoters: 10, detractors: 0 });
    expect(r?.high).toBe(100);
    expect(r?.low).toBeLessThan(90);
    expect(npsRange({ n: 0, promoters: 0, detractors: 0 })).toBeNull();
    expect(npsMove({ n: 0, promoters: 0, detractors: 0 }, goToMeeting)).toBeNull();
  });
});

describe("CSAT", () => {
  it("gives the Agresti-Coull range", () => {
    // 8 of 10: centre (8 + 1.353) / 12.706 = 0.736, half 1.645 x sqrt(0.736 x 0.264 / 12.706).
    expect(csatRange({ n: 10, satisfied: 8 })).toEqual({ low: 53, high: 94 });
    expect(csatRange({ n: 0, satisfied: 0 })).toBeNull();
  });

  it("tells a move from noise by how many answered", () => {
    expect(csatMove({ n: 10, satisfied: 6 }, { n: 10, satisfied: 8 })?.clear).toBe(false);
    expect(csatMove({ n: 200, satisfied: 120 }, { n: 200, satisfied: 160 })?.clear).toBe(true);
  });
});
