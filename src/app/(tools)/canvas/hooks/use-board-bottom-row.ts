"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { isDockColumn } from "../lib/thumb-dock-layout";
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

/** On the dock while it's a column down the board's left (a landscape board). */
export const DOCK_COLUMN_ATTR = "data-dock-column";

/**
 * On the stage while the dock is a column: its width and a 0.5rem gap. The
 * row's left edge moves past it, and so does what keeps to the row's box
 * (the status slot, the touch tips, the empty-board hint); the column
 * steps back out by as much (thumb-dock's Dock). Unset otherwise.
 */
export const DOCK_COLUMN_VAR = "--board-dock-col";

export interface BottomRowInput {
  /** The board takes the compact layout (useCompactBoard). */
  compact: boolean;
  /** The row shows (not while presenting). */
  active: boolean;
}

export interface BottomRow {
  /**
   * The dock is a column down the board's left: the board is landscape
   * (lib/thumb-dock-layout's isDockColumn).
   */
  column: boolean;
  /**
   * For the stage's style: the row's box as
   * --board-row-left, --board-row-right and --board-row-bottom, which the
   * row (thumb-dock's BoardBottomRow) and the status slot over it use.
   */
  vars: CSSProperties;
}

/**
 * A compact board's bottom row: whether its dock is a row or a column, and,
 * while it shows, the room it takes, published for what keeps clear of it
 * (CHROME_BOTTOM_VAR, DOCK_ROOM_VAR). Measured, since the row's height
 * follows the text size, and whether a status is up.
 */
export function useBoardBottomRow(
  stageRef: RefObject<HTMLElement | null>,
  input: Readonly<BottomRowInput>
): BottomRow {
  const { compact, active } = input;
  const [column, setColumn] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const stage = stageRef.current;
    if (!compact || !stage) {
      setColumn(false);
      return;
    }
    const read = () => setColumn(isDockColumn(stage.clientWidth, stage.clientHeight));
    read();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    ro?.observe(stage);
    window.addEventListener("resize", read);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [compact, stageRef]);

  // The sheets read it (the chrome store's dockColumn): with the dock a
  // column, a sheet opens from the other side, even where the screen itself is a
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
        stage.style.removeProperty(DOCK_COLUMN_VAR);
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
      measureColumn(stage);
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
    // The status slot comes and goes, and the row steps aside for a peek
    // and comes back.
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
      stage.style.removeProperty(DOCK_COLUMN_VAR);
    };
  }, [compact, active, column, stageRef]);

  return useMemo(() => {
    const vars = {
      "--board-row-left": column ? `calc(0.5rem + var(${DOCK_COLUMN_VAR}, 0px))` : "0.5rem",
      "--board-row-right": "0.5rem",
      "--board-row-bottom": "0.5rem",
    } as CSSProperties;
    return { column, vars };
  }, [column]);
}

/** The room the dock's column takes, published on the stage, or cleared while there's no column. */
function measureColumn(stage: HTMLElement) {
  const r = stage.querySelector(`[${DOCK_COLUMN_ATTR}]`)?.getBoundingClientRect();
  if (r && r.width > 0) {
    stage.style.setProperty(DOCK_COLUMN_VAR, `calc(${Math.round(r.width)}px + 0.5rem)`);
  } else {
    stage.style.removeProperty(DOCK_COLUMN_VAR);
  }
}
