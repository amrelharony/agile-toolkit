/**
 * What Sprint Planning draws from the plan: the sprint as a box being packed, the
 * velocity's range on its ruler, and the box of leftovers. Decorative, so these read
 * the places and the counts; the words have their own tests.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { LeftoverBox } from "@/app/(tools)/sprint-planning/leftover-box";
import { LoadBar, loadOf } from "@/app/(tools)/sprint-planning/load-bar";
import { velocityRange, velocityRangeText } from "@/app/(tools)/sprint-planning/view";
import type { NextSprint } from "@/lib/sprints/next-sprint";

const stories = (...points: number[]) => points.map((p, i) => ({ id: `s${i}`, points: p }));
const ends = (s: { left: number; width: number }) => [s.left, s.left + s.width];

describe("the sprint's box", () => {
  it("is as long as the target while the stories fit, each as long as its points", () => {
    const load = loadOf(stories(8, 3), 20)!;
    expect(load.target).toBe(100);
    expect(load.over).toBeNull();
    expect(load.kept).toBeNull();
    expect(load.stories.map(ends)).toEqual([
      [0, 40],
      [40, 55],
    ]);
  });

  it("is as long as the stories once they pass the target, which keeps its place", () => {
    const load = loadOf(stories(8, 13, 19), 30)!;
    expect(load.target).toBe(75);
    expect(ends(load.within)).toEqual([0, 75]);
    expect(ends(load.over!)).toEqual([75, 100]);
    expect(ends(load.stories[2])[1]).toBeCloseTo(100);
  });

  it("keeps the end the interrupt buffer takes, and nothing where it takes none", () => {
    expect(ends(loadOf(stories(5), 25, 20)!.kept!)).toEqual([80, 100]);
    expect(loadOf(stories(5), 25, 25)!.kept).toBeNull();
    expect(loadOf(stories(5), null, 20)!.kept).toBeNull();
  });

  it("has no flag without a target, and leaves out stories with no points", () => {
    const load = loadOf(stories(6, 0, 2, Number.NaN), null)!;
    expect(load.target).toBeNull();
    expect(load.stories).toHaveLength(2);
    expect(load.stories.map(ends)).toEqual([
      [0, 75],
      [75, 100],
    ]);
  });

  it("isn't drawn while there is nothing to measure, and stands empty before a story is in", () => {
    expect(loadOf([], null)).toBeNull();
    expect(loadOf(stories(0), 0)).toBeNull();
    const { container } = render(<LoadBar stories={[]} target={28} room={24} />);
    expect(container.querySelector("[data-load]")).toHaveAttribute("data-load", "0");
    expect(container.querySelector("[data-kept]")).not.toBeNull();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });

  it("writes the points on the slips only where the list below doesn't", () => {
    const slips = (small: boolean) =>
      Array.from(
        render(
          <LoadBar stories={stories(8, 3)} target={28} small={small} />
        ).container.querySelectorAll("[data-slip]")
      ).map((s) => s.textContent);
    expect(slips(false)).toEqual(["8", "3"]);
    expect(slips(true)).toEqual(["", ""]);
  });
});

describe("the velocity's range", () => {
  const next = (low80: number | null, high80: number | null): NextSprint => ({
    points: 30,
    low80,
    high80,
    count: 3,
    rangeCount: low80 === null ? 0 : 5,
    byLength: null,
  });

  it("is drawn where the words give one, and only there", () => {
    const cases: [NextSprint | null, number[], readonly [number, number] | null][] = [
      [next(28, 35), [30, 31, 33, 30], [28, 35]],
      [next(null, null), [28, 31, 35], [28, 35]],
      [next(null, null), [30, 30, 30], null],
      [next(null, null), [28, 35], null],
      [null, [28, 31, 35], null],
      [next(null, null), [], null],
    ];
    for (const [expected, recent, range] of cases) {
      expect(velocityRange(expected, recent)).toEqual(range);
      const words = velocityRangeText(expected, recent);
      if (range) {
        expect(words).toContain(String(range[0]));
        expect(words).toContain(String(range[1]));
      }
    }
  });
});

describe("the box of leftovers", () => {
  it("holds a slip for each story, five at the most", () => {
    const slips = (count: number) =>
      render(<LeftoverBox count={count} />).container.querySelectorAll("g").length;
    expect([0, 1, 4, 5, 12].map(slips)).toEqual([0, 1, 4, 5, 5]);
  });
});
