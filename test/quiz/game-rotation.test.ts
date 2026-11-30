/**
 * gameFromQuestions' fallback for an order question: when five shuffles in
 * a row come out in the right order, the right order rotates by one. A
 * shuffle that never moves anything forces that path here.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/utils/random", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/utils/random")>();
  return { ...real, shuffle: vi.fn(<T>(items: readonly T[]) => items.slice()) };
});

import { gameFromQuestions } from "@/lib/quiz/game";
import { shuffle } from "@/lib/utils/random";
import { order } from "./fixtures";

describe("an order question whose shuffles keep the right order", () => {
  it("tries five times, then rotates the right order by one", () => {
    vi.mocked(shuffle).mockClear();
    const g = gameFromQuestions([{ ...order, answer: [2, 0, 3, 1] }], {
      id: "g",
      title: "t",
      seed: 1,
    })!;
    expect(vi.mocked(shuffle)).toHaveBeenCalledTimes(5);
    expect(g.questions[0].order).toEqual([0, 3, 1, 2]);
  });
});
