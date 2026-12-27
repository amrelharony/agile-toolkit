"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import { noticesHeight } from "@/lib/layout/shell-notices";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The stage's viewport height, for BOARD_FILL_H: 100dvh (it follows a
 * phone's collapsing address bar) where the browser knows it, 100vh before
 * that (Safari < 15.4, Chrome < 108, Firefox < 101). Without the fallback
 * those browsers would meet 100dvh inside the custom property only at
 * computed-value time, reset the stage's height to its initial value, and
 * collapse the board to 0 px: everything in it is absolutely positioned.
 * Put these classes on the element that uses the height.
 */
export const BOARD_VH = "[--board-vh:100vh] supports-[height:100dvh]:[--board-vh:100dvh]";

/**
 * The stage's height: everything under the app header (and under Amr when
 * he's parked up there on a phone) down to the home-indicator safe area.
 * The app's notices stand above the header and just under it
 * (components/layout/shell-notices), and the board gives them their room
 * while they're up.
 */
export const BOARD_FILL_H =
  "calc(var(--board-vh) - var(--header-h) - var(--shell-notice-h, 0px) - var(--amr-band-top, 0px) - env(safe-area-inset-bottom, 0px))";

/**
 * A length custom property in px, as the browser resolves it. The app sets
 * --header-h and Amr's bands as calc() expressions ("calc(3.5rem + 0px)"),
 * which parseFloat reads as NaN, so a probe element lays the value out
 * instead. An unset property counts as 0.
 */
export function cssLengthPx(name: string): number {
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.dataset.cssLength = name;
  probe.style.cssText = `position:absolute;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:var(${name}, 0px)`;
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return Number.isFinite(h) ? h : 0;
}

/**
 * On <html> while the board is on the page: where :has() isn't known, the
 * row of sites between the header and the board goes by this (globals.css).
 */
export const BOARD_FILL_ATTR = "data-board-fill";

/**
 * Holds the page still under the board, which is the whole page. The stage
 * stays where it is in it (so nothing has to fight the tool page's wrapper
 * or the sidebar with `position: fixed`), BOARD_FILL_H tall; the page
 * scrolls its top up under the header, in case anything above it still
 * takes room, and stops scrolling (and stops a scroll chaining out of it)
 * until the board is left. A resize or a rotation re-aligns it. The app's
 * notices are never scrolled away: on a page that can't scroll, nobody could
 * get back to one to read it or close it.
 */
export function useBoardFillScreen(stageRef: RefObject<HTMLElement | null>): void {
  useIsomorphicLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const root = document.documentElement;
    const align = () => {
      const top = window.scrollY + stage.getBoundingClientRect().top;
      // The notices measured, not read off <html>: one that has just come back
      // (a presentation ends) or wrapped (a phone turns) is on the page before
      // its height is there, and the page scrolled by the difference. While a
      // phone's address bar shows, the page is taller than the screen, so it
      // stayed there, the notice cut in two.
      const above = noticesHeight() + cssLengthPx("--header-h") + cssLengthPx("--amr-band-top");
      window.scrollTo({ top: Math.max(0, top - above), behavior: "instant" as ScrollBehavior });
    };
    root.setAttribute(BOARD_FILL_ATTR, "");
    align();
    const prevOverflow = root.style.overflow;
    const prevOverscroll = root.style.overscrollBehavior;
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    window.addEventListener("resize", align);
    return () => {
      window.removeEventListener("resize", align);
      root.removeAttribute(BOARD_FILL_ATTR);
      root.style.overflow = prevOverflow;
      root.style.overscrollBehavior = prevOverscroll;
    };
  }, [stageRef]);
}
