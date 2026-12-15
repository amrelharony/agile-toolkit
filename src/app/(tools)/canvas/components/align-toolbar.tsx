"use client";

/**
 * Floating align/distribute toolbar.
 *
 * Renders just below the selection bbox (in screen space; above it when
 * there's no room below) whenever 2+ objects are selected. Hidden on
 * single-select (no align math possible) and on resize/drag in progress
 * (avoid UI thrash).
 *
 * Six align buttons + 2 distribute buttons, then Tidy up (a grid in
 * reading order: use-align-distribute). Distribute only enables with 3+
 * objects (with 2, distribute is identical to align).
 *
 * Mirrors Miro/Figma conventions:
 *   - Align targets = union bbox of the selection
 *   - Distribute = equal gap between adjacent rects, anchors at ends
 */

import { memo } from "react";
import {
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
  Grid2x2Check,
} from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type { AlignOp, DistributeOp } from "@/lib/whiteboard/align";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_REACH_COARSE } from "../lib/handle-subset";
import { BAR_EDGE_MARGIN, clampBarCenterX, useElementWidth } from "./property-panel";

interface AlignToolbarProps {
  /** Union bbox of the current selection, in WORLD coords. The toolbar
   * floats just above it after projecting through the camera. */
  selectionBbox: Rect;
  camera: Camera;
  /** Set to false to hide distribute buttons (selection < 3). */
  canDistribute: boolean;
  onAlign: (op: AlignOp) => void;
  onDistribute: (op: DistributeOp) => void;
  /** Tidy up: the selection as a grid in reading order. Left out, no button. */
  onTidyUp?: () => void;
  /** How far the stage's chrome (board toolbar, tag row, tool rail)
   * reaches into the board, px: the bar stays under it and right of the
   * rail, as the chrome paints over the board (useStageChromeInsets). */
  chromeInsets?: ChromeInsets;
  /** The board's height, px. */
  viewportHeight?: number;
  /** The board's width, px. When given, the bar is kept inside it, right
   * of the tool rail (the board clips overflow). */
  viewportWidth?: number;
  /** The property bar's band (propertyBarSpan), while it shows: the bar
   * keeps out of it. */
  propertyBar?: { top: number; bottom: number } | null;
  /** A touch screen: its buttons are 44 px (ALIGN_BAR_H_COARSE tall). */
  isCoarse?: boolean;
}

/** The bar's height: its 28 px buttons, padding and border. */
export const ALIGN_BAR_H = 38;
/** The same on touch, its buttons 44 px. */
export const ALIGN_BAR_H_COARSE = 54;
/** Gap kept between it and the property bar, px. */
const BARS_GAP = 8;
/** Gap kept between it and the selection, px. */
const SELECTION_GAP = 12;
/**
 * The same on touch, where it keeps clear of the selection's handle
 * targets too (over it in z): 22 px out under the selection, the rotation
 * knob's 58 px over it, plus 4.
 */
export const SELECTION_GAP_COARSE = {
  above: HANDLE_REACH_COARSE.above + 4,
  below: HANDLE_REACH_COARSE.below + 4,
} as const;

/** A bar `barH` tall at `top` would meet the property bar's band. */
function meetsBand(top: number, band: { top: number; bottom: number }, barH: number): boolean {
  return top < band.bottom + BARS_GAP && top + barH + BARS_GAP > band.top;
}

/**
 * The bar's top, px from the board's top: 12 px under the selection (on
 * touch, past its handles' targets: SELECTION_GAP_COARSE), so
 * the property bar can take the slot above it, and never under the
 * stage's top chrome (`topInset`; a selection mostly above it). With no
 * room under the selection (it reaches the board's bottom), it flips
 * above it, over the property bar when that one is above too. The
 * property bar goes below the selection too when there's no room above
 * (a selection near the top, under the chrome), or to its last resort
 * under the chrome: this bar then goes under it, or, with no room left
 * there, to that top slot (clear of the property bar, which is then
 * below the selection). Where nothing fits, under it, off the board's
 * bottom like a selection that runs off it.
 */
export function alignBarTop(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  topInset = 0,
  propertyBar: { top: number; bottom: number } | null = null,
  coarse = false
): number {
  const barH = coarse ? ALIGN_BAR_H_COARSE : ALIGN_BAR_H;
  const gap = coarse ? SELECTION_GAP_COARSE : { above: SELECTION_GAP, below: SELECTION_GAP };
  const selTop = (bbox.y - camera.y) * camera.zoom;
  const below = selTop + bbox.h * camera.zoom + gap.below;
  const floor = topInset + BAR_EDGE_MARGIN;
  const bottomEdge = viewportHeight - BAR_EDGE_MARGIN;
  const top = topInset > 0 ? Math.max(below, floor) : below;
  if (top + barH > bottomEdge) {
    // Above the selection, and above the property bar where that is.
    const overBar = propertyBar && propertyBar.bottom <= selTop ? propertyBar.top - BARS_GAP : null;
    const above = (overBar ?? selTop - gap.above) - barH;
    if (above >= floor && !(propertyBar && meetsBand(above, propertyBar, barH))) return above;
  }
  if (!propertyBar || !meetsBand(top, propertyBar, barH)) return top;
  const under = propertyBar.bottom + BARS_GAP;
  if (under + barH <= bottomEdge) return under;
  return meetsBand(floor, propertyBar, barH) ? under : floor;
}

/** 28 px with a mouse, 44 px on touch. */
const BTN =
  "min-touch-coarse w-7 h-7 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors";
/** Tidy up's, as tall, with its name beside the icon: a new action says what it does. */
const TIDY_BTN =
  "min-touch-coarse h-7 px-2 gap-1 rounded flex items-center justify-center whitespace-nowrap text-xs font-medium text-sub hover:text-text hover:bg-surface-deep transition-colors";

function AlignToolbarImpl({
  selectionBbox,
  camera,
  canDistribute,
  onAlign,
  onDistribute,
  onTidyUp,
  chromeInsets = NO_CHROME_INSETS,
  viewportHeight = Infinity,
  viewportWidth = 0,
  propertyBar = null,
  isCoarse = false,
}: AlignToolbarProps) {
  const [barRef, barWidth] = useElementWidth();
  // Anchor BELOW the selection bbox (12 px gap) so the property panel
  // can claim the above-the-bbox slot uncontested. Both panels are
  // visible simultaneously on a multi-select, so keeping them on
  // opposite sides avoids overlap; where the property bar can't go
  // above, the two stack (alignBarTop).
  const screenX = (selectionBbox.x - camera.x) * camera.zoom;
  const screenW = selectionBbox.w * camera.zoom;
  // Centred on the selection, moved inside the board and right of the
  // tool rail, as the property bar is.
  const left = clampBarCenterX(
    screenX + screenW / 2,
    barWidth,
    viewportWidth,
    BAR_EDGE_MARGIN,
    chromeInsets.left
  );
  const top = alignBarTop(
    selectionBbox,
    camera,
    viewportHeight,
    chromeInsets.top,
    propertyBar,
    isCoarse
  );

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Align and distribute"
      data-canvas-export-ignore="true"
      style={{
        position: "absolute",
        left,
        top,
        transform: "translateX(-50%)",
        zIndex: BOARD_Z.alignToolbar,
      }}
      // A compact board's selection bar has these in its More sheet.
      className="flex items-center gap-0.5 bg-surface/95 border border-border rounded-lg px-1 py-1 shadow-lg backdrop-blur-sm compact-board:!hidden"
    >
      <button
        type="button"
        className={BTN}
        aria-label="Align left"
        title="Align left"
        onClick={() => onAlign("align-left")}
      >
        <AlignStartVertical className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={BTN}
        aria-label="Align center horizontally"
        title="Align center (X)"
        onClick={() => onAlign("align-center-x")}
      >
        <AlignCenterVertical className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={BTN}
        aria-label="Align right"
        title="Align right"
        onClick={() => onAlign("align-right")}
      >
        <AlignEndVertical className="w-4 h-4" aria-hidden="true" />
      </button>
      <div className="w-px h-4 bg-border mx-0.5" />
      <button
        type="button"
        className={BTN}
        aria-label="Align top"
        title="Align top"
        onClick={() => onAlign("align-top")}
      >
        <AlignStartHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={BTN}
        aria-label="Align center vertically"
        title="Align center (Y)"
        onClick={() => onAlign("align-center-y")}
      >
        <AlignCenterHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={BTN}
        aria-label="Align bottom"
        title="Align bottom"
        onClick={() => onAlign("align-bottom")}
      >
        <AlignEndHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>
      {canDistribute && (
        <>
          <div className="w-px h-4 bg-border mx-0.5" />
          <button
            type="button"
            className={BTN}
            aria-label="Distribute horizontally"
            title="Distribute horizontally"
            onClick={() => onDistribute("distribute-h")}
          >
            <AlignHorizontalDistributeCenter className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={BTN}
            aria-label="Distribute vertically"
            title="Distribute vertically"
            onClick={() => onDistribute("distribute-v")}
          >
            <AlignVerticalDistributeCenter className="w-4 h-4" aria-hidden="true" />
          </button>
        </>
      )}
      {onTidyUp && (
        <>
          <div className="w-px h-4 bg-border mx-0.5" />
          <button
            type="button"
            className={TIDY_BTN}
            title="Tidy up: a grid in reading order, 16 px apart"
            onClick={onTidyUp}
          >
            <Grid2x2Check className="w-4 h-4" aria-hidden="true" />
            Tidy up
          </button>
        </>
      )}
    </div>
  );
}

export const AlignToolbar = memo(AlignToolbarImpl);
