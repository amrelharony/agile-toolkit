import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { PyramidPlot, slabOf } from "@/app/(tools)/test-pyramid/pyramid-plot";
import { ShapesOverTime, ThenAndNow } from "@/app/(tools)/test-pyramid/shape-marks";
import { SHAPE_ART, shapeArtOf, thinned } from "@/app/(tools)/test-pyramid/shapes";
import { compareWithNow, type ShapePoint } from "@/app/(tools)/test-pyramid/view";
import { PYRAMID_SHAPE_LABEL, layerShares, sharePercents } from "@/lib/quality/pyramid";

/**
 * The drawn pyramid: each slab exactly as wide as its layer's share, centred,
 * and none for a layer without tests. The outlines over the chart stand for the
 * shapes the table names.
 */

const plot = (counts: { unit: number; integration: number; e2e: number }) => {
  const shares = layerShares(counts);
  const { container } = render(
    <PyramidPlot counts={counts} shares={shares} percents={shares && sharePercents(shares)} />
  );
  return Object.fromEntries(
    Array.from(container.querySelectorAll("[data-slab]")).map((g) => [
      g.getAttribute("data-slab"),
      Number(g.getAttribute("data-width")),
    ])
  );
};

describe("a layer's slab", () => {
  it("is as wide as its share, in the middle, one third of the height", () => {
    expect(slabOf(0.5, 1, 400, 210)).toEqual({ x: 100, y: 70, w: 200, h: 70 });
    expect(slabOf(1, 2, 400, 210)).toEqual({ x: 0, y: 140, w: 400, h: 70 });
  });

  it("has no width for nothing, and never leaves the picture", () => {
    expect(slabOf(0, 0, 400, 210).w).toBe(0);
    expect(slabOf(Number.NaN, 0, 400, 210).w).toBe(0);
    expect(slabOf(1.4, 0, 400, 210)).toMatchObject({ x: 0, w: 400 });
    expect(slabOf(-0.2, 0, 400, 210).w).toBe(0);
  });

  it("follows the counts on the page (420 wide before there is a layout)", () => {
    expect(plot({ unit: 70, integration: 20, e2e: 10 })).toEqual({
      unit: 294,
      integration: 84,
      e2e: 42,
    });
  });

  it("is left out for a layer without tests, and the words stay", () => {
    expect(Object.keys(plot({ unit: 12, integration: 0, e2e: 0 }))).toEqual(["unit"]);
    const layers = screen.getByRole("list", { name: "Layers, top of the pyramid first" });
    expect(within(layers).getAllByRole("listitem")).toHaveLength(3);
    expect(layers).toHaveTextContent("End-to-end0(0%)Integration0(0%)Unit12(100%)");
  });

  it("draws only the sketched outline when nothing is counted", () => {
    expect(plot({ unit: 0, integration: 0, e2e: 0 })).toEqual({});
    expect(document.querySelector("[data-ideal]")).not.toBeNull();
  });
});

describe("the shapes over the chart", () => {
  const point = (i: number, shape: string): ShapePoint => ({
    id: `s${i}`,
    takenOn: `2026-01-${String(i + 1).padStart(2, "0")}`,
    shape,
    percents: null,
  });

  it("has an outline for every name the page prints, and none for 'No run times'", () => {
    for (const [shape, label] of Object.entries(PYRAMID_SHAPE_LABEL))
      expect(shapeArtOf(label)).toBe(SHAPE_ART[shape as keyof typeof SHAPE_ART]);
    expect(shapeArtOf("No run times")).toBeUndefined();
  });

  it("stand over their own day, from one edge of the plot to the other", () => {
    const { container } = render(
      <ShapesOverTime
        points={[point(0, "Ice-cream cone"), point(1, "No run times"), point(2, "Pyramid")]}
      />
    );
    const marks = Array.from(container.querySelectorAll<HTMLElement>("[data-shape-day]"));
    expect(marks.map((m) => [m.dataset.shapeDay, m.style.left])).toEqual([
      ["2026-01-01", "0%"],
      ["2026-01-03", "100%"],
    ]);
  });

  it("thin out over many days, the first and the last always there", () => {
    expect(thinned(4, 6)).toEqual([0, 1, 2, 3]);
    const some = thinned(60, 12);
    expect(some).toHaveLength(12);
    expect([some[0], some.at(-1)]).toEqual([0, 59]);
    expect(new Set(some).size).toBe(12);
  });
});

describe("then and now", () => {
  const now = { unit: 80, integration: 15, e2e: 5 };
  const snapshot = { id: "s", takenOn: "2026-01-01", unit: 10, integration: 30, e2e: 60 };

  it("shows both outlines and is silent beside the table", () => {
    const { container } = render(<ThenAndNow {...compareWithNow(snapshot, now)} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".ink-art")).toHaveLength(2);
  });

  it("shows no outline for a side without a shape", () => {
    const timed = { ...now, runtime: { unit: 4, integration: 11, e2e: 26 } };
    const { container } = render(<ThenAndNow {...compareWithNow(snapshot, timed, "runtime")} />);
    expect(container.querySelectorAll(".ink-art")).toHaveLength(0);
  });
});
