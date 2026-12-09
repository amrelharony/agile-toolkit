"use client";

/**
 * Floating property panel — Miro/Figma-style contextual property bar.
 *
 * Anchored above the selection bbox (in screen space); auto-positions
 * below the selection when there's no room above. Visible only when:
 *   - selection.length >= 1
 *   - tool === "select"
 *   - no in-flight drag/resize/marquee
 *
 * Shows different controls per selection type, with a "common
 * denominator" set for mixed selections. Every change emits a single
 * upsertMany with version-bumped objects so realtime peers see the
 * update immediately. The controls themselves are the sections in
 * ./property-sections (what each type can edit is listed there); this
 * file places them over the selection.
 */

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeftToLine, ArrowRightToLine, CopyPlus, Trash2, Dices } from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { cn } from "@/lib/utils";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_REACH_COARSE } from "../lib/handle-subset";
import { PropertySections } from "./property-sections";
import { useCanvasStore } from "../use-canvas-store";

interface PropertyPanelProps {
  selection: readonly WhiteboardObject[];
  selectionBbox: Rect;
  camera: Camera;
  viewportHeight: number;
  /** Stage width in px. When given, the bar is kept inside the stage
   * (the stage clips overflow, so a bar centred on an object near an
   * edge lost its ends). */
  viewportWidth?: number;
  /** Patch the styles of one or more objects. Caller bumps version +
   * upserts. Each entry is a partial of the object that's merged on top
   * of the existing one. */
  onPatch: (updates: { id: string; patch: Partial<WhiteboardObject> }[]) => void;
  /** Open the card detail modal. Surface as a pill on the panel when a
   * single card is selected. */
  onOpenCardDetail?: (cardId: string) => void;
  /** Duplicate / Delete for the selection — the board's own Cmd+D and
   * Delete handlers. Shown as 44 px buttons on coarse pointers only (a
   * phone has no keyboard); omitted in read-only views. */
  objectActions?: Pick<CanvasObjectActions, "duplicate" | "deleteSelected">;
  /** Select one sticky at random from the selection (lib/whiteboard/random-sticky);
   * given only when there are two or more to pick between. */
  onPickRandomSticky?: () => void;
  /** Reconnect start ("from") or end ("to") of the one unlocked connector
   * selected, which then waits for the object that end goes to; given only
   * then. The touch menus have it too; this is the mouse's and the
   * keyboard's way, and a tablet's with a pen. */
  onReconnect?: (end: "from" | "to") => void;
  /** Primary pointer is touch: the bar's touch-size buttons make it
   * taller, so it sits higher above the selection (see anchorScreenY). */
  isCoarse?: boolean;
  /** How far the stage's chrome (board toolbar, tag row, tool rail) reaches
   * into the board: the bar keeps out of it, as the chrome paints over the
   * board (useStageChromeInsets). */
  chromeInsets?: ChromeInsets;
  /** Shown on a compact board too: a viewer's or a commenter's, who get no
   * selection bar or Style peek there, and whose ways to a card's details
   * and the random sticky pick are on this bar. An editor's is hidden
   * there: the selection bar and its sheets stand in. */
  keepOnCompact?: boolean;
}

/** The bar's own height: its 28 px controls (44 px on touch), padding and border. */
const BAR_H_FINE = 34;
const BAR_H_COARSE = 50;
/** Gap kept between the bar and a finger's handle targets, px. */
const HANDLE_GAP = 4;
/** Room the bar takes above the selection: its height plus a margin. */
const BAR_SPACE_FINE = 56;
/**
 * On touch the bar's 44 px buttons make it about 50 px tall, and it must
 * end above the rotation knob's 44 px target (centred 36 px over the
 * selection's top edge, above the bar in z): 50 + 58 + a 4 px gap. With
 * less, the knob's target lands on the bar and takes its taps.
 */
const BAR_SPACE_COARSE = BAR_H_COARSE + HANDLE_REACH_COARSE.above + HANDLE_GAP;
/** Room the bar needs below the selection on touch, from where it starts. */
const BAR_BELOW_COARSE = 58;
/**
 * Where the bar starts under the selection: 8 px down, or on touch past
 * the bottom edge's handle targets (22 px out, over the bar in z).
 */
const BAR_BELOW_GAP_FINE = 8;
const BAR_BELOW_GAP_COARSE = HANDLE_REACH_COARSE.below + HANDLE_GAP;

/** Gap kept between the bar and the stage's left / right edge, in px.
 * Matches the bar's `calc(100%-1rem)` width cap. */
export const BAR_EDGE_MARGIN = 8;

/**
 * Horizontal centre for the bar: the selection's centre, moved just far
 * enough that the whole bar stays inside the stage with `margin` to
 * spare, and right of the tool rail (`leftInset`, the rail's right edge).
 * A bar too wide for that is centred on the stage (its width cap keeps
 * it inside). Without a measured width or stage it returns the centre
 * unchanged.
 */
export function clampBarCenterX(
  centerX: number,
  barWidth: number,
  stageWidth: number,
  margin = BAR_EDGE_MARGIN,
  leftInset = 0
): number {
  if (!(barWidth > 0) || !(stageWidth > 0)) return centerX;
  const min = leftInset + margin + barWidth / 2;
  const max = stageWidth - margin - barWidth / 2;
  if (min >= max) return stageWidth / 2;
  return Math.min(max, Math.max(min, centerX));
}

/** Live offsetWidth of an element: read on attach and on every resize
 * (a new selection type or tag count changes the bar's controls). */
export function useElementWidth(): [(el: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);
  const attach = useCallback((el: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!el) return;
    const read = () => {
      const w = el.offsetWidth;
      setWidth((prev) => (prev === w ? prev : w));
    };
    read();
    if (typeof ResizeObserver !== "undefined") {
      observerRef.current = new ResizeObserver(read);
      observerRef.current.observe(el);
    }
  }, []);
  useEffect(() => () => observerRef.current?.disconnect(), []);
  return [attach, width];
}

/**
 * Project a world rect to the screen-anchor point for the panel. It keeps
 * 8 px under the stage's top chrome (`topInset`: the board toolbar and the
 * tag row reach that far into the board, and paint over it).
 */
export function anchorScreenY(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  coarse = false,
  topInset = 0
): { top: number; below: boolean } {
  const floor = topInset + BAR_EDGE_MARGIN;
  const top = (bbox.y - camera.y) * camera.zoom;
  // Panel height + margin. If above-the-bbox doesn't fit, render below
  // instead.
  const above = top - (coarse ? BAR_SPACE_COARSE : BAR_SPACE_FINE);
  if (above >= floor) return { top: above, below: false };
  const below = top + bbox.h * camera.zoom + (coarse ? BAR_BELOW_GAP_COARSE : BAR_BELOW_GAP_FINE);
  const belowSpace = coarse ? BAR_BELOW_COARSE : BAR_SPACE_FINE;
  if (below >= floor && below + belowSpace <= viewportHeight) return { top: below, below: true };
  // Last resort: just under the top chrome, over the selection.
  return { top: floor, below: false };
}

/**
 * The band the bar takes, px from the board's top (where anchorScreenY
 * puts it, and its height): the align bar keeps out of it.
 */
export function propertyBarSpan(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  coarse = false,
  topInset = 0
): { top: number; bottom: number } {
  const { top } = anchorScreenY(bbox, camera, viewportHeight, coarse, topInset);
  return { top, bottom: top + (coarse ? BAR_H_COARSE : BAR_H_FINE) };
}

function PropertyPanelImpl({
  selection,
  selectionBbox,
  camera,
  viewportHeight,
  viewportWidth = 0,
  onPatch,
  onOpenCardDetail,
  objectActions,
  onPickRandomSticky,
  onReconnect,
  isCoarse = false,
  chromeInsets = NO_CHROME_INSETS,
  keepOnCompact = false,
}: PropertyPanelProps) {
  const [barRef, barWidth] = useElementWidth();
  if (selection.length === 0) return null;

  // Project to screen position: centred over the selection, kept inside
  // the stage so neither end is clipped.
  const selectionCenterX =
    (selectionBbox.x - camera.x) * camera.zoom + (selectionBbox.w * camera.zoom) / 2;
  const screenLeft = clampBarCenterX(
    selectionCenterX,
    barWidth,
    viewportWidth,
    BAR_EDGE_MARGIN,
    chromeInsets.left
  );
  const { top: screenTop } = anchorScreenY(
    selectionBbox,
    camera,
    viewportHeight,
    isCoarse,
    chromeInsets.top
  );

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Object properties"
      data-canvas-export-ignore="true"
      style={{
        position: "absolute",
        left: screenLeft,
        top: screenTop,
        transform: "translateX(-50%)",
        zIndex: BOARD_Z.propertyPanel,
      }}
      // Single-row scrollable: was `flex-wrap max-w-[680px]` which split
      // a busy selection onto two rows + reserved the orphaned tag chip
      // at the bottom-left. Now: `flex-nowrap overflow-x-auto` keeps
      // everything on one row and scrolls horizontally when content
      // overflows, with a hidden scrollbar for the sleek look. Padding
      // tightened: gap-1 → gap-0.5, px-2 py-1 → px-1.5 py-0.5.
      // Width: its content (`w-max`, so a bar near the stage edge never
      // shrink-wraps), capped at 640 px and at the STAGE width less 8 px
      // a side — the old `95vw` cap was wider than a phone's stage,
      // which clips it. `left` is clamped to match (clampBarCenterX).
      // A compact board has the selection bar and its Style peek instead,
      // for an editor (keepOnCompact).
      className={cn(
        "flex w-max items-center gap-0.5 bg-surface/95 border border-border rounded-lg px-1.5 py-0.5 shadow-lg backdrop-blur-sm flex-nowrap max-w-[min(calc(100%-1rem),640px)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        !keepOnCompact && "compact-board:!hidden"
      )}
    >
      <PropertySections
        selection={selection}
        onPatch={onPatch}
        onOpenCardDetail={onOpenCardDetail}
      />

      {onReconnect && <ReconnectButtons onReconnect={onReconnect} />}

      {onPickRandomSticky && (
        <button
          type="button"
          onClick={onPickRandomSticky}
          aria-label="Pick a random sticky"
          title="Pick a random sticky"
          className="w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors"
        >
          <Dices className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* ─── Object actions (touch only) ─────────────────────────────
       * A phone can't press Delete or Cmd+D, so coarse pointers get both
       * as buttons. Pinned to the bar's right edge (sticky) so they stay
       * in view when a busy selection makes the row scroll sideways. */}
      {objectActions && (
        <div
          role="group"
          aria-label="Object actions"
          className="sticky right-0 hidden shrink-0 items-center gap-0.5 bg-surface pointer-coarse:flex"
        >
          <div className="w-px h-5 bg-border mx-1" />
          <button
            type="button"
            onClick={objectActions.duplicate}
            aria-label="Duplicate selection"
            title="Duplicate (Cmd+D)"
            className="w-11 h-11 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors"
          >
            <CopyPlus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={objectActions.deleteSelected}
            aria-label="Delete selection"
            title="Delete (Del)"
            className="w-11 h-11 rounded flex items-center justify-center text-danger hover:bg-danger/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/** A Reconnect button, pressed while its end waits for an object. */
const reconnectButton = (pressed: boolean) =>
  cn(
    "w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded flex items-center justify-center transition-colors",
    pressed ? "bg-accent/20 text-accent" : "text-sub hover:text-text hover:bg-surface-deep"
  );

/** A connector's Reconnect start and end; the one waiting shows pressed. */
function ReconnectButtons({ onReconnect }: { onReconnect: (end: "from" | "to") => void }) {
  const waiting = useCanvasStore((s) => s.reconnecting?.end ?? null);
  return (
    <div role="group" aria-label="Reconnect" className="flex shrink-0 items-center gap-0.5">
      <div className="w-px h-4 bg-border/70 mx-1.5" />
      <button
        type="button"
        onClick={() => onReconnect("from")}
        aria-label="Reconnect start"
        aria-pressed={waiting === "from"}
        title="Reconnect start: then pick the object it starts on"
        className={reconnectButton(waiting === "from")}
      >
        <ArrowLeftToLine className="w-4 h-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onReconnect("to")}
        aria-label="Reconnect end"
        aria-pressed={waiting === "to"}
        title="Reconnect end: then pick the object it ends on"
        className={reconnectButton(waiting === "to")}
      >
        <ArrowRightToLine className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export const PropertyPanel = memo(PropertyPanelImpl);
