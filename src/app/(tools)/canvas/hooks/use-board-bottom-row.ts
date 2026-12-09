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
import { dockPlacement } from "../lib/thumb-dock-layout";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Marks the bottom row's box (thumb-dock's BoardBottomRow): the dock and the pill. */
export const DOCK_ROW_ATTR = "data-board-dock-row";

/**
 * On the row while a peek stands in for it (the selection's Style): it has
 * no box then, so its room isn't measured, and it is measured again as
 * the mark comes off. A class change alone would go unseen.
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
  const [box, setBox] = useState({ stageW: 0, viewportW: 0, viewportH: 0, remPx: 16 });

  useIsomorphicLayoutEffect(() => {
    if (!compact) return;
    const stage = stageRef.current;
    if (!stage) return;
    const read = () => {
      const next = {
        stageW: stage.clientWidth,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        remPx: readRemPx(),
      };
      setBox((b) =>
        b.stageW === next.stageW &&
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

  // The room the row takes, published while it shows.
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
      // edge and stay there once the row is back).
      if (stage.querySelector(`[${DOCK_ROW_HIDDEN_ATTR}]`)) return;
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
      attributeFilter: [DOCK_ROW_HIDDEN_ATTR],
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
    };
  }, [compact, active, stageRef]);

  return useMemo(() => {
    const amr = { width: box.viewportW, height: box.viewportH, compact, corner, mounted };
    const reserve = amrReserve(amr);
    // Before the stage is measured, beside him (where it is at most widths).
    const place = box.stageW > 0 ? dockPlacement(box.stageW, box.remPx, amr) : null;
    const lifted = place?.lifted ?? false;
    const side = place && !place.beside ? null : reserve.side;
    const atAmr = "var(--board-amr-reserve)";
    const vars = {
      "--board-amr-reserve": reserve.css,
      "--board-row-left": side === "left" ? atAmr : "0.5rem",
      "--board-row-right": side === "right" ? atAmr : "0.5rem",
      "--board-row-bottom": lifted ? `calc(${amrBandCss(box.viewportW)} + 0.25rem)` : "0.5rem",
    } as CSSProperties;
    return { reserve, lifted, side, vars };
  }, [box, compact, corner, mounted]);
}
