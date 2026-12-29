/**
 * The drafting tools (lib/ink/draft) rule the lines of diagrams worked out from
 * a team's data. A place in a diagram means something, so the ends of a line
 * must land where they were asked to, and the same seed must always draw the
 * same line: the server and the browser both draw it.
 */
import { describe, expect, it } from "vitest";
import {
  draftArrow,
  draftBox,
  draftCurve,
  draftHatch,
  draftHead,
  draftLine,
  draftWeb,
  nib,
  webPoint,
} from "@/lib/ink/draft";

const PATH = /^(?:M[\d.\s,LHVQTCSAZ-]+)+$/;
const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const ends = (d: string) => {
  const n = numbers(d);
  return { from: n.slice(0, 2), to: n.slice(-2) };
};

describe("draftLine", () => {
  it("lands both ends where they were asked to, and strays by a unit at most between them", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const d = draftLine(10, 20, 210, 20, { seed });
      expect(ends(d)).toEqual({ from: [10, 20], to: [210, 20] });
      const ys = numbers(d).filter((_, i) => i % 2 === 1);
      for (const y of ys) expect(Math.abs(y - 20)).toBeLessThanOrEqual(1.2);
    }
  });

  it("draws the same line for the same seed, and another for another", () => {
    const line = (seed: number) => draftLine(0, 0, 300, 120, { seed });
    expect(line(4)).toBe(line(4));
    expect(line(4)).not.toBe(line(5));
  });

  it("runs past its ends only when asked, and draws nothing between two equal points", () => {
    expect(ends(draftLine(0, 0, 100, 0, { over: 6 }))).toEqual({ from: [-6, 0], to: [106, 0] });
    expect(draftLine(5, 5, 5, 5)).toBe("M5 5");
  });
});

describe("boxes, curves, arrows and hatching", () => {
  it("closes a box and keeps it on its own edges", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const d = draftBox(10, 10, 120, 60, { seed });
      expect(d).toMatch(PATH);
      expect(d.endsWith("Z")).toBe(true);
      const n = numbers(d);
      const xs = n.filter((_, i) => i % 2 === 0);
      const ys = n.filter((_, i) => i % 2 === 1);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(9);
      expect(Math.max(...xs)).toBeLessThanOrEqual(131);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(9);
      expect(Math.max(...ys)).toBeLessThanOrEqual(71);
    }
  });

  it("takes a curve through every point", () => {
    const d = draftCurve([
      [0, 0],
      [40, 30],
      [90, 10],
    ]);
    expect(ends(d)).toEqual({ from: [0, 0], to: [90, 10] });
    expect(d).toContain("40 30");
    expect(draftCurve([[1, 1]])).toBe("");
  });

  it("puts an arrow's tip on its target", () => {
    const { shaft, head } = draftArrow(0, 0, 80, 60);
    expect(ends(shaft).to).toEqual([80, 60]);
    expect(head).toContain("L80 60L");
    expect(draftHead(80, 60, 0)).toContain("L80 60L");
  });

  it("keeps hatching inside its box", () => {
    for (const [w, h] of [
      [90, 40],
      [12, 60],
      [200, 8],
    ]) {
      const n = numbers(draftHatch(5, 5, w, h, { seed: 3 }));
      expect(n.length).toBeGreaterThan(0);
      n.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(4.9);
        expect(v).toBeLessThanOrEqual(5 + (i % 2 ? h : w) + 0.1);
      });
    }
  });

  it("turns any of them into a shape to fill", () => {
    expect(nib(draftLine(0, 0, 60, 0), 2.4, 1)).toMatch(/^M.*Z$/);
  });
});

describe("draftWeb", () => {
  it("rules a spoke to every corner and a side between each two", () => {
    const { rim, web } = draftWeb(200, 165, 100, 6, [0.25, 0.5, 0.75, 1]);
    const pieces = (d: string) => d.split("M").length - 1;
    expect(pieces(rim)).toBe(6);
    // Three inner rings of six sides, and six spokes.
    expect(pieces(web)).toBe(3 * 6 + 6);
  });

  it("starts straight up and goes clockwise, as the scores on it do", () => {
    const at = (i: number) => webPoint(0, 0, 10, i, 4).map((v) => Math.round(v) + 0);
    expect([at(0), at(1), at(2), at(3)]).toEqual([
      [0, -10],
      [10, 0],
      [0, 10],
      [-10, 0],
    ]);
  });
});
