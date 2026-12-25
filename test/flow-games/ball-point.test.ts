// @vitest-environment node
/**
 * Ball pass: a round's checks, the best round, the change from round 1,
 * each round's estimate error and the takeaway.
 */

import { describe, expect, it } from "vitest";
import {
  BALL_STEPS,
  ballSummary,
  ballTakeaway,
  estimateError,
  validateBallRound,
} from "@/lib/flow-games/ball-point";
import type { BallRound } from "@/lib/flow-games/state";

const rounds: BallRound[] = [
  { n: 1, estimate: 20, actual: 12, dropped: 6 },
  { n: 2, estimate: 25, actual: 22 },
  { n: 3, estimate: 30, actual: 34 },
  { n: 4, estimate: 40, actual: 41 },
  { n: 5, estimate: 45, actual: 48 },
];

describe("validateBallRound", () => {
  it("keeps counts and a one-line change", () => {
    expect(validateBallRound({ estimate: 20, change: "  Stand in   a circle " })).toEqual({
      ok: true,
      round: { estimate: 20, change: "Stand in a circle" },
    });
    expect(validateBallRound({ actual: 0, dropped: 0 })).toEqual({
      ok: true,
      round: { actual: 0, dropped: 0 },
    });
  });

  it("refuses counts out of range, a long change and an empty round", () => {
    expect(validateBallRound({ actual: 1000 })).toMatchObject({ ok: false });
    expect(validateBallRound({ estimate: 2.5 })).toMatchObject({ ok: false });
    expect(validateBallRound({ change: "x".repeat(141) })).toMatchObject({ ok: false });
    expect(validateBallRound({})).toMatchObject({ ok: false });
    expect(validateBallRound({ change: "   " })).toMatchObject({ ok: false });
  });
});

describe("the rounds compared", () => {
  it("finds the best round, the change from round 1 and each estimate's error", () => {
    expect(rounds.map(estimateError)).toEqual([-8, -3, 4, 1, 3]);
    expect(estimateError({ n: 1, actual: 4 })).toBeNull();
    const s = ballSummary(rounds);
    expect(s.best?.n).toBe(5);
    expect(s.changeFromFirst).toBe(36);
    expect(s.meanError).toBe(3.8);
    expect(ballSummary([]).best).toBeNull();
  });

  it("says it in a sentence", () => {
    expect(ballTakeaway(rounds)).toBe(
      "The best round was round 5 with 48 balls, 36 more than round 1. Estimates were off by 3.8 balls on average."
    );
    expect(ballTakeaway([{ n: 1, actual: 1 }])).toBe("Round 1 passed the most: 1 ball.");
    expect(ballTakeaway([{ n: 1, estimate: 5 }])).toBe("");
  });

  it("names every round that ties for the most, and none when no ball was passed", () => {
    const of = (...counts: number[]) => counts.map((actual, i) => ({ n: i + 1, actual }));
    expect(ballTakeaway(of(2, 2, 1))).toBe("Rounds 1 and 2 passed the most: 2 balls each.");
    expect(ballTakeaway(of(2, 5, 5))).toBe(
      "Rounds 2 and 3 passed the most: 5 balls each, 3 more than round 1."
    );
    expect(ballTakeaway(of(0, 0))).toBe("No ball has been passed yet.");
  });

  it("plans, plays and improves on the step timer", () => {
    expect(BALL_STEPS.map((s) => [s.label, s.seconds])).toEqual([
      ["Plan", 120],
      ["Play", 120],
      ["Improve", 60],
    ]);
  });
});
