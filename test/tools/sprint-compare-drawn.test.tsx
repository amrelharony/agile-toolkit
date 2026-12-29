/**
 * What Sprint Comparison draws from the scores: each sprint's own shape, a tube with ten
 * places for each score, and the ring round the best one. Decorative, so these read the
 * places; the words have their own tests.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ScoreMeter, SprintShape, shapeOf } from "@/app/(tools)/sprint-compare/sprint-shape";
import { DIMENSIONS, bestScores, type CompareRow } from "@/app/(tools)/sprint-compare/view";
import type { SprintScores } from "@/lib/sprints/compare";

/** Six scores in the dimensions' order; null = not scored. */
const scoresOf = (...values: (number | null)[]): SprintScores =>
  Object.fromEntries(
    DIMENSIONS.map((dim, i) => [dim, { value: values[i] ?? null }])
  ) as unknown as SprintScores;
const rowOf = (...values: (number | null)[]) => ({ scores: scoresOf(...values) }) as CompareRow;

describe("a sprint's own shape", () => {
  it("has a corner for each score, as far out as the score is high", () => {
    const [top, right] = shapeOf(scoresOf(10, 5, 1, 1, 1, 1));
    // Velocity straight up on the rim, Quality halfway along the next spoke.
    expect(top[0]).toBeCloseTo(32);
    expect(top[1]).toBeCloseTo(4);
    expect(Math.hypot(right[0] - 32, right[1] - 32)).toBeCloseTo(14);
  });

  it("leaves out what has no score, and never leaves the web", () => {
    expect(shapeOf(scoresOf(8, null, 6, null, 4, 2))).toHaveLength(4);
    expect(shapeOf(scoresOf())).toEqual([]);
    const [over] = shapeOf(scoresOf(40));
    expect(Math.hypot(over[0] - 32, over[1] - 32)).toBeCloseTo(28);
  });

  it("is a dashed empty web without a score, and hidden from screen readers", () => {
    const { container } = render(<SprintShape scores={scoresOf()} color="var(--sub)" />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("data-shape", "0");
    expect(container.querySelector("[stroke-dasharray]")).not.toBeNull();
    expect(container.querySelector("circle")).toBeNull();
  });
});

describe("a score's tube", () => {
  const fillOf = (value: number | null) =>
    render(
      <ScoreMeter value={value} color="var(--chart-1)" />
    ).container.querySelector<HTMLElement>(".meter-fill");

  it("is filled out of ten", () => {
    expect(fillOf(7.3)?.style.width).toBe("73%");
    expect(fillOf(10)?.style.width).toBe("100%");
  });

  it("has nothing in it while it isn't scored", () => {
    expect(fillOf(null)).toBeNull();
  });
});

describe("the best score of a dimension", () => {
  it("is the highest, and a tie rings each of them", () => {
    const best = bestScores([rowOf(8, 3), rowOf(9.5, null), rowOf(9.5, 7.8)]);
    expect(best).toEqual({ Velocity: 9.5, Quality: 7.8 });
  });

  it("isn't named when there is nothing to beat", () => {
    expect(bestScores([])).toEqual({});
    expect(bestScores([rowOf(8, 8)])).toEqual({});
    // One score among several sprints, or all the same.
    expect(bestScores([rowOf(8, 6), rowOf(null, 6)])).toEqual({});
  });
});
