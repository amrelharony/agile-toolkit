import { describe, expect, it } from "vitest";
import {
  LOOP_NARROWEST,
  LOOP_NODE_BOX,
  findLoops,
  loopLayout,
  loopViewBox,
  loopWidth,
  type LoopPoint,
} from "@/lib/root-cause/loops";
import { boxLines, placeMarks } from "@/app/(tools)/root-cause/loop-diagram";
import type { RootCauseLoop } from "@/lib/stores/workspace-types";

/** `n` things in a ring, with an arrow back from every third one to the first. */
function ring(n: number): RootCauseLoop {
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${String(i).padStart(2, "0")}`,
    text: `Thing ${i + 1}`,
  }));
  const arrow = (from: number, to: number) => ({
    id: `l${from}-${to}`,
    from: nodes[from].id,
    to: nodes[to].id,
    polarity: "same" as const,
    ...(to % 4 === 1 ? { delay: true as const } : {}),
  });
  return {
    nodes,
    links: [
      ...nodes.map((_, i) => arrow(i, (i + 1) % n)),
      ...nodes.flatMap((_, i) => (i > 0 && i < n - 1 && i % 3 === 0 ? [arrow(i, 0)] : [])),
    ],
  };
}

const insideBox = (s: { x: number; y: number }, p: LoopPoint) =>
  Math.abs(s.x - p.x) < LOOP_NODE_BOX.width / 2 && Math.abs(s.y - p.y) < LOOP_NODE_BOX.height / 2;

/** A sign's ring (9 px), and its ‖ to the right when the arrow takes time, over a box. */
const signOnBox = (s: { x: number; y: number }, delay: boolean, p: LoopPoint) =>
  s.x + (delay ? 18 : 9) > p.x - LOOP_NODE_BOX.width / 2 &&
  s.x - 9 < p.x + LOOP_NODE_BOX.width / 2 &&
  Math.abs(s.y - p.y) < LOOP_NODE_BOX.height / 2 + 9;

/** A wide page, two usual phones, and the narrowest it's drawn. */
const WIDTHS = [360, 315, 285, LOOP_NARROWEST];

describe("the causal loop drawing", () => {
  it("is drawn for the room it has, so its words are never smaller than they're set", () => {
    expect(loopWidth(0)).toBe(360);
    expect(loopWidth(900)).toBe(360);
    expect(loopWidth(315.6)).toBe(315);
    expect(loopWidth(200)).toBe(LOOP_NARROWEST);
    for (const wide of WIDTHS) {
      for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        const points = loopLayout(ring(n).nodes, wide);
        const { height } = loopViewBox(n, wide);
        points.forEach((p, i) => {
          const at = `box ${i} of ${n} in ${wide}`;
          expect(p.x - LOOP_NODE_BOX.width / 2, at).toBeGreaterThanOrEqual(0);
          expect(p.x + LOOP_NODE_BOX.width / 2, at).toBeLessThanOrEqual(wide);
          expect(p.y - LOOP_NODE_BOX.height / 2, at).toBeGreaterThanOrEqual(0);
          expect(p.y + LOOP_NODE_BOX.height / 2, at).toBeLessThanOrEqual(height);
          for (const o of points.slice(i + 1)) {
            // Room for an arrow between any two.
            const apart = Math.max(
              Math.abs(p.x - o.x) - LOOP_NODE_BOX.width,
              Math.abs(p.y - o.y) - LOOP_NODE_BOX.height
            );
            expect(apart, at).toBeGreaterThan(20);
          }
        });
      }
    }
  });

  it.each(WIDTHS)("keeps every sign and label off the boxes and each other, %i px wide", (wide) => {
    for (const n of [3, 5, 6, 7, 8, 9, 10, 12]) {
      const loop = ring(n);
      const points = loopLayout(loop.nodes, wide);
      const { signs, labels } = placeMarks(loop, findLoops(loop), points, wide);
      expect(signs.size).toBe(loop.links.length);
      expect(labels.size).toBeGreaterThan(0);
      for (const l of loop.links) {
        const s = signs.get(l.id)!;
        expect(
          points.filter((p) => signOnBox(s, Boolean(l.delay), p)),
          `${l.id} of ${n}`
        ).toEqual([]);
        // Whole on the drawing, also between the two boxes of the last row.
        expect(s.y + 9, `${l.id} of ${n}`).toBeLessThan(loopViewBox(n).height);
      }
      const marks = [...Array.from(signs.values()), ...Array.from(labels.values())];
      marks.forEach((m, i) => {
        expect(
          points.filter((p) => insideBox(m, p)),
          `mark ${i} of ${n}`
        ).toEqual([]);
        expect(m.y).toBeLessThan(loopViewBox(n).height);
        for (const other of marks.slice(i + 1)) {
          expect(Math.hypot(m.x - other.x, m.y - other.y), `${n}`).toBeGreaterThan(14);
        }
      });
    }
  });

  it("writes wide words in lines that fit the box, and cuts them with …", () => {
    expect(boxLines("Support tickets")).toEqual(["Support tickets"]);
    expect(boxLines("Commitments missed")).toEqual(["Commitments", "missed"]);
    // 16 wide capitals are far wider than 16 small letters.
    const [first, second] = boxLines("WWWWWWWWWWWWWWWWWWWWWWWW");
    expect(first.length).toBeLessThan(10);
    expect(second.length).toBeLessThan(10);
    expect(second.endsWith("…")).toBe(true);
    // No letter is lost between the two lines.
    expect(boxLines("Unübersichtlichkeiten").join("")).toBe("Unübersichtlichkeiten");
  });
});
