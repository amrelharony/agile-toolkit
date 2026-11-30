/**
 * The quiz's caps and kinds (lib/quiz/limits.ts): a leaf with no imports,
 * its defaults inside its own lists, and the poll floor the same as the
 * anonymous-sample floor.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  QUIZ_BOARD_MODES,
  QUIZ_CAPS,
  QUIZ_DEFAULT_BOARD,
  QUIZ_DEFAULT_SECONDS,
  QUIZ_ITEM_KINDS,
  QUIZ_POLL_MIN_ANSWERS,
  QUIZ_SECONDS_CHOICES,
} from "@/lib/quiz/limits";

describe("quiz limits", () => {
  it("is a leaf: no imports at all", () => {
    const src = readFileSync(path.resolve(__dirname, "../../src/lib/quiz/limits.ts"), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\brequire\(/);
  });

  it("holds the five kinds and three board modes", () => {
    expect(QUIZ_ITEM_KINDS).toEqual(["single", "multi", "truefalse", "order", "poll"]);
    expect(QUIZ_BOARD_MODES).toEqual(["each", "end", "never"]);
  });

  it("shows the leaderboard at the end by default (Decision D1)", () => {
    expect(QUIZ_DEFAULT_BOARD).toBe("end");
    expect(QUIZ_BOARD_MODES).toContain(QUIZ_DEFAULT_BOARD);
  });

  it("offers no time limit, and defaults to 30 seconds", () => {
    expect(QUIZ_SECONDS_CHOICES).toContain(0);
    expect(QUIZ_DEFAULT_SECONDS).toBe(30);
    expect(QUIZ_SECONDS_CHOICES).toContain(QUIZ_DEFAULT_SECONDS);
  });

  it("hides a poll's picks below the anonymous-sample floor", () => {
    expect(QUIZ_POLL_MIN_ANSWERS).toBe(MIN_SAMPLE.anonymous);
  });

  it("keeps a game inside a quiz and options inside A to F", () => {
    expect(QUIZ_CAPS.gameItems).toBeLessThanOrEqual(QUIZ_CAPS.bankItems);
    expect(QUIZ_CAPS.minOptions).toBe(2);
    expect(QUIZ_CAPS.maxOptions).toBe(6);
  });
});
