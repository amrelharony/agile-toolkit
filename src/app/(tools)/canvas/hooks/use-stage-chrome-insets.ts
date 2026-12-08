"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Marks the stage's chrome that the board's floating bars (the property
 * bar, the align bar) keep clear of, with the edge it hugs: "top" for the
 * board toolbar, the tag row, the voice corner and the role badge, "left"
 * for the tool rail. The board viewport is its own stacking context
 * (lib/layers.ts), so chrome out on the stage paints over anything inside
 * it: a bar placed under the toolbar couldn't be seen or used. "bottom"
 * and "right" mark chrome only the board's safe rect counts
 * (lib/board-safe-rect): a compact board's bottom row and status slot.
 */
export const BOARD_CHROME_ATTR = "data-board-chrome";

/** How far the stage's chrome reaches into the board, px from its top and left edges. */
export interface ChromeInsets {
  top: number;
  left: number;
}

export const NO_CHROME_INSETS: ChromeInsets = { top: 0, left: 0 };

/** The chrome's reach into `viewport` now (chrome with no box, or off the board, counts for nothing). */
export function measureChromeInsets(viewport: HTMLElement): ChromeInsets {
  const box = viewport.getBoundingClientRect();
  let top = 0;
  let left = 0;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[${BOARD_CHROME_ATTR}]`))) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.right <= box.left || r.left >= box.right || r.bottom <= box.top || r.top >= box.bottom) {
      continue;
    }
    const edge = el.getAttribute(BOARD_CHROME_ATTR);
    if (edge === "left") left = Math.max(left, r.right - box.left);
    // The bottom row and anything on the right (the board's safe rect
    // counts them) are below or beside the bars, never over their top.
    else if (edge !== "bottom" && edge !== "right") top = Math.max(top, r.bottom - box.top);
  }
  return { top: Math.round(top), left: Math.round(left) };
}

/**
 * The stage chrome's insets into the board while `active` (a floating bar
 * is up), kept current as the chrome changes size (a phone turned, the
 * tag row filling) or comes and goes (the tag row's first tag, Present).
 * Measured then, not on every render: the bars re-render with the camera.
 */
export function useStageChromeInsets(
  viewportRef: RefObject<HTMLElement | null>,
  active: boolean
): ChromeInsets {
  const [insets, setInsets] = useState<ChromeInsets>(NO_CHROME_INSETS);
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!active || !viewport) return;
    const read = () => {
      const next = measureChromeInsets(viewport);
      setInsets((prev) => (prev.top === next.top && prev.left === next.left ? prev : next));
    };
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read);
    const watch = () => {
      if (!resize) return;
      resize.disconnect();
      resize.observe(viewport);
      document
        .querySelectorAll<HTMLElement>(`[${BOARD_CHROME_ATTR}]`)
        .forEach((el) => resize.observe(el));
    };
    // The chrome sits beside the board in the stage (/canvas) or one level
    // up (the guest board).
    const changes = new MutationObserver(() => {
      watch();
      read();
    });
    const stage = viewport.parentElement;
    if (stage) changes.observe(stage, { childList: true });
    if (stage?.parentElement) changes.observe(stage.parentElement, { childList: true });
    watch();
    read();
    return () => {
      resize?.disconnect();
      changes.disconnect();
    };
  }, [viewportRef, active]);
  return insets;
}
