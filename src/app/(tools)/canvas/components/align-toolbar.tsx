"use client";

/**
 * Floating align/distribute toolbar.
 *
 * Renders just above the selection bbox (in screen space) whenever
 * 2+ objects are selected. Hidden on single-select (no align math
 * possible) and on resize/drag in progress (avoid UI thrash).
 *
 * Six align buttons + 2 distribute buttons. Distribute only enables
 * with 3+ objects (with 2, distribute is identical to align).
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
} from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type { AlignOp, DistributeOp } from "@/lib/whiteboard/align";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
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
}

/** The bar's height: its 28 px buttons, padding and border. */
export const ALIGN_BAR_H = 38;
/** Gap kept between it and the property bar, px. */
const BARS_GAP = 8;

/** A bar at `top` would meet the property bar's band. */
function meetsBand(top: number, band: { top: number; bottom: number }): boolean {
  return top < band.bottom + BARS_GAP && top + ALIGN_BAR_H + BARS_GAP > band.top;
}

/**
 * The bar's top, px from the board's top: 12 px under the selection, so
 * the property bar can take the slot above it, and never under the
 * stage's top chrome (`topInset`; a selection mostly above it). The
 * property bar goes below the selection too when there's no room above
 * (a selection near the top, under the chrome), or to its last resort
 * under the chrome: this bar then goes under it, or, with no room left
 * there, to that top slot (clear of the property bar, which is then
 * below the selection). Where neither fits, under it, off the board's
 * bottom like a selection that runs off it.
 */
export function alignBarTop(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  topInset = 0,
  propertyBar: { top: number; bottom: number } | null = null
): number {
  const below = (bbox.y - camera.y) * camera.zoom + bbox.h * camera.zoom + 12;
  const floor = topInset + BAR_EDGE_MARGIN;
  const top = topInset > 0 ? Math.max(below, floor) : below;
  if (!propertyBar || !meetsBand(top, propertyBar)) return top;
  const under = propertyBar.bottom + BARS_GAP;
  if (under + ALIGN_BAR_H <= viewportHeight - BAR_EDGE_MARGIN) return under;
  return meetsBand(floor, propertyBar) ? under : floor;
}

const BTN =
  "w-7 h-7 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors";

function AlignToolbarImpl({
  selectionBbox,
  camera,
  canDistribute,
  onAlign,
  onDistribute,
  chromeInsets = NO_CHROME_INSETS,
  viewportHeight = Infinity,
  viewportWidth = 0,
  propertyBar = null,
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
  const top = alignBarTop(selectionBbox, camera, viewportHeight, chromeInsets.top, propertyBar);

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
      className="flex items-center gap-0.5 bg-surface/95 border border-border rounded-lg px-1 py-1 shadow-lg backdrop-blur-sm"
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
    </div>
  );
}

export const AlignToolbar = memo(AlignToolbarImpl);
