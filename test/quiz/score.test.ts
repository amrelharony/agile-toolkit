/**
 * lib/quiz/score.ts: every kind's scoring with partial credit, the speed
 * formula (only fully right, speed on, with a time limit), the
 * leaderboard's order with shared ranks, and board names.
 */

import { describe, expect, it } from "vitest";
import { QUIZ_POINTS, boardName, rankRows, scoreAnswer } from "@/lib/quiz/score";
import { multi, order, poll, single, truefalse } from "./fixtures";

describe("scoreAnswer", () => {
  it("scores single and true or false as right or not", () => {
    expect(scoreAnswer(single, [0])).toEqual({ fraction: 1, right: true, points: 1000 });
    expect(scoreAnswer(single, [1])).toEqual({ fraction: 0, right: false, points: 0 });
    expect(scoreAnswer(single, [0, 1])).toEqual({ fraction: 0, right: false, points: 0 });
    expect(scoreAnswer(truefalse, [1]).right).toBe(true);
    expect(scoreAnswer(truefalse, [0]).right).toBe(false);
  });

  it("gives a multi partial credit: right picks less wrong ones, over the right options", () => {
    // Right: 0 and 2.
    expect(scoreAnswer(multi, [0, 2])).toEqual({ fraction: 1, right: true, points: 1000 });
    expect(scoreAnswer(multi, [0])).toEqual({ fraction: 0.5, right: false, points: 500 });
    expect(scoreAnswer(multi, [0, 1])).toEqual({ fraction: 0, right: false, points: 0 });
    expect(scoreAnswer(multi, [0, 2, 3]).fraction).toBe(0.5);
    expect(scoreAnswer(multi, [1, 3])).toEqual({ fraction: 0, right: false, points: 0 });
    expect(scoreAnswer(multi, [0, 0, 2]).right).toBe(true);
  });

  it("scores an order by the share of options in their right place", () => {
    expect(scoreAnswer(order, [0, 1, 2, 3])).toEqual({ fraction: 1, right: true, points: 1000 });
    expect(scoreAnswer(order, [0, 1, 3, 2])).toEqual({ fraction: 0.5, right: false, points: 500 });
    expect(scoreAnswer(order, [3, 2, 1, 0]).fraction).toBe(0);
    expect(scoreAnswer(order, [1, 2, 3, 0]).fraction).toBe(0);
  });

  it("gives a poll no points and no right answer", () => {
    expect(scoreAnswer(poll, [0])).toEqual({ fraction: 0, right: false, points: 0 });
  });

  it("adds speed points only when fully right, with speed on and a time limit", () => {
    const fast = { speed: true, elapsedMs: 2_000, limitMs: 20_000 };
    expect(scoreAnswer(single, [0], fast).points).toBe(1000 + Math.round(500 * 0.9));
    expect(scoreAnswer(single, [0], { ...fast, elapsedMs: 0 }).points).toBe(
      QUIZ_POINTS.base + QUIZ_POINTS.speed
    );
    expect(scoreAnswer(single, [0], { ...fast, elapsedMs: 25_000 }).points).toBe(1000);
    expect(scoreAnswer(single, [0], { ...fast, speed: false }).points).toBe(1000);
    expect(scoreAnswer(single, [0], { ...fast, limitMs: 0 }).points).toBe(1000);
    expect(scoreAnswer(multi, [0], fast).points).toBe(500);
    expect(scoreAnswer(single, [0], { speed: true, limitMs: 20_000 }).points).toBe(1000);
  });
});

describe("rankRows", () => {
  it("orders by points, then right answers, then name", () => {
    const rows = rankRows([
      { name: "Zed", points: 900, right: 1 },
      { name: "Ann", points: 2000, right: 2 },
      { name: "Bea", points: 900, right: 2 },
      { name: "Cal", points: 900, right: 2 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Ann", "Bea", "Cal", "Zed"]);
  });

  it("shares a rank on a tie and skips the next one: 1, 1, 3", () => {
    const rows = rankRows([
      { name: "Bea", points: 1000, right: 1 },
      { name: "Ann", points: 1000, right: 1 },
      { name: "Cal", points: 500, right: 1 },
      { name: "Dee", points: 500, right: 0 },
    ]);
    expect(rows.map((r) => [r.name, r.rank])).toEqual([
      ["Ann", 1],
      ["Bea", 1],
      ["Cal", 3],
      ["Dee", 4],
    ]);
  });

  it("keeps each row's other fields and leaves the input alone", () => {
    const input = [
      { id: "m2", name: "Bo", points: 1, right: 0, gain: 1 },
      { id: "m1", name: "Al", points: 2, right: 1, gain: 2 },
    ];
    const rows = rankRows(input);
    expect(rows[0]).toEqual({ id: "m1", name: "Al", points: 2, right: 1, gain: 2, rank: 1 });
    expect(input[0].id).toBe("m2");
  });
});

describe("boardName", () => {
  it("adds (2), (3) … to a name already on the board", () => {
    expect(boardName("Sam", [])).toBe("Sam");
    expect(boardName("Sam", ["Ann"])).toBe("Sam");
    expect(boardName("Sam", ["Sam"])).toBe("Sam (2)");
    expect(boardName("Sam", ["Sam", "Sam (2)"])).toBe("Sam (3)");
    expect(boardName("sam", new Set(["Sam"]))).toBe("sam (2)");
  });
});
