"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import type { AmrCorner, AmrSide } from "@/components/agent/mascot/amr-geometry";
import { amrBandCss, amrReserve, type AmrReserve } from "../lib/amr-reserve";
import { dockPlacement, isDockColumn } from "../lib/thumb-dock-layout";
import { useBoardChromeStore } from "./use-board-chrome-store";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Marks the bottom row's box (thumb-dock's BoardBottomRow): the dock and the pill. */
export const DOCK_ROW_ATTR = "data-board-dock-row";

/**
 * On the row while something stands in for it (the selection's Style peek,
 * or the edit bar while text is edited): it has no box then, so its room
 * isn't measured, and it is measured again as the mark comes off. A class
 * change alone would go unseen.
 */
export const DOCK_ROW_HIDDEN_ATTR = "data-row-hidden";

/**
 * The variable for the room a compact board's bottom chrome takes, px. On
 * the stage, from the stage's bottom edge, for what is laid out in it (the
 * empty board's card and hint); on the page's root, from the screen's
 * bottom, home indicator included, for what is fixed to the screen (the
 * toasts, an open mic's notice). Unset while the board isn't compact.
 */
export const CHROME_BOTTOM_VAR = "--board-chrome-bottom";

/**
 * On the stage: the room the dock and the pill take from its bottom edge,
 * px. The status slot stands on it (it counts in CHROME_BOTTOM_VAR, so it
 * can't stand on that).
 */
export const DOCK_ROOM_VAR = "--board-dock-room";

/**
 * On the dock while it's a column (a landscape board), the side it's on:
 * "left" or "right". Measured for the room it takes (dockColumnRoomVar).
 */
export const DOCK_COLUMN_ATTR = "data-dock-column";

/**
 * On the stage while the dock is a column on `side`: its width and a
 * 0.5rem gap. The row's edge on that side moves past it (the row is the
 * pill's then), and so does what keeps to the row's box (the status slot,
 * the touch tips, the empty-board hint); the column steps back out by as
 * much (thumb-dock's Dock). Unset otherwise.
 */
export function dockColumnRoomVar(side: AmrSide): string {
  return `--board-dock-col-${side}`;
}

/**
 * On the page's root while the dock is a column on that side: how far a
 * side sheet on the same side keeps from the screen's edge, px, so the
 * column stays in view and in reach beside it (canvas-sheet). Unset
 * otherwise.
 */
export const DOCK_SHEET_LEFT_VAR = "--board-dock-left";
export const DOCK_SHEET_RIGHT_VAR = "--board-dock-right";

/** The px in 1rem, laid out (a browser's text size setting changes it). */
function readRemPx(): number {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:absolute;top:0;left:0;width:0;height:1rem;visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const px = probe.getBoundingClientRect().height;
  probe.remove();
  return px > 0 ? px : 16;
}

export interface BottomRowInput {
  /** The board takes the compact layout (useCompactBoard). */
  compact: boolean;
  /** The row shows (not while presenting). */
  active: boolean;
  /** Amr's parked corner (the mascot store's `corner`). */
  corner: AmrCorner;
  /** Amr is on the page (not on the guest board). */
  mounted: boolean;
}

export interface BottomRow {
  /** The room kept for Amr (the stage's --board-amr-reserve) and his side. */
  reserve: AmrReserve;
  /**
   * The dock is a column, on the side away from Amr: the board is
   * landscape (lib/thumb-dock-layout's isDockColumn). Never lifted then.
   */
  column: boolean;
  /** The row goes over his spot, the full width (lib/thumb-dock-layout). */
  lifted: boolean;
  /** The side of the row he stands at: his, unless it's lifted over him. */
  side: AmrSide | null;
  /**
   * For the stage's style: --board-amr-reserve, and the row's box as
   * --board-row-left, --board-row-right and --board-row-bottom, which the
   * row (thumb-dock's BoardBottomRow) and the status slot over it use.
   */
  vars: CSSProperties;
}

/**
 * A compact board's bottom row: where it goes (beside Amr or over him, from
 * the stage's width and the root font), and, while it shows, the room it
 * takes, published for what keeps clear of it (CHROME_BOTTOM_VAR,
 * DOCK_ROOM_VAR). Measured, since the row's height follows the slots that
 * fit, whether the pill wraps above the dock and whether a status is up.
 */
export function useBoardBottomRow(
  stageRef: RefObject<HTMLElement | null>,
  input: Readonly<BottomRowInput>
): BottomRow {
  const { compact, active, corner, mounted } = input;
  const [box, setBox] = useState({
    stageW: 0,
    stageH: 0,
    viewportW: 0,
    viewportH: 0,
    remPx: 16,
  });

  useIsomorphicLayoutEffect(() => {
    if (!compact) return;
    const stage = stageRef.current;
    if (!stage) return;
    const read = () => {
      const next = {
        stageW: stage.clientWidth,
        stageH: stage.clientHeight,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        remPx: readRemPx(),
      };
      setBox((b) =>
        b.stageW === next.stageW &&
        b.stageH === next.stageH &&
        b.viewportW === next.viewportW &&
        b.viewportH === next.viewportH &&
        b.remPx === next.remPx
          ? b
          : next
      );
    };
    read();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    ro?.observe(stage);
    window.addEventListener("resize", read);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [compact, stageRef]);

  const column = compact && isDockColumn(box.stageW, box.stageH);

  // The sheets read it (the chrome store's dockColumn): with the dock a
  // column, a sheet opens beside it, even where the screen itself is a
  // little taller than wide (a split screen's half) and its orientation
  // says portrait. The board, not the screen, decides.
  const setDockColumn = useBoardChromeStore((s) => s.setDockColumn);
  useIsomorphicLayoutEffect(() => {
    setDockColumn(column);
    return () => setDockColumn(false);
  }, [column, setDockColumn]);

  // The room the row takes, published while it shows (measured again as
  // the dock turns into a column or back, in the same frame).
  useIsomorphicLayoutEffect(() => {
    if (!compact || !active) return;
    const stage = stageRef.current;
    if (!stage) return;
    const root = document.documentElement;
    let frame = 0;
    const measure = () => {
      frame = 0;
      // Out of view under a peek: what stands on it keeps the room it had
      // (measured as nothing, the status slot would drop to the board's
      // edge and stay there once the row is back). Its column is out of
      // view too, so its room goes: the edit bar and a side sheet take
      // the board's edge back (measured again as the row comes back).
      if (stage.querySelector(`[${DOCK_ROW_HIDDEN_ATTR}]`)) {
        clearColumn(stage, root);
        return;
      }
      const bottom = stage.getBoundingClientRect().bottom;
      let rowTop = bottom;
      let chromeTop = bottom;
      for (const el of Array.from(
        stage.querySelectorAll<HTMLElement>(`[data-board-chrome="bottom"], [${DOCK_ROW_ATTR}]`)
      )) {
        const r = el.getBoundingClientRect();
        // Hidden on a compact board (the zoom bars): no box.
        if (r.width === 0 && r.height === 0) continue;
        if (el.hasAttribute(DOCK_ROW_ATTR)) rowTop = Math.min(rowTop, r.top);
        else chromeTop = Math.min(chromeTop, r.top);
      }
      chromeTop = Math.min(chromeTop, rowTop);
      measureColumn(stage, root);
      const screen = root.clientHeight || window.innerHeight;
      stage.style.setProperty(DOCK_ROOM_VAR, `${Math.max(0, Math.round(bottom - rowTop))}px`);
      stage.style.setProperty(
        CHROME_BOTTOM_VAR,
        `${Math.max(0, Math.round(bottom - chromeTop))}px`
      );
      root.style.setProperty(CHROME_BOTTOM_VAR, `${Math.max(0, Math.round(screen - chromeTop))}px`);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    ro?.observe(stage);
    // The status slot comes and goes, the pill wraps as slots show, and
    // the row steps aside for a peek and comes back.
    const mo = new MutationObserver(schedule);
    mo.observe(stage, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [DOCK_ROW_HIDDEN_ATTR, DOCK_COLUMN_ATTR],
    });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      stage.style.removeProperty(DOCK_ROOM_VAR);
      stage.style.removeProperty(CHROME_BOTTOM_VAR);
      root.style.removeProperty(CHROME_BOTTOM_VAR);
      clearColumn(stage, root);
    };
  }, [compact, active, column, stageRef]);

  return useMemo(() => {
    const amr = { width: box.viewportW, height: box.viewportH, compact, corner, mounted };
    const reserve = amrReserve(amr);
    // Before the stage is measured, beside him (where it is at most widths).
    // A column leaves the row to the pill, which always fits beside him.
    const place = box.stageW > 0 && !column ? dockPlacement(box.stageW, box.remPx, amr) : null;
    const lifted = place?.lifted ?? false;
    const side = place && !place.beside ? null : reserve.side;
    const atAmr = "var(--board-amr-reserve)";
    // The row's edge away from him: past the column on the column's side
    // (the side away from him, the left with no Amr: thumb-dock's Dock).
    const columnEdge: AmrSide = side === "left" ? "right" : "left";
    const away = (edge: AmrSide) =>
      column && edge === columnEdge
        ? `calc(0.5rem + var(${dockColumnRoomVar(edge)}, 0px))`
        : "0.5rem";
    const vars = {
      "--board-amr-reserve": reserve.css,
      "--board-row-left": side === "left" ? atAmr : away("left"),
      "--board-row-right": side === "right" ? atAmr : away("right"),
      "--board-row-bottom": lifted ? `calc(${amrBandCss(box.viewportW)} + 0.25rem)` : "0.5rem",
    } as CSSProperties;
    return { reserve, column, lifted, side, vars };
  }, [box, column, compact, corner, mounted]);
}

/**
 * The room the dock's column takes, published (dockColumnRoomVar on the
 * stage, the sheets' DOCK_SHEET_*_VAR on the root), or cleared while
 * there's no column.
 */
function measureColumn(stage: HTMLElement, root: HTMLElement) {
  const column = stage.querySelector<HTMLElement>(`[${DOCK_COLUMN_ATTR}]`);
  const r = column?.getBoundingClientRect();
  if (!column || !r || r.width <= 0) {
    clearColumn(stage, root);
    return;
  }
  const edge: AmrSide = column.getAttribute(DOCK_COLUMN_ATTR) === "right" ? "right" : "left";
  const other: AmrSide = edge === "left" ? "right" : "left";
  stage.style.setProperty(dockColumnRoomVar(edge), `calc(${Math.round(r.width)}px + 0.5rem)`);
  stage.style.removeProperty(dockColumnRoomVar(other));
  // A sheet beside it starts 8 px past it.
  const screenW = root.clientWidth || window.innerWidth;
  const sheetEdge = edge === "left" ? Math.round(r.right) + 8 : Math.round(screenW - r.left) + 8;
  root.style.setProperty(
    edge === "left" ? DOCK_SHEET_LEFT_VAR : DOCK_SHEET_RIGHT_VAR,
    `${sheetEdge}px`
  );
  root.style.removeProperty(edge === "left" ? DOCK_SHEET_RIGHT_VAR : DOCK_SHEET_LEFT_VAR);
}

function clearColumn(stage: HTMLElement, root: HTMLElement) {
  stage.style.removeProperty(dockColumnRoomVar("left"));
  stage.style.removeProperty(dockColumnRoomVar("right"));
  root.style.removeProperty(DOCK_SHEET_LEFT_VAR);
  root.style.removeProperty(DOCK_SHEET_RIGHT_VAR);
}
