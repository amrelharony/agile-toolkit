"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  SHELL_NOTICE_EVENT,
  SHELL_NOTICE_VAR,
  SHELL_NOTICES_ATTR,
  noticesHeight,
  shellNoticeBoxes,
} from "@/lib/layout/shell-notices";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Keeps the notices' height on <html>, and says so when it has changed. */
function publish() {
  const { style } = document.documentElement;
  const height = noticesHeight();
  const next = height > 0 ? `${height}px` : "";
  if (style.getPropertyValue(SHELL_NOTICE_VAR) === next) return;
  if (next) style.setProperty(SHELL_NOTICE_VAR, next);
  else style.removeProperty(SHELL_NOTICE_VAR);
  document.dispatchEvent(new Event(SHELL_NOTICE_EVENT));
}

/**
 * Around the app's own notices: above the site header the storage banner (the
 * browser stopped saving, or this page stopped syncing until it reloads) and a
 * newer copy kept aside (app-shell), just under it the sync one (signed out, or
 * paused; header). They stand in the page's flow and push it
 * down, which a page that scrolls has room for. The canvas doesn't scroll: its
 * board fills the screen under the header, so a notice pushed the board's
 * bottom bar (zoom, Help, Ask Amr) off the screen. So their height together
 * goes on <html>, and the board leaves it out (canvas
 * hooks/use-board-fill-screen), as do its sheets and dialogs and Amr's panel.
 *
 * No box of its own (`contents`): each notice stays a child of the shell's
 * column, so one that sticks to the top of the screen does for the whole
 * page, not only for the height of this box. On a board page, where nothing
 * scrolls away, it has one, and they scroll in it once they'd take too much
 * of the screen (globals.css).
 */
export function ShellNotices({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useIsomorphicLayoutEffect(() => {
    const around = ref.current;
    if (!around) return;
    shellNoticeBoxes.add(around);
    // As the words wrap, and as the box around them comes, goes or is capped.
    const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
    const watch = () => {
      sizes?.disconnect();
      for (const el of [around, ...Array.from(around.children)]) sizes?.observe(el);
      publish();
    };
    watch();
    // As one comes or goes.
    const list = new MutationObserver(watch);
    list.observe(around, { childList: true });
    return () => {
      list.disconnect();
      sizes?.disconnect();
      shellNoticeBoxes.delete(around);
      publish();
    };
  }, []);

  return (
    <div ref={ref} {...{ [SHELL_NOTICES_ATTR]: "" }} className="contents">
      {children}
    </div>
  );
}
