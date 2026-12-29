/**
 * The Management Kit's drawings, where a place or a length is worked out from
 * what the team said: the seven-level rail and its counters, the lines between
 * two sorts, the split of less, same and more, and the small celebration grids.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GridThumb, dotsIn } from "@/app/(tools)/management-kit/grid-thumb";
import {
  IN_A_ROUND,
  LevelRail,
  ON_A_RAIL,
  levelAt,
  stackHeights,
} from "@/app/(tools)/management-kit/level-track";
import { ChangeSplit, SlopeLines, slopesOf } from "@/app/(tools)/management-kit/motivator-art";
import type { GridCell } from "@/lib/retro/celebration-grid";

describe("the seven-level rail", () => {
  it("puts each level in the middle of its seventh", () => {
    const at = [1, 2, 3, 4, 5, 6, 7].map(levelAt);
    expect(at[3]).toBeCloseTo(50);
    expect(at[0]).toBeCloseTo(100 / 14);
    expect(at[6]).toBeCloseTo(100 - 100 / 14);
    at.slice(1).forEach((v, i) => expect(v - at[i]).toBeCloseTo(100 / 7));
  });

  it("raises a stack by the same for every pick, and never past its room", () => {
    for (const size of [ON_A_RAIL, IN_A_ROUND]) {
      expect(stackHeights([0, 0, 0, 0, 0, 0, 0], size).heights).toEqual([0, 0, 0, 0, 0, 0, 0]);
      const { step, heights } = stackHeights([1, 2, 3, 0, 0, 0, 0], size);
      expect(heights[0]).toBe(size.h);
      expect(heights[1] - heights[0]).toBeCloseTo(step);
      expect(heights[2] - heights[1]).toBeCloseTo(step);
      const many = stackHeights([200, 100, 1, 0, 0, 0, 0], size);
      expect(many.heights[0]).toBeCloseTo(size.room);
      expect(many.heights[1]).toBeLessThan(many.heights[0]);
      expect(many.heights[2]).toBe(size.h);
    }
  });

  it("shows the agreed level, the picks and how far they spread, or a bare rail", () => {
    const { container, rerender } = render(<LevelRail level={5} counts={[0, 1, 0, 0, 0, 3, 0]} />);
    expect(container.querySelectorAll("[data-picks]")).toHaveLength(2);
    expect(container.querySelector('[data-picks="3"]')).not.toBeNull();
    expect(container.textContent).toContain("5");
    rerender(<LevelRail level={undefined} counts={undefined} />);
    expect(container.querySelectorAll("[data-picks]")).toHaveLength(0);
    expect(container.textContent).toBe("");
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });
});

describe("two sorts compared", () => {
  it("joins the same card's rows: level, up and down", () => {
    expect(slopesOf(["a", "b", "c", "d"], ["b", "a", "c", "d"])).toEqual([
      { id: "a", from: 12.5, to: 37.5, up: -1 },
      { id: "b", from: 37.5, to: 12.5, up: 1 },
      { id: "c", from: 62.5, to: 62.5, up: 0 },
      { id: "d", from: 87.5, to: 87.5, up: 0 },
    ]);
  });

  it("draws no line for a card only one of them has, and nothing for none", () => {
    expect(slopesOf(["a", "x"], ["a"]).map((s) => s.id)).toEqual(["a"]);
    expect(slopesOf([], [])).toEqual([]);
    const { container } = render(<SlopeLines left={["a", "b"]} right={["b", "a"]} />);
    const ups = Array.from(container.querySelectorAll("[data-slope]"), (g) =>
      g.getAttribute("data-slope")
    );
    expect(ups).toEqual(["-1", "1"]);
  });
});

describe("less, the same and more", () => {
  const widths = (counts: [number, number, number]) => {
    const { container, unmount } = render(<ChangeSplit counts={counts} />);
    const out = Array.from(
      container.querySelectorAll<HTMLElement>(".meter-fill"),
      (el) => el.style.width
    );
    unmount();
    return out;
  };

  it("shares one bar, leaving out what nobody said", () => {
    expect(widths([1, 1, 2])).toEqual(["25%", "25%", "50%"]);
    expect(widths([0, 5, 0])).toEqual(["100%"]);
    expect(widths([0, 0, 0])).toEqual([]);
  });
});

describe("a celebration grid at a thumb's size", () => {
  const cell = (key: string, count: number): GridCell => {
    const [behaviour, outcome] = key.split("-") as [GridCell["behaviour"], GridCell["outcome"]];
    return {
      key: key as GridCell["key"],
      behaviour,
      outcome,
      label: key,
      color: "",
      icon: "",
      count,
      votes: 0,
      top: [],
    };
  };

  it("has a dot a card in the grid's own places, nine at most", () => {
    expect(dotsIn(undefined)).toBe(0);
    expect(dotsIn(cell("mistake-worked", 9))).toBe(9);
    expect(dotsIn(cell("mistake-worked", 40))).toBe(9);
    const { container } = render(
      <GridThumb
        cells={[
          cell("mistake-failed", 4),
          cell("mistake-worked", 1),
          cell("experiment-failed", 5),
          cell("experiment-worked", 2),
          cell("practice-failed", 0),
          cell("practice-worked", 12),
        ]}
      />
    );
    // What worked on top, mistakes to practices from the left.
    expect(
      Array.from(container.querySelectorAll("[data-dots]"), (s) => s.getAttribute("data-dots"))
    ).toEqual(["1", "2", "9", "4", "5", "0"]);
    expect(container.querySelectorAll("circle")).toHaveLength(21);
  });
});
