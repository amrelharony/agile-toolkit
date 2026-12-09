"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";
import { CANVAS_BOARD_ATTR } from "@/lib/whiteboard/keyboard";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A bar left with focus in it; the one that takes its slot takes the focus. */
let handOff = false;

/** The bar's first control a press can reach now (enabled, and shown). */
function firstControl(bar: HTMLElement): HTMLElement | null {
  return (
    Array.from(bar.querySelectorAll<HTMLElement>("button:not([disabled])")).find(
      (b) => window.getComputedStyle(b).display !== "none"
    ) ?? null
  );
}

/**
 * Focus across a compact board's bottom-row swap: the selection bar takes
 * the thumb dock's slot while something is selected, and gives it back as
 * the selection clears. When the bar or dock that goes had focus (Delete
 * pressed on the bar from a keyboard, say), the one that comes in takes it
 * on its first control, rather than focus dropping to <body> with the
 * removed button; with none coming in, the board takes it.
 */
export function useBottomBarFocus(ref: RefObject<HTMLElement | null>): void {
  useIsomorphicLayoutEffect(() => {
    const bar = ref.current;
    if (handOff && bar) {
      handOff = false;
      firstControl(bar)?.focus({ preventScroll: true });
    }
    return () => {
      // Still in the page here: a removed bar's layout cleanup runs
      // before its box goes, and before its successor's layout effect.
      if (!bar || !bar.contains(document.activeElement)) return;
      handOff = true;
      queueMicrotask(() => {
        if (!handOff) return;
        handOff = false;
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        document
          .querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)
          ?.focus({ preventScroll: true });
      });
    };
  }, [ref]);
}
