import {
  BUTTON_INSET,
  BUTTON_SIDE,
  FEET_TRIM,
  LAUNCHER_PLATE,
  LAUNCHER_PLATE_REM,
  MASCOT_BOX,
  MASCOT_BOX_PHONE,
  amrSide,
  launcherPlateCss,
  type AmrCorner,
  type AmrSide,
} from "@/components/agent/mascot/amr-geometry";
import { FIGURE_TOP, SHEET } from "@/components/agent/mascot/engine/figure-metrics";
import { PHONE_MAX_PX } from "@/lib/layout/breakpoints";

/**
 * The room a compact board's bottom row keeps for Amr.
 *
 * He stands over the board's bottom corner on a phone and on a landscape
 * phone (the stage runs down under him), so the thumb dock and the utility
 * pill stop short of him on his side: he never has to step aside for them
 * (mascot-nudge), and they never sit under him. Pure, so it's tested
 * without a layout (test/canvas/amr-reserve.test.ts).
 *
 * The room is the wider of his figure and the "Ask Amr" plate that stands
 * in for it until it loads (the plate is lettered in rem, so larger text
 * widens it), plus his offset from the screen's side and a small gap.
 *
 * Parked at the top he hangs under the header, far above the row on a
 * phone held upright, so the row takes the board's full width. A short
 * screen (a landscape phone) has no such distance: his spot comes down to
 * the row's second line, so the row keeps clear of his side there too.
 */

/** The gap between the bottom row's end and Amr, px. */
export const AMR_RESERVE_GAP = 4;

/**
 * A screen this short or shorter (a landscape phone; COMPACT_BOARD_MEDIA's
 * max-height) keeps the reserve at the top corners too.
 */
export const SHORT_SCREEN_MAX_H = 540;

/**
 * His figure's box at a viewport width: mascot-assistant's phone box below
 * 640 px (useIsPhone), the full one from there, a landscape phone included.
 */
export function amrFigureBox(width: number): Readonly<{ w: number; h: number }> {
  return width <= PHONE_MAX_PX ? MASCOT_BOX_PHONE : MASCOT_BOX;
}

export interface AmrReserveInput {
  /** The viewport, px: his figure's size follows its width. */
  width: number;
  height: number;
  /** The board takes the compact layout (useCompactBoard). */
  compact: boolean;
  /** The corner he is parked in (the mascot store's `corner`, not where he's drawn). */
  corner: AmrCorner;
  /** He is on the page at all: not on the guest board, which is a bare route. */
  mounted: boolean;
}

export interface AmrReserve {
  /** The room, as CSS for the stage's `--board-amr-reserve` ("0px" for none). */
  css: string;
  /** The same at a 16 px root font with no plate measured, px (0 for none). */
  px: number;
  /**
   * The side of the bottom row he stands on, or null when he isn't near
   * it (a top corner on a tall screen, not mounted, not compact): the row
   * then runs the board's full width.
   */
  side: AmrSide | null;
}

const NONE: AmrReserve = { css: "0px", px: 0, side: null };

/** The reserve for the board's bottom row (see the file's comment). */
export function amrReserve(input: Readonly<AmrReserveInput>): AmrReserve {
  if (!input.compact || !input.mounted) return NONE;
  if (input.corner.startsWith("top") && input.height > SHORT_SCREEN_MAX_H) return NONE;
  const box = amrFigureBox(input.width);
  const past = BUTTON_SIDE + AMR_RESERVE_GAP;
  return {
    css: `calc(max(${box.w}px, ${launcherPlateCss("w")}) + ${past}px)`,
    px: Math.max(box.w, LAUNCHER_PLATE.w) + past,
    side: amrSide(input.corner),
  };
}

/**
 * The reserve in px at a root font size (`remPx`, the px in 1rem): what
 * `css` lays out to, the plate's rem width counted, for code that decides
 * from it (the dock's lift, lib/thumb-dock-layout).
 */
export function amrReservePx(input: Readonly<AmrReserveInput>, remPx: number): number {
  const r = amrReserve(input);
  if (r.side === null) return 0;
  const box = amrFigureBox(input.width);
  const plate = Math.max(LAUNCHER_PLATE.w, LAUNCHER_PLATE_REM.w * remPx);
  return Math.max(box.w, plate) + BUTTON_SIDE + AMR_RESERVE_GAP;
}

/**
 * How tall his spot is from the bottom edge, px, as mascot-assistant's
 * phoneBandHeight works it out for his figure at a bottom corner: his
 * figure's top, with his feet trimmed below the edge and his inset.
 */
export function amrFigureBandPx(width: number): number {
  const box = amrFigureBox(width);
  const scale = box.h / SHEET.cellH;
  const inset = BUTTON_INSET - FEET_TRIM * scale;
  const reach = box.h - FIGURE_TOP * scale;
  return Math.ceil(inset + reach) + BUTTON_INSET;
}

/**
 * Where his figure starts, px down from the top of a `height` px screen,
 * standing in a bottom corner and stepped `lift` px up from it
 * (mascot-nudge), with no safe area: the top of his hit box (the figure,
 * not the clear space around it in his box), as mascot-assistant's
 * buttonPos and hitBox place it. A bottom sheet's edge stays at or above
 * this (components/canvas-sheet's sheetBottom).
 */
export function amrFigureTopY(width: number, height: number, lift = 0): number {
  const box = amrFigureBox(width);
  const scale = box.h / SHEET.cellH;
  const inset = BUTTON_INSET - FEET_TRIM * scale;
  return height - inset - box.h + FIGURE_TOP * scale - lift;
}

/**
 * The same as CSS, the plate counted: what a row lifted over him (the dock
 * at a large text size) keeps under it.
 */
export function amrBandCss(width: number): string {
  return `max(${amrFigureBandPx(width)}px, calc(${launcherPlateCss("h")} + ${2 * BUTTON_INSET}px))`;
}
