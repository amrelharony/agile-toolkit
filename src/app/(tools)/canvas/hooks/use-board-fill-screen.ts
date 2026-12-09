"use client";

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The stage's viewport height, for BOARD_MAX_H and BOARD_FILL_H: 100dvh
 * (it follows a phone's collapsing address bar) where the browser knows
 * it, 100vh before that (Safari < 15.4, Chrome < 108, Firefox < 101).
 * Without the fallback those browsers would meet 100dvh inside the custom
 * property only at computed-value time, reset the stage's min- and
 * max-height (or its full-screen height) to their initial values, and
 * collapse the board to 0 px: everything in it is absolutely positioned.
 * Put these classes on the element that uses the two heights.
 */
export const BOARD_VH = "[--board-vh:100vh] supports-[height:100dvh]:[--board-vh:100dvh]";

/**
 * The tallest the board stage may be: the visible viewport (BOARD_VH)
 * less the sticky app header, the space a phone keeps for Amr
 * (mascot-assistant's --amr-band-top / -bottom; just the home-indicator
 * safe area where he has none) and a 1 rem gap. So the whole board, zoom
 * controls included, fits on screen once scrolled to, and there is always
 * page above or below it to scroll from.
 */
export const BOARD_MAX_H =
  "calc(var(--board-vh) - var(--header-h) - var(--amr-band-top, 0px) - var(--amr-band-bottom, env(safe-area-inset-bottom, 0px)) - 1rem)";

/**
 * The stage's height while it fills the screen: everything under the app
 * header (and under Amr when he's parked up there on a phone) down to the
 * home-indicator safe area. Amr stands over its bottom-right corner, as he
 * does over the page; the zoom controls sit bottom-left on touch.
 */
export const BOARD_FILL_H =
  "calc(var(--board-vh) - var(--header-h) - var(--amr-band-top, 0px) - env(safe-area-inset-bottom, 0px))";

/** The switch only renders for this pointer (ZoomControls' touch row). */
const COARSE_POINTER = "(pointer: coarse)";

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

export interface BoardFillScreen {
  /** The board fills the screen now (forced or chosen). */
  on: boolean;
  /** The switch is on: the visitor chose it. */
  chosen: boolean;
  toggle: () => void;
}

/**
 * "Board fills the screen": forced on a compact board (a phone), and the
 * "Focus board" switch on a touch board that isn't compact (a tablet).
 * The stage stays where it is in the
 * page (so nothing remounts and no `position: fixed` has to fight the tool
 * page's transformed wrapper or the sidebar); it grows to BOARD_FILL_H,
 * the page scrolls its top up under the header, and the page stops
 * scrolling (and stops a scroll chaining out of it) until it's switched
 * off. A rotation re-aligns it.
 *
 * `forced` is a compact board, where the board is the page: it fills the
 * screen with no switch, for as long as the board stays compact.
 */
export function useBoardFillScreen(
  stageRef: RefObject<HTMLElement | null>,
  opts: { forced?: boolean } = {}
): BoardFillScreen {
  const forced = opts.forced ?? false;
  const [chosen, setChosen] = useState(false);
  const toggle = useCallback(() => setChosen((v) => !v), []);
  const on = forced || chosen;

  useIsomorphicLayoutEffect(() => {
    if (!on) return;
    const stage = stageRef.current;
    if (!stage) return;
    const root = document.documentElement;
    const align = () => {
      const top = window.scrollY + stage.getBoundingClientRect().top;
      const target = Math.max(0, top - cssLengthPx("--header-h") - cssLengthPx("--amr-band-top"));
      window.scrollTo({ top: target, behavior: "instant" as ScrollBehavior });
    };
    align();
    const prevOverflow = root.style.overflow;
    const prevOverscroll = root.style.overscrollBehavior;
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    window.addEventListener("resize", align);
    return () => {
      window.removeEventListener("resize", align);
      root.style.overflow = prevOverflow;
      root.style.overscrollBehavior = prevOverscroll;
    };
  }, [on, stageRef]);

  // The switch shows only while the primary pointer is coarse. When that
  // stops (a 2-in-1 leaving tablet mode, a tablet gaining a trackpad) the
  // switch goes, and the page would stay locked under a full-screen board
  // with no way back short of a reload. So a chosen full screen ends with
  // it. A forced one has no switch to lose: it ends when the board stops
  // being compact.
  useEffect(() => {
    if (!chosen || typeof window.matchMedia !== "function") return;
    const coarse = window.matchMedia(COARSE_POINTER);
    if (typeof coarse.addEventListener !== "function") return;
    const onChange = (e: MediaQueryListEvent) => {
      if (!e.matches) setChosen(false);
    };
    coarse.addEventListener("change", onChange);
    return () => coarse.removeEventListener("change", onChange);
  }, [chosen]);

  return { on, chosen, toggle };
}
