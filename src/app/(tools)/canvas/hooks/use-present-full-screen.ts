"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

/**
 * On <html> while the board's frames are presented: the app's header,
 * sidebar and Amr step aside (globals.css) and the board, which fills what
 * is under the header, takes the whole window. "idle" once the mouse has
 * rested, when the pointer goes too.
 */
export const BOARD_PRESENTING_ATTR = "boardPresenting";

/**
 * Presenting fills the screen: the browser's full screen where it allows
 * it (a phone's Safari doesn't, nor does a start nobody pressed), and the
 * whole window everywhere. Leaving full screen the browser's own way (Esc,
 * a back gesture) ends the presentation, which then gives no key of its own.
 */
export function usePresentFullScreen(presenting: boolean, onExit: () => void): void {
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  useEffect(() => {
    if (!presenting) return;
    const root = document.documentElement;
    // The app's own presenting mode (components/presentation): its chrome
    // goes and its celebrations wait.
    const already = root.dataset.presenting !== undefined;
    root.dataset.presenting = "true";
    root.dataset[BOARD_PRESENTING_ATTR] = "";
    // The page lines the board up under the header on a resize
    // (use-board-fill-screen): the header has just gone, or come back.
    const realign = () => window.dispatchEvent(new Event("resize"));
    realign();

    let over = false;
    let ours = false;
    let wasFull = Boolean(document.fullscreenElement);
    const onChange = () => {
      const full = Boolean(document.fullscreenElement);
      if (wasFull && !full) exitRef.current();
      wasFull = full;
    };
    document.addEventListener("fullscreenchange", onChange);
    const leave = () => {
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    };
    if (!wasFull && root.requestFullscreen) {
      root.requestFullscreen().then(
        () => {
          ours = true;
          // Ended before the browser got there.
          if (over) leave();
        },
        () => {
          /* Not allowed here: the board fills the window all the same. */
        }
      );
    }
    return () => {
      over = true;
      document.removeEventListener("fullscreenchange", onChange);
      if (!already) delete root.dataset.presenting;
      delete root.dataset[BOARD_PRESENTING_ATTR];
      if (ours) leave();
      realign();
    };
  }, [presenting]);
}

/** How long the mouse rests before the presentation's bar goes, ms. */
export const PRESENT_IDLE_MS = 2500;

/**
 * True once the mouse has rested for PRESENT_IDLE_MS, so the bar and the
 * pointer leave the slide; any move brings them back. Never on a touch
 * screen, which has no move to bring them back with, nor while the mouse
 * is on the bar, the keyboard is in it, or `held`.
 */
export function usePresentIdle(barRef: RefObject<HTMLElement | null>, held: boolean): boolean {
  const coarse = useMediaQuery("(pointer: coarse)");
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (coarse || held) {
      setIdle(false);
      return;
    }
    let timer = 0;
    const wake = (e?: Event) => {
      setIdle(false);
      window.clearTimeout(timer);
      const bar = barRef.current;
      if (e?.target instanceof Node && bar?.contains(e.target)) return;
      timer = window.setTimeout(() => {
        if (!bar?.querySelector(":focus-visible")) setIdle(true);
      }, PRESENT_IDLE_MS);
    };
    wake();
    const events = ["pointermove", "pointerdown", "focusin", "focusout"] as const;
    for (const type of events) window.addEventListener(type, wake);
    return () => {
      window.clearTimeout(timer);
      for (const type of events) window.removeEventListener(type, wake);
    };
  }, [barRef, coarse, held]);
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (dataset[BOARD_PRESENTING_ATTR] !== undefined) {
      dataset[BOARD_PRESENTING_ATTR] = idle ? "idle" : "";
    }
  }, [idle]);
  return idle;
}
