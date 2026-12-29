import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { shareOfTop } from "@/app/(tools)/prioritizer/components/cells";
import { MoSCoWTab } from "@/app/(tools)/prioritizer/components/moscow-tab";
import { PlacesRuler } from "@/app/(tools)/prioritizer/components/places-ruler";
import { WhichMethod } from "@/app/(tools)/prioritizer/components/which-method";
import { buildExample } from "@/app/(tools)/prioritizer/example";
import { piles } from "@/app/(tools)/prioritizer/piles";
import { FRAMEWORKS } from "@/lib/prioritization/frameworks";

/** The prioritizer's drawings: every length and place in them is the number beside it. */

const left = (el: Element) => (el as HTMLElement).style.left;

describe("piles", () => {
  it("draws nothing for no place, and one dot for one", () => {
    expect(piles([])).toEqual([]);
    expect(piles([0.4])).toEqual([{ at: 0.4, level: 0 }]);
  });

  it("piles up the dots that would hide each other, and moves none of them", () => {
    expect(piles([0.5, 0, 0, 0, 0.52])).toEqual([
      { at: 0, level: 0 },
      { at: 0, level: 1 },
      { at: 0, level: 2 },
      { at: 0.5, level: 0 },
      { at: 0.52, level: 1 },
    ]);
  });

  it("stands a dot on the line again as soon as there is room beside the pile", () => {
    // 0.8 touches 0.75, which lies on 0.7, but it does not touch 0.7.
    expect(piles([0.5, 0.7, 0.75, 0.8]).map((d) => d.level)).toEqual([0, 0, 1, 0]);
  });

  it("keeps a place outside the list on its edge, and leaves out what is no number", () => {
    expect(piles([1.2, -0.1, NaN]).map((d) => d.at)).toEqual([0, 1]);
  });
});

describe("the ruler of one item's places", () => {
  const range = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-ruler] .rounded-full");

  it("reaches from the best place to the worst, a dot a method", () => {
    const { container } = render(<PlacesRuler places={[0.75, 0.25, 0.25]} />);
    const bar = range(container)!;
    expect(left(bar)).toBe("25%");
    expect(bar.style.width).toBe("calc(50%)");
    expect(bar.style.backgroundColor).not.toContain("--warning");
    const dots = Array.from(container.querySelectorAll("[data-places] > div:last-child > span"));
    expect(dots.map(left)).toEqual(["25%", "25%", "75%"]);
  });

  it("warns only when the methods are over half the list apart", () => {
    const { container } = render(<PlacesRuler places={[0, 0.51]} />);
    expect(range(container)!.style.backgroundColor).toContain("--warning");
  });

  it("has no reach with one place or one opinion, and no line with none", () => {
    expect(range(render(<PlacesRuler places={[0.3]} />).container)).toBeNull();
    expect(range(render(<PlacesRuler places={[1, 1]} />).container)).toBeNull();
    expect(render(<PlacesRuler places={[]} />).container).toBeEmptyDOMElement();
  });
});

describe("a score against its column's best", () => {
  it("is a share of the highest one", () => {
    expect(shareOfTop(9.5, [9.5, 1.9, null])).toBe(1);
    expect(shareOfTop(1.9, [9.5, 1.9, null])).toBeCloseTo(0.2);
    expect(shareOfTop(0, [4, 0])).toBe(0);
  });

  it("draws no length without a score, or while none is over zero", () => {
    expect(shareOfTop(null, [4])).toBeUndefined();
    expect(shareOfTop(0, [0, 0])).toBeUndefined();
    expect(shareOfTop(0, [])).toBeUndefined();
  });
});

describe("pictures", () => {
  it("heads each bucket with its own", () => {
    render(<MoSCoWTab items={buildExample("2026-01-01T00:00:00Z")} />);
    const art = ["Must have", "Should have", "Could have", "Won't have (this time)"].map(
      (name) => within(screen.getByRole("region", { name })).getByRole("heading").innerHTML
    );
    expect(new Set(art.map((html) => html.match(/<svg[\s\S]*<\/svg>/)?.[0])).size).toBe(4);
  });

  it("gives every method one, and leaves the link's name alone", () => {
    render(<WhichMethod />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(FRAMEWORKS.length);
    for (const row of rows) expect(row.querySelectorAll("svg")).toHaveLength(1);
    for (const f of FRAMEWORKS) expect(screen.getByRole("link", { name: f.label })).toBeVisible();
  });
});
