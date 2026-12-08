import { describe, it, expect } from "vitest";
import {
  ZOOM_MIN,
  ZOOM_MAX,
  clampZoom,
  zoomAt,
  panBy,
  centerOn,
  fitToRects,
  panRectIntoView,
  resetCamera,
} from "@/lib/whiteboard/canvas-transform";
import { worldToScreen, type Camera } from "@/lib/geometry/bbox";

/**
 * Characterization tests for the canvas camera math (pan / zoom-to-cursor /
 * fit-to-content). Previously untested. Emphasis on the invariants (focal point
 * stays under the cursor) and the corrupt-state guards (non-finite zoom, NaN
 * rects) that keep the canvas from blanking out.
 */

const cam = (x: number, y: number, zoom: number): Camera => ({ x, y, zoom });

describe("clampZoom", () => {
  it("clamps into [ZOOM_MIN, ZOOM_MAX]", () => {
    expect(clampZoom(0.01)).toBe(ZOOM_MIN);
    expect(clampZoom(100)).toBe(ZOOM_MAX);
    expect(clampZoom(2)).toBe(2);
  });
  it("collapses non-finite to 1", () => {
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(Infinity)).toBe(1);
  });
});

describe("zoomAt", () => {
  it("keeps the world point under the focal screen point fixed", () => {
    const c = cam(100, 50, 1);
    const focal = { x: 300, y: 200 };
    const next = zoomAt(c, focal, 2);
    expect(next.zoom).toBe(2);
    // The world point under the focal point must be identical before & after.
    const worldBefore = { x: c.x + focal.x / c.zoom, y: c.y + focal.y / c.zoom };
    const worldAfter = { x: next.x + focal.x / next.zoom, y: next.y + focal.y / next.zoom };
    expect(worldAfter.x).toBeCloseTo(worldBefore.x);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y);
  });
  it("clamps the target zoom", () => {
    expect(zoomAt(cam(0, 0, 1), { x: 0, y: 0 }, 999).zoom).toBe(ZOOM_MAX);
  });
});

describe("panBy", () => {
  it("translates by a screen delta scaled into world units", () => {
    expect(panBy(cam(100, 100, 2), 20, 40)).toEqual({ x: 100 - 10, y: 100 - 20, zoom: 2 });
  });
  it("guards a corrupt zoom (treats it as 1)", () => {
    expect(panBy(cam(0, 0, 0), 10, 10)).toEqual({ x: -10, y: -10, zoom: 1 });
  });
});

describe("centerOn", () => {
  it("places the world point at the viewport center", () => {
    const next = centerOn(cam(0, 0, 1), { x: 500, y: 400 }, 800, 600);
    const screen = worldToScreen({ x: 500, y: 400 }, next);
    expect(screen.x).toBeCloseTo(400);
    expect(screen.y).toBeCloseTo(300);
  });
});

describe("fitToRects", () => {
  it("returns null for empty input or a zero-size viewport", () => {
    expect(fitToRects([], 800, 600)).toBeNull();
    expect(fitToRects([{ x: 0, y: 0, w: 10, h: 10 }], 0, 600)).toBeNull();
  });
  it("returns null when every rect is corrupt (NaN / negative size)", () => {
    expect(
      fitToRects(
        [
          { x: NaN, y: 0, w: 10, h: 10 },
          { x: 0, y: 0, w: -5, h: 10 },
        ],
        800,
        600
      )
    ).toBeNull();
  });
  it("returns null for a degenerate (single-point) union rather than resetting zoom", () => {
    expect(fitToRects([{ x: 5, y: 5, w: 0, h: 0 }], 800, 600)).toBeNull();
  });
  it("produces a finite, in-range camera that frames the content inside the viewport", () => {
    const rect = { x: 0, y: 0, w: 200, h: 100 };
    const c = fitToRects([rect], 800, 600);
    expect(c).not.toBeNull();
    const camOut = c!;
    expect(Number.isFinite(camOut.x)).toBe(true);
    expect(Number.isFinite(camOut.y)).toBe(true);
    expect(camOut.zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
    expect(camOut.zoom).toBeLessThanOrEqual(ZOOM_MAX);
    // The content's screen bbox sits within the viewport (padding keeps it off
    // the edges).
    const tl = worldToScreen({ x: rect.x, y: rect.y }, camOut);
    const br = worldToScreen({ x: rect.x + rect.w, y: rect.y + rect.h }, camOut);
    expect(tl.x).toBeGreaterThanOrEqual(-1);
    expect(tl.y).toBeGreaterThanOrEqual(-1);
    expect(br.x).toBeLessThanOrEqual(801);
    expect(br.y).toBeLessThanOrEqual(601);
  });
});

describe("panRectIntoView", () => {
  // A phone's board: 400 x 700 px, its bottom 140 px under the dock.
  const safe = { x: 0, y: 0, w: 400, h: 560 };

  it("leaves the camera as it is when the rect is already inside", () => {
    const c = cam(0, 0, 1);
    expect(panRectIntoView(c, { x: 50, y: 50, w: 100, h: 100 }, safe)).toBe(c);
  });

  it("pans just far enough to bring a rect under the dock up into the room", () => {
    const c = cam(0, 0, 1);
    const next = panRectIntoView(c, { x: 50, y: 600, w: 100, h: 80 }, safe);
    expect(next.zoom).toBe(1);
    expect(next.x).toBe(0);
    // Its bottom (680) lands 8 px above the room's bottom (560).
    expect(worldToScreen({ x: 50, y: 680 }, next).y).toBeCloseTo(552);
  });

  it("pans in screen px at the camera's zoom, never changing the zoom", () => {
    const c = cam(100, 100, 2);
    // Left of the view: screen x of 60 is -80 px.
    const next = panRectIntoView(c, { x: 60, y: 150, w: 20, h: 20 }, safe);
    expect(next.zoom).toBe(2);
    expect(worldToScreen({ x: 60, y: 150 }, next).x).toBeCloseTo(8);
    expect(next.y).toBe(100);
  });

  it("keeps clear of a safe rect that doesn't start at the board's corner", () => {
    const inset = { x: 0, y: 56, w: 400, h: 504 };
    const next = panRectIntoView(cam(0, 0, 1), { x: 10, y: 20, w: 40, h: 40 }, inset);
    expect(worldToScreen({ x: 10, y: 20 }, next).y).toBeCloseTo(64);
  });

  it("leaves a rect larger than the room where it already fills the room along that axis", () => {
    // A frame wider than the board, tapped by its name near the left edge.
    const c = cam(0, 0, 1);
    expect(panRectIntoView(c, { x: 4, y: 100, w: 1000, h: 100 }, safe)).toBe(c);
    // Taller than the room too, filling it: still nothing to do.
    expect(panRectIntoView(c, { x: 4, y: -50, w: 1000, h: 700 }, safe)).toBe(c);
  });

  it("with oversize 'keep', leaves a rect larger than the room where any of it is in the room", () => {
    const c = cam(0, 0, 1);
    const keep = { oversize: "keep" } as const;
    // A frame taller than the room, its top (and the name tab over it)
    // well down the room, its body running off past the dock.
    expect(panRectIntoView(c, { x: 50, y: 200, w: 100, h: 900 }, safe, keep)).toBe(c);
    // Its bottom in the room, its top off above the board.
    expect(panRectIntoView(c, { x: 50, y: -800, w: 100, h: 900 }, safe, keep)).toBe(c);
    // Wider than the room, its left edge in it; its right edge in it.
    expect(panRectIntoView(c, { x: 100, y: 100, w: 1000, h: 100 }, safe, keep)).toBe(c);
    expect(panRectIntoView(c, { x: -800, y: 100, w: 1000, h: 100 }, safe, keep)).toBe(c);
  });

  it("by default makes a rect larger than the room fill it, by the least pan", () => {
    const c = cam(0, 0, 1);
    // Its top well down the room: its top to the room's top (8).
    const up = panRectIntoView(c, { x: 50, y: 200, w: 100, h: 900 }, safe);
    expect(up).toEqual({ x: 0, y: 192, zoom: 1 });
    // Its bottom in the room, its top off above: its bottom to the room's (552).
    const down = panRectIntoView(c, { x: 50, y: -800, w: 100, h: 900 }, safe);
    expect(down).toEqual({ x: 0, y: -452, zoom: 1 });
    // Wider than the room: its left edge to the room's left; its right to the right.
    expect(panRectIntoView(c, { x: 100, y: 100, w: 1000, h: 100 }, safe).x).toBe(92);
    expect(panRectIntoView(c, { x: -800, y: 100, w: 1000, h: 100 }, safe).x).toBe(-192);
  });

  it("takes a margin in the options", () => {
    const next = panRectIntoView(cam(0, 0, 1), { x: 50, y: 600, w: 100, h: 80 }, safe, {
      margin: 0,
    });
    expect(worldToScreen({ x: 50, y: 680 }, next).y).toBeCloseTo(560);
  });

  it("brings a rect larger than the room, out of it altogether, in to fill it", () => {
    // All of it under the dock: its top to the room's top.
    const up = panRectIntoView(cam(0, 0, 1), { x: 50, y: 600, w: 100, h: 900 }, safe);
    expect(up.zoom).toBe(1);
    expect(up.x).toBe(0);
    expect(worldToScreen({ x: 50, y: 600 }, up).y).toBeCloseTo(8);
    // All of it off to the left: its right edge to the room's right.
    const left = panRectIntoView(cam(0, 0, 1), { x: -1100, y: 100, w: 1000, h: 100 }, safe);
    expect(worldToScreen({ x: -100, y: 100 }, left).x).toBeCloseTo(392);
    expect(left.y).toBe(0);
    // The same with oversize "keep": nothing of it was in the room to keep.
    expect(
      panRectIntoView(cam(0, 0, 1), { x: 50, y: 600, w: 100, h: 900 }, safe, { oversize: "keep" })
    ).toEqual(up);
  });

  it("returns the camera for non-finite input", () => {
    const c = cam(0, 0, 1);
    expect(panRectIntoView(c, { x: NaN, y: 0, w: 10, h: 10 }, safe)).toBe(c);
  });

  it("keeps a note being edited above the keyboard and the edit bar, at the zoom it had", () => {
    // The board's room as an edit opens: under the top bar (56), above a
    // 320 px keyboard and the 56 px edit bar over it (700 - 320 - 56).
    const typing = { x: 0, y: 56, w: 400, h: 268 };
    const c = cam(-20, 40, 1.5);
    // A sticky low on the board, where the keyboard comes up over it.
    const note = { x: 100, y: 300, w: 120, h: 120 };
    const next = panRectIntoView(c, note, typing);
    expect(next.zoom).toBe(1.5);
    expect(next.x).toBe(c.x);
    // Its bottom 8 px above the edit bar.
    expect(worldToScreen({ x: 100, y: 420 }, next).y).toBeCloseTo(56 + 268 - 8);
    // As the keyboard goes again, it's in the room already: no pan.
    expect(panRectIntoView(next, note, { x: 0, y: 56, w: 400, h: 588 })).toBe(next);
    // A note taller than the room left: its top (where typing starts) to the room's top.
    const tall = { x: 100, y: 300, w: 120, h: 400 };
    expect(worldToScreen({ x: 100, y: 300 }, panRectIntoView(c, tall, typing)).y).toBeCloseTo(64);
  });
});

describe("resetCamera", () => {
  it("returns origin at 100%", () => {
    expect(resetCamera()).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
