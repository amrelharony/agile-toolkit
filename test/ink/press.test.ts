/**
 * Pen pressure (lib/ink/press.ts): the outline a nib leaves along a centreline.
 * Every drawing on the site goes through it, so it must take every path command
 * they use, stay close to the line it follows and never write a broken number.
 */
import { describe, expect, it, vi } from "vitest";
import { castsShadow, flatten, pressPath } from "@/lib/ink/press";
import { disc, dot, ring } from "@/lib/ink/pen";
import { TOOL_ART } from "@/lib/ink/drawings/tools";
import { SECTION_ART } from "@/lib/ink/drawings/sections";
import { PAGE_ART } from "@/lib/ink/drawings/pages";
import { JOB_ART } from "@/lib/ink/drawings/jobs";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { AHWA } from "@/lib/ink/drawings/scenes/places/ahwa";
import { ROOF } from "@/lib/ink/drawings/scenes/places/roof";
import { THEATRE } from "@/lib/ink/drawings/scenes/places/theatre";
import { WORKSHOP } from "@/lib/ink/drawings/scenes/places/workshop";
import { NOT_FOUND_SCENE } from "@/lib/ink/drawings/scenes/not-found";
import { ERROR_SCENE } from "@/lib/ink/drawings/scenes/error";
import { SPOT_PEN, type InkDrawing } from "@/lib/ink/types";

type Point = [number, number];
const box = (points: Point[]) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const pointsOf = (d: string) => flatten(d).flatMap((l) => l.points);

/** How far apart the two sides of a horizontal line are at `x`. */
function thickness(outline: string, x: number): number {
  const near = pointsOf(outline).filter((p) => Math.abs(p[0] - x) < 1.5);
  const ys = near.map((p) => p[1]);
  return Math.max(...ys) - Math.min(...ys);
}

describe("flatten", () => {
  it("reads every command the drawings use, absolute and relative", () => {
    const ends = (d: string) => {
      const p = pointsOf(d);
      return p[p.length - 1].map((n) => Math.round(n * 10) / 10 + 0);
    };
    expect(ends("M1 2L10 20")).toEqual([10, 20]);
    expect(ends("M1 2l10 20")).toEqual([11, 22]);
    expect(ends("M1 2H9V7")).toEqual([9, 7]);
    expect(ends("M0 0Q5 5 10 0T20 0")).toEqual([20, 0]);
    expect(ends("M0 0C2 4 6 4 8 0S14 -4 16 0")).toEqual([16, 0]);
    expect(ends("M0 0A5 5 0 0 1 10 0")).toEqual([10, 0]);
    // Arc flags run together, as an optimiser writes them.
    expect(ends("M0 0a5 5 0 0110 0")).toEqual([10, 0]);
  });

  it("follows an arc on its circle", () => {
    for (const [x, y] of pointsOf(disc(20, 20, 8))) {
      expect(Math.hypot(x - 20, y - 20)).toBeCloseTo(8, 0);
    }
  });

  it("starts a line for each pen-down and marks the closed ones", () => {
    const lines = flatten("M0 0L10 0M0 5L10 5L10 9Z");
    expect(lines.map((l) => l.closed)).toEqual([false, true]);
  });
});

describe("pressPath", () => {
  it("starts fine, swells and lifts off thin", () => {
    const outline = pressPath("M0 0L100 0", { width: 4 });
    const [start, middle, end] = [
      thickness(outline, 1),
      thickness(outline, 50),
      thickness(outline, 99),
    ];
    expect(middle).toBeGreaterThan(3.2);
    expect(middle).toBeLessThan(5.6);
    expect(start).toBeLessThan(middle);
    expect(end).toBeLessThan(middle);
  });

  it("keeps a closed shape's line whole all the way round, as two rings", () => {
    expect(pressPath("M10 10L60 10L60 50L10 50Z", { width: 3 }).match(/M/g)).toHaveLength(2);
  });

  it("draws a dot as a round blot of the pen's width", () => {
    const [x0, y0, x1, y1] = box(pointsOf(pressPath(dot(20, 30), { width: 4 })));
    expect(x1 - x0).toBeCloseTo(4.5, 0);
    expect(y1 - y0).toBeCloseTo(4.5, 0);
  });

  it("keeps a small ring round and open in the middle", () => {
    const outline = pointsOf(pressPath(ring(20, 20, 4), { width: 1.6 }));
    for (const [x, y] of outline) {
      const r = Math.hypot(x - 20, y - 20);
      expect(r).toBeGreaterThan(2);
      expect(r).toBeLessThan(6);
    }
  });

  it("is the same for the same seed and wavers differently for another", () => {
    const d = "M0 0Q50 30 100 0";
    expect(pressPath(d, { width: 3, seed: 4 })).toBe(pressPath(d, { width: 3, seed: 4 }));
    expect(pressPath(d, { width: 3, seed: 4 })).not.toBe(pressPath(d, { width: 3, seed: 5 }));
  });

  it.each([6, 12, 18, 24, 40])("gives a %i-unit dash its full width, not two thin ends", (long) => {
    for (const width of [1.6, 2.2, 3]) {
      const outline = pointsOf(pressPath(`M10 10L${10 + long} 10`, { width }));
      const ys = outline.map((p) => p[1]);
      expect(Math.max(...ys) - Math.min(...ys), `pen ${width}`).toBeGreaterThan(width * 0.8);
    }
  });

  it("covers every stroke of every drawing from end to end, within a pen's width of its line", () => {
    const all: InkDrawing[] = [
      ...Object.values(TOOL_ART),
      ...Object.values(SECTION_ART),
      ...Object.values(PAGE_ART),
      ...Object.values(JOB_ART),
      ...[HOME_HERO, AHWA, ROOF, THEATRE, WORKSHOP].flatMap((p) => p.layers.map((l) => l.drawing)),
      NOT_FOUND_SCENE,
      ERROR_SCENE,
    ];
    for (const drawing of all) {
      drawing.strokes.forEach((s, i) => {
        const width = s.w ?? drawing.pen ?? SPOT_PEN;
        const where = `${drawing.name} stroke ${i}`;
        const lines = flatten(s.d);
        const whole = pressPath(s.d, { width, seed: i + 1 });
        expect(whole, where).not.toMatch(/NaN|Infinity|undefined|e-/);
        // Every pen-down leaves its ink: one outline, or two rings when it closes.
        const rings = lines.reduce((sum, l) => sum + (l.closed ? 2 : 1), 0);
        expect(whole.match(/M/g), where).toHaveLength(rings);
        // Then one at a time, so a short one can't hide inside another's box.
        for (const { points, closed } of lines) {
          const d = `M${points.map((p) => p.join(" ")).join("L")}${closed ? "Z" : ""}`;
          const line = box(points);
          const ink = box(pointsOf(pressPath(d, { width, seed: i + 1 })));
          const over = width * 1.6 + 0.6;
          const short = width * 0.6 + 0.6;
          for (const [edge, sign] of [
            [0, 1],
            [1, 1],
            [2, -1],
            [3, -1],
          ] as const) {
            const past = (line[edge] - ink[edge]) * sign;
            expect(past, `${where} edge ${edge} sticks out`).toBeLessThan(over);
            expect(past, `${where} edge ${edge} falls short`).toBeGreaterThan(-short);
          }
        }
      });
    }
  });

  it("takes the same path whichever way a browser rounds the last bit", () => {
    // Firefox, Safari and V8 differ there; a kept point must not hang on it.
    const drawings = [...Object.values(TOOL_ART), ...Object.values(JOB_ART)];
    const outlines = () =>
      drawings.map((d) =>
        d.strokes.map((s, i) => pressPath(s.d, { width: s.w ?? d.pen ?? SPOT_PEN, seed: i + 1 }))
      );
    const here = outlines();
    for (const nudge of [1 + 2 ** -52, 1 - 2 ** -53]) {
      const { hypot, sin, atan2 } = Math;
      const spies = [
        vi.spyOn(Math, "hypot").mockImplementation((...v) => hypot(...v) * nudge),
        vi.spyOn(Math, "sin").mockImplementation((v) => sin(v) * nudge),
        vi.spyOn(Math, "atan2").mockImplementation((y, x) => atan2(y, x) * nudge),
      ];
      const there = outlines();
      spies.forEach((spy) => spy.mockRestore());
      expect(there).toEqual(here);
    }
  });
});

describe("castsShadow", () => {
  type Point = [number, number];

  /** Is `p` within `reach` of a line in `lines`? */
  function nearInk(p: Point, lines: ReturnType<typeof flatten>, reach: number): boolean {
    return lines.some(({ points, closed }) => {
      const run = closed ? [...points, points[0]] : points;
      return run.slice(1).some((b, i) => {
        const a = run[i];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const at = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
        const t = Math.max(0, Math.min(1, at));
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < reach;
      });
    });
  }

  /** The longest edge of a paper shape, on its shadow's side, with no ink anywhere along it. */
  function bareEdge(shape: string, ink: ReturnType<typeof flatten>): number {
    let worst = 0;
    for (const { points } of flatten(shape)) {
      const after = (j: number) => points[(j + 1) % points.length];
      const turn = Math.sign(
        points.reduce((sum, p, j) => sum + p[0] * after(j)[1] - after(j)[0] * p[1], 0)
      );
      points.forEach((a, j) => {
        const b = after(j);
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        // The shadow falls down and to the right, so only edges facing there show it.
        if (long < 4 || ((b[1] - a[1] - (b[0] - a[0])) / long) * turn < 0.5) return;
        const along = [0.25, 0.5, 0.75].map(
          (t): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
        );
        if (!along.some((p) => nearInk(p, ink, 3))) worst = Math.max(worst, long);
      });
    }
    return worst;
  }

  it("is for paper: a card or a clock face, not one marked as cut off at an edge", () => {
    const paper = { fill: "paper", d: "M10 10L60 10L60 50L10 50Z" } as const;
    expect(castsShadow(paper)).toBe(true);
    expect(castsShadow({ ...paper, d: ring(20, 20, 8), fillD: disc(20, 20, 8) })).toBe(true);
    expect(castsShadow({ ...paper, cut: true })).toBe(false);
    expect(castsShadow({ ...paper, fill: "warning" })).toBe(false);
  });

  it("is refused by every drawing whose shadow would show as a loose bar", () => {
    const all = [TOOL_ART, SECTION_ART, PAGE_ART, JOB_ART].flatMap((set) => Object.values(set));
    const loose: string[] = [];
    let cut = 0;
    for (const drawing of all) {
      const ink = drawing.strokes.flatMap((s) => flatten(s.d));
      drawing.strokes.forEach((s, i) => {
        if (s.fill !== "paper" || !s.fillD || bareEdge(s.fillD, ink) === 0) return;
        if (s.cut) cut += 1;
        else loose.push(`${drawing.name} stroke ${i}`);
      });
    }
    // The card in the planning box: its bare end is inside the box, out of sight.
    expect(loose).toEqual(["sprint-planning stroke 1"]);
    // The check sees the ones that are marked, so it isn't passing for nothing.
    expect(cut).toBeGreaterThan(8);
  });
});
