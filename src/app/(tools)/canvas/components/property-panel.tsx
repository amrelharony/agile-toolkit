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
 *
 * A viewer or a commenter gets only what changes nothing (a card's
 * Details, the random pick); a selection with none of that gets no bar.
 * The mouse wheel over the bar scrolls it sideways rather than zooming
 * the board under it, and an end that hides controls fades out.
 */

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefCallback,
} from "react";
import { ArrowLeftToLine, ArrowRightToLine, Trash2, Dices } from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { cn } from "@/lib/utils";
import { NO_CHROME_INSETS, type ChromeInsets } from "../hooks/use-stage-chrome-insets";
import { scrollFadeMask, scrollFadeStyle, useScrollEdges } from "../hooks/use-scroll-edges";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_REACH_COARSE, HANDLE_SIZE_FINE, ROTATE_OFFSET_FINE } from "../lib/handle-subset";
import {
  PropertySections,
  SelectionMenuButton,
  ToolbarSeparator,
  planHasContent,
  planSections,
  type BarGroup,
  type CardEdit,
  type PropertyBarMode,
} from "./property-sections";
import { AlignMenu, type AlignActions } from "./align-menu";
import { BAR_CORNERS, BOARD_PAPER } from "./bar-parts";
import { useCanvasStore } from "../use-canvas-store";
import { useStylePatch } from "../hooks/use-style-patch";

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
  /** A plain kanban column's "+ Add card" (its Edit columns has one per column, for the keyboard). */
  onAddKanbanCard?: (kanbanId: string, col: number) => void;
  /** Cards' assignee, due date, points and column (lib/card-edit). */
  cardEdit?: CardEdit;
  /** The board's own handlers for the selection (Cmd+D, Delete, Cmd+L …):
   * a sticky's ⋯ menu and Unlock use them, and coarse pointers get Delete
   * as a 44 px button (a phone has no keyboard). In a read-only view, ⋯
   * has the rows that change nothing (Open link, Copy, Zoom to selection). */
  objectActions?: CanvasObjectActions;
  /** "readOnly" for a viewer or a commenter: only what changes nothing shows. */
  mode?: PropertyBarMode;
  /** The selected objects that are locked: the controls leave them as they are. */
  lockedIds?: ReadonlySet<string>;
  /** The selected objects a live board lays out, whose lock is the board's (no Unlock). */
  liveIds?: ReadonlySet<string>;
  /** Select one sticky at random from the selection (lib/whiteboard/random-sticky);
   * given only when there are two or more to pick between. */
  onPickRandomSticky?: () => void;
  /** Reconnect start ("from") or end ("to") of the one unlocked connector
   * selected, which then waits for the object that end goes to; given only
   * then. The touch menus have it too; this is the mouse's and the
   * keyboard's way, and a tablet's with a pen. */
  onReconnect?: (end: "from" | "to") => void;
  /** Align, space out and tidy up, for two objects or more (align-menu);
   * an editor's. */
  align?: AlignActions;
  /** Primary pointer is touch: the bar's touch-size buttons make it
   * taller, so it sits higher above the selection (see anchorScreenY). */
  isCoarse?: boolean;
  /** How far the stage's chrome (top bars, tag row, tool rail) reaches
   * into the board: the bar keeps out of it, as the chrome paints over the
   * board (useStageChromeInsets). */
  chromeInsets?: ChromeInsets;
  /** What the bar goes higher to clear, board rects: the topics over a selected one. */
  avoid?: readonly Rect[];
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
/**
 * Room the bar takes above the selection: its height, then the rotation
 * knob (24 px over the top edge, half its 12 px dot above that) and 6 px
 * of air, so the bar never sits on the knob.
 */
const BAR_SPACE_FINE = BAR_H_FINE + ROTATE_OFFSET_FINE + (HANDLE_SIZE_FINE + 4) / 2 + 6;
/**
 * On touch the bar's 44 px buttons make it about 50 px tall, and it must
 * end above the rotation knob's 44 px target (centred 36 px over the
 * selection's top edge, above the bar in z): 50 + 58 + a 4 px gap. With
 * less, the knob's target lands on the bar and takes its taps.
 */
const BAR_SPACE_COARSE = BAR_H_COARSE + HANDLE_REACH_COARSE.above + HANDLE_GAP;
/**
 * Room the bar needs below the selection, from where it starts: its height
 * and a margin. No knob down there, so less than BAR_SPACE_FINE above.
 */
const BAR_BELOW_FINE = 56;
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
 * 8 px under the stage's top chrome (`topInset`: the top bars and the
 * tag row reach that far into the board, and paint over it). Over the
 * selection, it goes up past any of `avoid` in its way, when there's room.
 */
export function anchorScreenY(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  coarse = false,
  topInset = 0,
  avoid: readonly Rect[] = []
): { top: number; below: boolean } {
  const floor = topInset + BAR_EDGE_MARGIN;
  const top = (bbox.y - camera.y) * camera.zoom;
  // Panel height + margin. If above-the-bbox doesn't fit, render below
  // instead.
  const above = top - (coarse ? BAR_SPACE_COARSE : BAR_SPACE_FINE);
  if (avoid.length > 0) {
    const clear = clearOf(above, avoid, camera, coarse);
    if (clear !== null && clear >= floor) return { top: clear, below: false };
  }
  if (above >= floor) return { top: above, below: false };
  const below = top + bbox.h * camera.zoom + (coarse ? BAR_BELOW_GAP_COARSE : BAR_BELOW_GAP_FINE);
  const belowSpace = coarse ? BAR_BELOW_COARSE : BAR_BELOW_FINE;
  if (below >= floor && below + belowSpace <= viewportHeight) return { top: below, below: true };
  // Last resort: just under the top chrome, over the selection.
  return { top: floor, below: false };
}

/** How far the bar goes up from its place to clear what it would cover, px. */
const CLEAR_REACH = 260;

/**
 * The bar's top, from `above` up to the first place where it covers none
 * of `avoid` (board rects, those it could cover across), or null when
 * that's further than CLEAR_REACH.
 */
function clearOf(
  above: number,
  avoid: readonly Rect[],
  camera: Camera,
  coarse: boolean
): number | null {
  const height = coarse ? BAR_H_COARSE : BAR_H_FINE;
  const spans = avoid
    .map((r) => {
      const top = (r.y - camera.y) * camera.zoom;
      return { top, bottom: top + r.h * camera.zoom };
    })
    .sort((a, b) => b.bottom - a.bottom);
  let at = above;
  for (const s of spans) {
    if (s.bottom <= at || s.top >= at + height) continue;
    at = s.top - HANDLE_GAP - height;
  }
  return above - at <= CLEAR_REACH ? at : null;
}

/**
 * The band the bar takes, px from the board's top (where anchorScreenY
 * puts it, and its height): the board's edge dots keep out of it.
 */
export function propertyBarSpan(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  coarse = false,
  topInset = 0,
  avoid: readonly Rect[] = []
): { top: number; bottom: number } {
  const { top } = anchorScreenY(bbox, camera, viewportHeight, coarse, topInset, avoid);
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
  onAddKanbanCard,
  cardEdit,
  objectActions,
  mode = "edit",
  lockedIds,
  liveIds,
  onPickRandomSticky,
  onReconnect,
  align,
  isCoarse = false,
  chromeInsets = NO_CHROME_INSETS,
  avoid,
  keepOnCompact = false,
}: PropertyPanelProps) {
  const [barRef, barWidth] = useElementWidth();
  // A style picked for one kind becomes its tool's next (use-style-patch).
  const patchAndRemember = useStylePatch(selection, onPatch);
  if (selection.length === 0) return null;
  const plan = planSections(selection, {
    mode,
    lockedIds,
    liveIds,
    onOpenCardDetail,
    onAddKanbanCard,
    cardEdit,
  });
  // A sticky's ⋯ is in its strip; any other bar ends with one (not for a
  // selection that's all locked: its Unlock stands in), and with Delete as
  // a button on a touch screen.
  const touchActions = mode === "edit" && !plan.ctx.compact ? objectActions : undefined;
  // Delete passes by what its user locked (lib/locked-background): with
  // only that selected it would do nothing, so it isn't offered. A live
  // board's cards keep it, as it says where to change them.
  const deletes = !plan.allLocked || plan.liveLockedCount > 0;
  // A viewer's or a commenter's ⋯: the object menu's rows that change
  // nothing, which a finger (with no right-click) reaches only here.
  const viewActions = mode === "readOnly" ? objectActions : undefined;
  const sectionsShown = planHasContent(plan);
  // A connector follows its ends, so it is nothing to line up.
  const alignable = align ? selection.filter((o) => o.type !== "connector").length : 0;
  const aligns = alignable >= 2 && !plan.allLocked;
  if (
    !sectionsShown &&
    !aligns &&
    !onReconnect &&
    !onPickRandomSticky &&
    !touchActions &&
    !viewActions
  ) {
    return null;
  }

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
    chromeInsets.top,
    avoid
  );

  const leadGroups: BarGroup[] = [];
  if (align && aligns) {
    leadGroups.push({ id: "align", node: <AlignMenu {...align} canDistribute={alignable >= 3} /> });
  }
  // The bar's own groups, before a sticky's ⋯.
  const extraGroups: BarGroup[] = [];
  if (onReconnect) {
    extraGroups.push({ id: "reconnect", node: <ReconnectButtons onReconnect={onReconnect} /> });
  }
  if (onPickRandomSticky) {
    extraGroups.push({
      id: "random",
      node: (
        <button
          type="button"
          onClick={onPickRandomSticky}
          aria-label="Pick a random sticky"
          title="Pick a random sticky"
          className="w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors"
        >
          <Dices className="w-4 h-4" aria-hidden="true" />
        </button>
      ),
    });
  }

  return (
    <BarFrame
      barRef={barRef}
      left={screenLeft}
      top={screenTop}
      keepOnCompact={keepOnCompact}
      after={
        /* ─── Object actions ──────────────────────────────────────────
         * ⋯, the object menu's list (as a right-click's), and on a touch
         * screen Delete, which a phone has no key for; outside the
         * scrolling strip so they stay in view when a busy selection
         * makes it scroll sideways. Duplicate is in ⋯. A viewer's or a
         * commenter's: ⋯ alone, with the rows that change nothing. */
        viewActions ? (
          <div
            role="group"
            aria-label="Object actions"
            className="flex shrink-0 items-center pr-1.5"
          >
            {(sectionsShown || extraGroups.length > 0) && <ToolbarSeparator />}
            <SelectionMenuButton
              selection={selection}
              actions={viewActions}
              allLocked={plan.allLocked}
              readOnly
            />
          </div>
        ) : (
          touchActions &&
          deletes && (
            <div
              role="group"
              aria-label="Object actions"
              className={cn(
                "shrink-0 items-center gap-0.5 pr-1.5",
                plan.allLocked ? "hidden pointer-coarse:flex" : "flex"
              )}
            >
              <ToolbarSeparator />
              {!plan.allLocked && (
                <SelectionMenuButton
                  selection={selection}
                  actions={touchActions}
                  allLocked={plan.allLocked}
                />
              )}
              <button
                type="button"
                onClick={touchActions.deleteSelected}
                aria-label="Delete selection"
                title="Delete (Del)"
                className="hidden w-11 h-11 rounded items-center justify-center text-danger hover:bg-danger/10 transition-colors pointer-coarse:flex"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )
        )
      }
    >
      <PropertySections
        selection={selection}
        onPatch={patchAndRemember}
        onOpenCardDetail={onOpenCardDetail}
        onAddKanbanCard={onAddKanbanCard}
        cardEdit={cardEdit}
        mode={mode}
        lockedIds={lockedIds}
        liveIds={liveIds}
        actions={mode === "edit" ? objectActions : undefined}
        leadGroups={leadGroups}
        extraGroups={extraGroups}
      />
    </BarFrame>
  );
}

/** px a wheel's line (deltaMode 1) scrolls; a page (2) is the strip's width. */
const WHEEL_LINE_PX = 16;

/**
 * The bar's box and its scrolling strip. One row that scrolls sideways
 * with a hidden scrollbar: the mouse wheel scrolls it (natively, as a
 * React wheel listener is passive and the browser would zoom or scroll
 * the page), a pinch over it does nothing, and neither reaches the board
 * under it (whose wheel zoom also skips `[data-board-bar]`). An end that
 * hides controls fades out. `after` sits outside the strip, always in
 * view.
 */
function BarFrame({
  barRef,
  left,
  top,
  keepOnCompact,
  after,
  children,
}: {
  barRef: RefCallback<HTMLElement>;
  left: number;
  top: number;
  keepOnCompact: boolean;
  after?: ReactNode;
  children: ReactNode;
}) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const setFrame = useCallback(
    (el: HTMLDivElement | null) => {
      frameRef.current = el;
      barRef(el);
    },
    [barRef]
  );
  const mask = scrollFadeMask("x", useScrollEdges(stripRef, "x"));

  useEffect(() => {
    const frame = frameRef.current;
    const strip = stripRef.current;
    if (!frame || !strip) return;
    const onWheel = (e: WheelEvent) => {
      // Ctrl + wheel (a trackpad's pinch) would zoom the page here.
      e.preventDefault();
      // Nor does it reach the board: its gestures take a Ctrl + wheel as
      // a pinch, whatever it's over.
      e.stopPropagation();
      // A pinch isn't a scroll: the strip stays where it is.
      if (e.ctrlKey) return;
      const unit = e.deltaMode === 1 ? WHEEL_LINE_PX : e.deltaMode === 2 ? strip.clientWidth : 1;
      // A plain wheel turns vertically; a trackpad swipes either way.
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta !== 0) strip.scrollLeft += delta * unit;
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div
      ref={setFrame}
      role="toolbar"
      aria-label="Object properties"
      data-canvas-export-ignore="true"
      // The board's wheel zoom and its gestures leave the bar alone.
      data-board-bar=""
      data-bar-fields=""
      style={{
        position: "absolute",
        left,
        top,
        transform: "translateX(-50%)",
        zIndex: BOARD_Z.propertyPanel,
      }}
      // Width: its content (`w-max`, so a bar near the stage edge never
      // shrink-wraps), capped at 640 px and at the STAGE width less 8 px
      // a side — a `95vw` cap was wider than a phone's stage, which clips
      // it. `left` is clamped to match (clampBarCenterX). A compact board
      // has the selection bar and its Style peek instead, for an editor
      // (keepOnCompact).
      className={cn(
        "flex w-max items-center max-w-[min(calc(100%-1rem),640px)]",
        BAR_CORNERS,
        BOARD_PAPER,
        !keepOnCompact && "compact-board:!hidden"
      )}
    >
      <div
        ref={stripRef}
        data-bar-strip=""
        // The fade on every pointer: the bar hides its scrollbar for a mouse too.
        className="flex min-w-0 flex-nowrap items-center gap-0.5 overflow-x-auto px-1.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:var(--scroll-fade)] [-webkit-mask-image:var(--scroll-fade)]"
        style={scrollFadeStyle(mask)}
      >
        {children}
      </div>
      {after}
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
