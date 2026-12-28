"use client";

/**
 * How large a wall's content is drawn. A wall is looked at from across the
 * room, so it goes up to 1.4 times the page's own size; but nobody is there to
 * scroll it, so it goes down as far as it must for all of it to be on the
 * screen. Tried again whenever the content or the screen changes.
 *
 * It scales with `transform`, never with `zoom`: under `zoom` Safari enlarges
 * the letters and leaves the lines, gaps and margins as they were (Tailwind
 * gives those in rem), so one line's tails ran into the next.
 */

import { useLayoutEffect, type RefObject } from "react";

/** From this width up the page is a wall; below it, it scrolls (Tailwind's `lg`). */
const WALL = "(min-width: 1024px)";

/** In percent: whole numbers, so that every step comes out exact. */
const LARGEST = 140;
/** Any smaller and nobody could read it: then it scrolls at the page's own size. */
const SMALLEST = 60;
const STEP = 5;

/** Draws `inner` as large as `box`, its parent, has room for. */
export function fitWall(box: HTMLElement, inner: HTMLElement): void {
  const wall = window.matchMedia?.(WALL).matches ?? false;
  const layer = box.closest("[data-wall-view]");
  const place = layer?.scrollTop ?? 0;
  box.style.overflow = wall ? "hidden" : "";
  for (let percent = LARGEST; wall && percent >= SMALLEST; percent -= STEP) {
    const scale = percent / 100;
    // As wide and as tall as the box once it is scaled.
    const side = `${100 / scale}%`;
    inner.style.cssText = `position:absolute;left:0;top:0;width:${side};height:${side};transform-origin:0 0;transform:scale(${scale})`;
    if (inner.scrollHeight <= inner.clientHeight + 1) return;
  }
  box.style.overflow = "";
  // As much air below it as above the title, once it is scrolled to its end.
  inner.style.cssText = wall ? "padding-bottom:2rem" : "";
  // The sizes tried took it back to the top.
  if (layer && layer.scrollTop !== place) layer.scrollTop = place;
}

/** Keeps `inner` fitted to `box` while the wall is `open`. */
export function useWallFit(
  open: boolean,
  box: RefObject<HTMLElement | null>,
  inner: RefObject<HTMLElement | null>
): void {
  useLayoutEffect(() => {
    const [outside, inside] = [box.current, inner.current];
    if (!open || !outside || !inside) return;
    const fit = () => fitWall(outside, inside);
    fit();
    const room = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    room?.observe(outside);
    const content = new MutationObserver(fit);
    content.observe(inside, { childList: true, subtree: true, characterData: true });
    // A picture has its height once it has come, and so has a font its width.
    inside.addEventListener("load", fit, true);
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => {
      room?.disconnect();
      content.disconnect();
      inside.removeEventListener("load", fit, true);
      document.fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, [open, box, inner]);
}
