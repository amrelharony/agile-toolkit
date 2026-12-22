import { afterEach, describe, expect, it } from "vitest";
import {
  boardInsets,
  fitRectsInto,
  readBoardInsets,
  safeRectFromInsets,
  safeRectToWorld,
  NO_INSETS,
  type ChromePiece,
  type ScreenBox,
} from "@/app/(tools)/canvas/lib/board-safe-rect";
import type { Rect } from "@/lib/geometry/bbox";

/**
 * The board's safe rect (mobile-first Canvas PR 7): the part of the board
 * no chrome covers. Every fit and pan that brings a place into view aims
 * at it, so what it shows never lands under a bar or under Amr.
 */

/** A 375 x 700 board whose top-left is 20 px down the screen (under a header). */
const VIEWPORT: ScreenBox = { left: 0, top: 20, right: 375, bottom: 720 };
const SIZE = { w: 375, h: 700 };

function box(left: number, top: number, w: number, h: number): ScreenBox {
  return { left, top, right: left + w, bottom: top + h };
}

describe("boardInsets", () => {
  it("pushes each edge in as far as the chrome on it reaches", () => {
    const chrome: ChromePiece[] = [
      // The top bar: 8 px in, 44 px tall.
      { box: box(8, 28, 359, 44), edge: "top" },
      // The bottom row and the status slot above it.
      { box: box(72, 664, 200, 44), edge: "bottom" },
      { box: box(100, 610, 160, 44), edge: "bottom" },
      // The tool rail down the left.
      { box: box(8, 80, 52, 400), edge: "left" },
      // Something hugging the right.
      { box: box(330, 200, 45, 100), edge: "right" },
    ];
    expect(boardInsets(VIEWPORT, chrome)).toEqual({ top: 52, right: 45, bottom: 110, left: 60 });
  });

  it("ignores chrome with no box, or off the board", () => {
    const chrome: ChromePiece[] = [
      { box: box(8, 28, 0, 44), edge: "top" },
      // Above the board (the site header).
      { box: box(0, 0, 375, 20), edge: "top" },
      // Beside it.
      { box: box(400, 100, 40, 40), edge: "right" },
    ];
    expect(boardInsets(VIEWPORT, chrome)).toEqual(NO_INSETS);
  });

  it("counts the on-screen keyboard from where it starts", () => {
    expect(boardInsets(VIEWPORT, [], 420)).toEqual({ ...NO_INSETS, bottom: 300 });
    // Bigger than the chrome on that edge only.
    const row: ChromePiece = { box: box(0, 664, 375, 56), edge: "bottom" };
    expect(boardInsets(VIEWPORT, [row], 700).bottom).toBe(56);
    // Below the board: nothing.
    expect(boardInsets(VIEWPORT, [], 800)).toEqual(NO_INSETS);
  });

  it("counts the top of the page iOS has panned out of sight above its keyboard", () => {
    // Panned 120 px down: the board's top 100 px (it starts at 20) is out of view.
    expect(boardInsets(VIEWPORT, [], 420, 120)).toEqual({ ...NO_INSETS, top: 100, bottom: 300 });
    // The top bar reaching further still wins.
    const bar: ChromePiece = { box: box(0, 20, 375, 140), edge: "top" };
    expect(boardInsets(VIEWPORT, [bar], null, 120).top).toBe(140);
    // Not panned, or panned no further than the board's top: nothing.
    expect(boardInsets(VIEWPORT, [], null, 0)).toEqual(NO_INSETS);
    expect(boardInsets(VIEWPORT, [], null, 10)).toEqual(NO_INSETS);
  });
});

describe("safeRectFromInsets", () => {
  it("is the viewport less the insets, in the viewport's own px", () => {
    expect(safeRectFromInsets(SIZE, { top: 52, right: 0, bottom: 110, left: 60 })).toEqual({
      x: 60,
      y: 52,
      w: 315,
      h: 538,
    });
    expect(safeRectFromInsets(SIZE, NO_INSETS)).toEqual({ x: 0, y: 0, w: 375, h: 700 });
  });

  it("keeps a middle on a board the chrome nearly covers", () => {
    const r = safeRectFromInsets({ w: 375, h: 120 }, { top: 60, right: 0, bottom: 50, left: 0 });
    expect(r.h).toBe(64);
    // Centred between the two insets, inside the board.
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(120);
    // A board smaller than the minimum keeps all of itself.
    expect(
      safeRectFromInsets({ w: 40, h: 40 }, { top: 30, right: 30, bottom: 0, left: 0 })
    ).toEqual({ x: 0, y: 0, w: 40, h: 40 });
  });
});

/** A small deterministic generator, so a failure reproduces. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function overlaps(a: ScreenBox, b: ScreenBox): boolean {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

describe("fitRectsInto", () => {
  it("never puts what it fits under the chrome", () => {
    const rand = rng(7);
    for (let n = 0; n < 200; n++) {
      // A compact board's chrome, sized at random: the top bar, the bottom
      // row, sometimes the rail and Amr at the bottom right.
      const topH = 44 + Math.round(rand() * 60);
      const bottomH = 44 + Math.round(rand() * 120);
      const chrome: ChromePiece[] = [
        { box: box(8, VIEWPORT.top + 8, 359, topH), edge: "top" },
        { box: box(72, VIEWPORT.bottom - 8 - bottomH, 220, bottomH), edge: "bottom" },
      ];
      if (rand() < 0.5) chrome.push({ box: box(8, VIEWPORT.top + 60, 52, 300), edge: "left" });
      if (rand() < 0.5) {
        chrome.push({ box: box(375 - 96, VIEWPORT.bottom - 120, 96, 120), edge: "bottom" });
      }
      const safe = safeRectFromInsets(SIZE, boardInsets(VIEWPORT, chrome));

      // One to four objects somewhere on the board, of any shape.
      const rects: Rect[] = [];
      const count = 1 + Math.floor(rand() * 4);
      for (let i = 0; i < count; i++) {
        rects.push({
          x: Math.round(rand() * 1500 - 750),
          y: Math.round(rand() * 1500 - 750),
          w: 20 + Math.round(rand() * 600),
          h: 20 + Math.round(rand() * 600),
        });
      }
      const cam = fitRectsInto(rects, safe, 0.1);
      expect(cam).not.toBeNull();
      for (const r of rects) {
        // The object's box on screen.
        const onScreen = box(
          VIEWPORT.left + (r.x - cam!.x) * cam!.zoom,
          VIEWPORT.top + (r.y - cam!.y) * cam!.zoom,
          r.w * cam!.zoom,
          r.h * cam!.zoom
        );
        // Inside the safe rect (a hair of float slack)...
        expect(onScreen.left).toBeGreaterThanOrEqual(VIEWPORT.left + safe.x - 0.01);
        expect(onScreen.top).toBeGreaterThanOrEqual(VIEWPORT.top + safe.y - 0.01);
        expect(onScreen.right).toBeLessThanOrEqual(VIEWPORT.left + safe.x + safe.w + 0.01);
        expect(onScreen.bottom).toBeLessThanOrEqual(VIEWPORT.top + safe.y + safe.h + 0.01);
        // ...so under none of the chrome.
        const shrunk = box(
          onScreen.left + 0.02,
          onScreen.top + 0.02,
          r.w * cam!.zoom - 0.04,
          r.h * cam!.zoom - 0.04
        );
        for (const piece of chrome) expect(overlaps(shrunk, piece.box)).toBe(false);
      }
    }
  });

  it("is the old whole-viewport fit with no chrome", () => {
    const rects = [{ x: 0, y: 0, w: 400, h: 300 }];
    const cam = fitRectsInto(rects, { x: 0, y: 0, w: 375, h: 700 }, 0.1)!;
    const world = safeRectToWorld({ x: 0, y: 0, w: 375, h: 700 }, cam);
    // The fitted content is centred in the whole viewport.
    expect(world.x + world.w / 2).toBeCloseTo(200);
    expect(world.y + world.h / 2).toBeCloseTo(150);
  });

  it("returns null for nothing to fit", () => {
    expect(fitRectsInto([], { x: 0, y: 0, w: 375, h: 700 })).toBeNull();
  });
});

describe("readBoardInsets", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function place(el: HTMLElement, b: ScreenBox) {
    el.getBoundingClientRect = () =>
      ({
        left: b.left,
        top: b.top,
        right: b.right,
        bottom: b.bottom,
        width: b.right - b.left,
        height: b.bottom - b.top,
        x: b.left,
        y: b.top,
        toJSON: () => ({}),
      }) as DOMRect;
  }

  function setup() {
    const viewport = document.createElement("div");
    place(viewport, VIEWPORT);
    const bar = document.createElement("div");
    bar.setAttribute("data-board-chrome", "top");
    place(bar, box(8, 28, 359, 44));
    const amr = document.createElement("div");
    amr.setAttribute("data-mascot-hit", "");
    place(amr, box(275, 600, 100, 110));
    document.body.append(viewport, bar, amr);
    return viewport;
  }

  it("counts the chrome and Amr on a compact board", () => {
    const viewport = setup();
    // Amr stands over the bottom half: he takes the bottom edge.
    expect(readBoardInsets(viewport, true)).toEqual({ top: 52, right: 0, bottom: 120, left: 0 });
  });

  it("counts the chrome alone on a wider one, where Amr is a button on its bar", () => {
    const viewport = setup();
    expect(readBoardInsets(viewport, false)).toEqual({ ...NO_INSETS, top: 52 });
  });

  describe("with an on-screen keyboard up", () => {
    const vv = (height: number, offsetTop: number, scale = 1) =>
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: { height, offsetTop, scale },
      });
    const clientHeight = (h: number) =>
      Object.defineProperty(document.documentElement, "clientHeight", {
        configurable: true,
        value: h,
      });
    afterEach(() => {
      Reflect.deleteProperty(window, "visualViewport");
      Reflect.deleteProperty(document.documentElement, "clientHeight");
    });

    it("takes the keyboard off the bottom, on any board", () => {
      const viewport = setup();
      clientHeight(720);
      // A 320 px keyboard: the visible part ends at 400.
      vv(400, 0);
      expect(readBoardInsets(viewport, false)).toEqual({ ...NO_INSETS, top: 52, bottom: 320 });
      expect(readBoardInsets(viewport, true).bottom).toBe(320);
    });

    it("and the top iOS has panned out of view", () => {
      const viewport = setup();
      clientHeight(720);
      // Panned 100 px down to show a field: the board's top 80 px are above the screen.
      vv(300, 100);
      expect(readBoardInsets(viewport, false)).toEqual({ ...NO_INSETS, top: 80, bottom: 320 });
    });

    it("but nothing while pinch-zoomed (the viewport follows the zoom)", () => {
      const viewport = setup();
      clientHeight(720);
      vv(300, 100, 2);
      expect(readBoardInsets(viewport, false)).toEqual({ ...NO_INSETS, top: 52 });
    });
  });
});
