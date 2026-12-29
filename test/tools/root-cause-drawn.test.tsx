import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { findLoops, loopLayout } from "@/lib/root-cause/loops";
import { TallyStrokes, bonePlace, fishPlan, tallyOf } from "@/app/(tools)/root-cause/fish-art";
import { loopWay, placeMarks } from "@/app/(tools)/root-cause/loop-diagram";
import { isLongFlight } from "@/app/(tools)/root-cause/stairs-art";
import type { RootCauseLoop } from "@/lib/stores/workspace-types";

describe("the fishbone", () => {
  it("lies across with up to six categories, three pairs of ribs at most", () => {
    expect(fishPlan(1)).toEqual({ across: true, cols: 1, pairs: 1 });
    expect(fishPlan(6)).toEqual({ across: true, cols: 3, pairs: 3 });
    expect(fishPlan(7).across).toBe(false);
    expect(fishPlan(0).cols).toBeGreaterThan(0);
  });

  it("gives every category a rib of its own", () => {
    for (const n of [1, 2, 5, 6, 7, 12]) {
      const places = Array.from({ length: n }, (_, i) => JSON.stringify(bonePlace(i, n)));
      expect(new Set(places).size).toBe(n);
    }
  });
});

describe("the tally of how often a cause happened", () => {
  it("counts exactly up to fifteen, then says there are more", () => {
    expect(tallyOf(0)).toEqual({ gates: [], more: false });
    expect(tallyOf(1)).toEqual({ gates: [1], more: false });
    expect(tallyOf(5)).toEqual({ gates: [5], more: false });
    expect(tallyOf(7)).toEqual({ gates: [5, 2], more: false });
    expect(tallyOf(15)).toEqual({ gates: [5, 5, 5], more: false });
    expect(tallyOf(16)).toEqual({ gates: [5, 5, 5], more: true });
    expect(tallyOf(9999)).toEqual({ gates: [5, 5, 5], more: true });
  });

  it("is a drawing only: the number beside it is what's read", () => {
    const { container } = render(<TallyStrokes count={7} />);
    expect(container.querySelector("[data-tally]")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the stairs of whys", () => {
  it("shortens its steps for a long chain", () => {
    expect(isLongFlight(0)).toBe(false);
    expect(isLongFlight(5)).toBe(false);
    expect(isLongFlight(20)).toBe(true);
  });
});

/** Five things: a loop round the outside, and a shorter one back the other way past the fifth. */
const LOOP: RootCauseLoop = {
  nodes: ["a", "b", "c", "d", "e"].map((id) => ({ id, text: id })),
  links: [
    ["a", "b"],
    ["b", "c"],
    ["c", "d"],
    ["d", "a"],
    ["a", "e"],
    ["e", "d"],
  ].map(([from, to]) => ({ id: `${from}${to}`, from, to, polarity: "same" as const })),
};

describe("the causal loop", () => {
  const points = loopLayout(LOOP.nodes);

  it("turns each loop's arrow the way the loop goes", () => {
    expect(loopWay(["a", "b", "c", "d"], points)).toBe(1);
    expect(loopWay(["a", "e", "d"], points)).toBe(-1);
    // Two arrows between two things, each curving to its left, go round clockwise.
    expect(loopWay(["a", "c"], points)).toBe(1);
  });

  it("draws no arrow behind a box that isn't its own", () => {
    const { arrows } = placeMarks(LOOP, findLoops(LOOP), points);
    expect(arrows).toHaveLength(LOOP.links.length);
    for (const { link, on } of arrows) {
      const others = points.filter((p) => p.id !== link.from && p.id !== link.to);
      for (let i = 0; i <= 20; i++) {
        const s = on(i / 20);
        expect(
          others.filter((p) => Math.abs(s.x - p.x) < 52 && Math.abs(s.y - p.y) < 20),
          link.id
        ).toEqual([]);
      }
    }
  });

  it("gives a loop's label its turning arrow only where nothing else is", () => {
    const { labels, turns, signs } = placeMarks(LOOP, findLoops(LOOP), points);
    expect(turns.size).toBeGreaterThan(0);
    for (const key of Array.from(turns)) {
      const at = labels.get(key)!;
      for (const s of Array.from(signs.values())) {
        expect(Math.max(Math.abs(s.x - at.x), Math.abs(s.y - at.y))).toBeGreaterThan(19);
      }
    }
  });
});
