import { afterEach, describe, expect, it } from "vitest";

/**
 * The room a compact board's bottom row keeps for Amr (lib/amr-reserve),
 * and the proof that it's enough: wherever he is parked, at a phone's
 * widths, a landscape phone's and at 200% text, his figure and his "Ask
 * Amr" plate stand clear of the thumb dock and the utility pill, so he
 * never has to step aside for them (mascot-nudge's chooseNudge stays
 * HOME). The row is laid out from the same numbers the dock's classes use
 * (lib/thumb-dock-layout), as the browser would.
 */

import {
  AMR_RESERVE_GAP,
  SHORT_SCREEN_MAX_H,
  amrBandCss,
  amrFigureBandPx,
  amrFigureBox,
  amrReserve,
  amrReservePx,
} from "@/app/(tools)/canvas/lib/amr-reserve";
import {
  DOCK_EDGE_REM,
  DOCK_SLOT_H_REM,
  DOCK_SLOT_REM,
  dockPlacement,
  dockWidthRem,
} from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import {
  AMR_CORNERS,
  BUTTON_INSET,
  BUTTON_SIDE,
  FEET_TRIM,
  HEAD_TRIM,
  HIT_SIDE,
  LAUNCHER_PLATE,
  LAUNCHER_PLATE_REM,
  MASCOT_BOX,
  MASCOT_BOX_PHONE,
  launcherPlateCss,
  type AmrCorner,
} from "@/components/agent/mascot/amr-geometry";
import { FIGURE_BOTTOM, FIGURE_TOP, SHEET } from "@/components/agent/mascot/engine/figure-metrics";
import { HOME, chooseNudge, type Rect } from "@/components/agent/mascot/mascot-nudge";

const compactAt = (width: number, corner: AmrCorner = "bottomRight", height = 800) => ({
  width,
  height,
  compact: true,
  corner,
  mounted: true,
});

describe("amrReserve", () => {
  it("keeps the wider of his figure and his plate, past his side offset and a gap", () => {
    // A phone: his small figure (96 px) is narrower than the plate (108).
    expect(amrFigureBox(360)).toBe(MASCOT_BOX_PHONE);
    const phone = amrReserve(compactAt(360));
    expect(phone.px).toBe(LAUNCHER_PLATE.w + BUTTON_SIDE + AMR_RESERVE_GAP);
    expect(phone.px).toBe(120);
    expect(phone.side).toBe("right");
    expect(phone.css).toBe(
      `calc(max(${MASCOT_BOX_PHONE.w}px, ${launcherPlateCss("w")}) + ${BUTTON_SIDE + AMR_RESERVE_GAP}px)`
    );
    // From 640 px (a landscape phone, 812 x 375): his full figure, 132 px.
    expect(amrFigureBox(640)).toBe(MASCOT_BOX);
    expect(amrFigureBox(812)).toBe(MASCOT_BOX);
    const landscape = amrReserve(compactAt(812));
    expect(landscape.px).toBe(MASCOT_BOX.w + BUTTON_SIDE + AMR_RESERVE_GAP);
    expect(landscape.css).toContain(`max(${MASCOT_BOX.w}px, `);
  });

  it("follows the plate as larger text widens it", () => {
    // The plate is lettered in rem: at 200% text it's 6.75rem = 216 px.
    expect(amrReservePx(compactAt(390), 16)).toBe(120);
    expect(amrReservePx(compactAt(390), 32)).toBe(LAUNCHER_PLATE_REM.w * 32 + 12);
    expect(amrReservePx(compactAt(812), 32)).toBe(216 + 12);
  });

  it("is on his side, mirrored bottom-left, and none at the top of a tall screen", () => {
    expect(amrReserve(compactAt(360, "bottomLeft")).side).toBe("left");
    for (const corner of ["topLeft", "topRight"] as const) {
      // He's under the header then: the row has the board's full width.
      expect(amrReserve(compactAt(360, corner, 640))).toEqual({ css: "0px", px: 0, side: null });
      // A landscape phone is too short for that: his spot comes down to the
      // row's second line, so it keeps clear of his side there too.
      expect(SHORT_SCREEN_MAX_H).toBe(540);
      expect(amrReserve(compactAt(812, corner, 375)).side).toBe(
        corner === "topLeft" ? "left" : "right"
      );
    }
  });

  it("is none where the board isn't compact or he isn't on the page", () => {
    expect(amrReserve({ ...compactAt(1280), compact: false }).css).toBe("0px");
    // The guest board is a bare route: no Amr, no reserve.
    expect(amrReserve({ ...compactAt(360), mounted: false })).toEqual({
      css: "0px",
      px: 0,
      side: null,
    });
    expect(amrReservePx({ ...compactAt(360), mounted: false }, 32)).toBe(0);
  });

  it("knows how tall his spot is, as his phone band does", () => {
    // mascot-assistant's phoneBandHeight: 97 px on a phone, 130 px for the
    // full figure; the plate's is its height and his inset each side.
    expect(amrFigureBandPx(360)).toBe(97);
    expect(amrFigureBandPx(812)).toBe(130);
    expect(amrBandCss(360)).toBe(
      `max(97px, calc(${launcherPlateCss("h")} + ${2 * BUTTON_INSET}px))`
    );
  });
});

// ── Amr never steps aside for the bottom row ────────────────────────────

/** His bottom-corner hit box at HOME, as mascot-assistant lays it out. */
function amrHit(vw: number, vh: number, corner: AmrCorner, figure: boolean, remPx: number): Rect {
  const right = corner.endsWith("Right");
  const top = corner.startsWith("top");
  const headerH = 56;
  if (!figure) {
    // The plate takes his button's place: its box is his hit box.
    const w = Math.max(LAUNCHER_PLATE.w, LAUNCHER_PLATE_REM.w * remPx);
    const h = Math.max(LAUNCHER_PLATE.h, LAUNCHER_PLATE_REM.h * remPx);
    return {
      left: right ? vw - BUTTON_SIDE - w : BUTTON_SIDE,
      top: top ? headerH + BUTTON_INSET : vh - BUTTON_INSET - h,
      width: w,
      height: h,
    };
  }
  const box = amrFigureBox(vw);
  const scale = box.h / SHEET.cellH;
  const inset = BUTTON_INSET - (top ? HEAD_TRIM : FEET_TRIM) * scale;
  const boxTop = top ? headerH + inset : vh - inset - box.h;
  const boxLeft = right ? vw - BUTTON_SIDE - box.w : BUTTON_SIDE;
  return {
    left: boxLeft + box.w * HIT_SIDE,
    top: boxTop + FIGURE_TOP * scale,
    width: box.w * (1 - 2 * HIT_SIDE),
    height: (FIGURE_BOTTOM - FIGURE_TOP) * scale,
  };
}

/** The utility pill: Undo, Redo and the zoom (min-w 3.5rem), as the dock's bar. */
const PILL_REM = 2 * DOCK_SLOT_REM + 3.5 + 2 * 0.125 + 0.625;
/** The pill's height: 44 px buttons, its padding and border. */
const PILL_H_REM = DOCK_SLOT_REM + 0.625;
/** The dock's: its slots' names under their icons, gone on a short screen. */
const dockHRem = (vh: number) => (vh <= 400 ? DOCK_SLOT_REM : DOCK_SLOT_H_REM) + 0.625;

/** The dock's and the pill's boxes on a compact board filling the screen. */
function bottomRow(vw: number, vh: number, corner: AmrCorner, remPx: number): Rect[] {
  const amr = compactAt(vw, corner, vh);
  const place = dockPlacement(vw, remPx, amr);
  const reserve = amrReservePx(amr, remPx);
  const side = place.beside ? amrReserve(amr).side : null;
  const edge = DOCK_EDGE_REM * remPx;
  const left = side === "left" ? reserve : edge;
  const right = vw - (side === "right" ? reserve : edge);
  const plateBand = LAUNCHER_PLATE_REM.h * remPx + 2 * BUTTON_INSET;
  const bottom = place.lifted
    ? Math.max(amrFigureBandPx(vw), plateBand) + 0.25 * remPx
    : 0.5 * remPx;
  const dockW = dockWidthRem(place.slots.length) * remPx;
  const pillW = PILL_REM * remPx;
  const dockH = dockHRem(vh) * remPx;
  const pillH = PILL_H_REM * remPx;
  const gap = 0.5 * remPx;
  const sameLine = dockW + gap + pillW <= right - left;
  // The dock at the row's start, away from him; the pill at its end, by him.
  const dockLeft = side === "left" ? right - dockW : left;
  const pillLeft = side === "left" ? left : right - pillW;
  // Bottoms aligned on one line; else the pill on a line above the dock.
  const dock = { left: dockLeft, top: vh - bottom - dockH, width: dockW, height: dockH };
  const pillBottom = sameLine ? bottom : bottom + dockH + gap;
  const pill = { left: pillLeft, top: vh - pillBottom - pillH, width: pillW, height: pillH };
  return [dock, pill];
}

function inside(r: Rect, x: number, y: number) {
  return x >= r.left && x <= r.left + r.width && y >= r.top && y <= r.top + r.height;
}

const made: HTMLElement[] = [];
afterEach(() => {
  made.splice(0).forEach((el) => el.remove());
});

/** Real buttons standing for the row's bars, at their boxes. */
function controls(rects: Rect[]) {
  return rects.map((r) => {
    const el = document.createElement("button");
    el.getBoundingClientRect = () =>
      ({ ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height }) as DOMRect;
    document.body.appendChild(el);
    made.push(el);
    return { el, r };
  });
}

describe("Amr and a compact board's bottom row", () => {
  const SCREENS = [
    { vw: 360, vh: 640 },
    { vw: 375, vh: 667 },
    { vw: 390, vh: 844 },
    // A landscape phone: compact by its short height and coarse pointer.
    { vw: 812, vh: 375 },
  ];

  it("never needs him to step aside, at any corner, width or text size", () => {
    for (const { vw, vh } of SCREENS) {
      for (const remPx of [16, 32]) {
        for (const corner of AMR_CORNERS) {
          const bars = controls(bottomRow(vw, vh, corner, remPx));
          for (const figure of [true, false]) {
            const home = amrHit(vw, vh, corner, figure, remPx);
            const nudge = chooseNudge({
              home,
              current: HOME,
              edge: corner.startsWith("top") ? "top" : "bottom",
              viewport: { width: vw, height: vh, minTop: 56 },
              elementsFromPoint: (x, y) => bars.filter((b) => inside(b.r, x, y)).map((b) => b.el),
              ignore: () => false,
            });
            expect(nudge, `${vw}x${vh} @${remPx}px ${corner} ${figure ? "figure" : "plate"}`).toBe(
              HOME
            );
          }
          // And the bars stay on the board.
          for (const { r } of bars) {
            expect(r.left).toBeGreaterThanOrEqual(0);
            expect(r.left + r.width).toBeLessThanOrEqual(vw);
          }
        }
      }
    }
  });

  /**
   * The first-visit touch tips over a one-line row (a commenter's [Pan]
   * [Comment] and the zoom, or a viewer's zoom alone): the row is lower
   * than his figure, so the card stands in his band. Laid out in the
   * row's box (TOUCH_TIPS_COMPACT's --board-row-left / -right), its
   * Dismiss button (44 px, at the top of the card's end) is clear of him;
   * across the board it would be under him. The card is one to three
   * lines of text-xs and its padding: 44 to 72 px. The row is the pill
   * alone (a viewer's) or the commenter's labelled dock beside it.
   */
  function tipsDismiss(
    vw: number,
    vh: number,
    corner: AmrCorner,
    rowWide: boolean,
    cardH: number,
    rowHRem: number
  ): Rect {
    const amr = compactAt(vw, corner, vh);
    const reserve = amrReservePx(amr, 16);
    const side = amrReserve(amr).side;
    const edge = DOCK_EDGE_REM * 16;
    const left = rowWide && side === "left" ? reserve : edge;
    const right = vw - (rowWide && side === "right" ? reserve : edge);
    // One line 8 px up: the room the stage publishes; the card 8 px over it.
    const tipsBottom = 0.5 * 16 + rowHRem * 16 + 0.5 * 16;
    // The card is centred in its box, at most 24rem wide; Dismiss at its end.
    const cardW = Math.min(right - left, 384);
    const cardRight = left + (right - left + cardW) / 2;
    return { left: cardRight - 44, top: vh - tipsBottom - cardH, width: 44, height: 44 };
  }

  it("keeps the touch tips over a one-line row out of his corner", () => {
    for (const { vw, vh } of SCREENS.slice(0, 3)) {
      for (const corner of ["bottomLeft", "bottomRight"] as const) {
        const home = amrHit(vw, vh, corner, true, 16);
        const nudgeFor = (rowWide: boolean, cardH: number, rowHRem = PILL_H_REM) => {
          const bars = controls([tipsDismiss(vw, vh, corner, rowWide, cardH, rowHRem)]);
          return chooseNudge({
            home,
            current: HOME,
            edge: "bottom",
            viewport: { width: vw, height: vh, minTop: 56 },
            elementsFromPoint: (x, y) => bars.filter((b) => inside(b.r, x, y)).map((b) => b.el),
            ignore: () => false,
          });
        };
        for (const cardH of [44, 56, 72]) {
          for (const rowHRem of [PILL_H_REM, dockHRem(vh)]) {
            expect(nudgeFor(true, cardH, rowHRem), `${vw}x${vh} ${corner} ${cardH}px`).toBe(HOME);
          }
        }
        // Across the board (left-2 right-2), a one- or two-line card's
        // Dismiss button, at its right end, is under him bottom-right.
        if (corner === "bottomRight") {
          for (const cardH of [44, 56]) {
            expect(nudgeFor(false, cardH), `${vw}x${vh} across ${cardH}px`).not.toBe(HOME);
          }
        }
      }
    }
  });

  it("would have him step aside without the reserve (the test sees an overlap)", () => {
    // The same check, with the dock run under his corner: he moves.
    const vw = 360;
    const vh = 640;
    const home = amrHit(vw, vh, "bottomRight", true, 16);
    const bars = controls([{ left: 8, top: vh - 62, width: vw - 16, height: 54 }]);
    const nudge = chooseNudge({
      home,
      current: HOME,
      edge: "bottom",
      viewport: { width: vw, height: vh, minTop: 56 },
      elementsFromPoint: (x, y) => bars.filter((b) => inside(b.r, x, y)).map((b) => b.el),
      ignore: () => false,
    });
    expect(nudge).not.toBe(HOME);
  });
});
