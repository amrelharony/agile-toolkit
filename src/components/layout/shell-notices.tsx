"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  BELOW_HEADER_VAR,
  HEADER_TOP_VAR,
  SHELL_NOTICE_EVENT,
  SHELL_NOTICE_VAR,
  SHELL_NOTICES_ATTR,
  SHELL_STUCK_VAR,
  noticesHeight,
  readHeaderPlace,
  shellNoticeBoxes,
  stuckHeight,
} from "@/lib/layout/shell-notices";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A length on <html>, px, or not there at all (null). Says whether that changed it. */
function keep(name: string, px: number | null): boolean {
  const { style } = document.documentElement;
  const next = px === null ? "" : `${px}px`;
  if (style.getPropertyValue(name) === next) return false;
  if (next) style.setProperty(name, next);
  else style.removeProperty(name);
  return true;
}

/**
 * Keeps where the header is on <html> while there are notices: they push it
 * down the page, and it comes back up the screen as they scroll away.
 */
function place() {
  const up = document.documentElement.style.getPropertyValue(SHELL_NOTICE_VAR) !== "";
  const at = up ? readHeaderPlace() : null;
  keep(HEADER_TOP_VAR, at && at.top);
  keep(BELOW_HEADER_VAR, at && at.below);
}

/** Keeps the notices' heights on <html>, and says so when one has changed. */
function publish() {
  const resized = keep(SHELL_NOTICE_VAR, noticesHeight() || null);
  const restuck = keep(SHELL_STUCK_VAR, stuckHeight() || null);
  // After those: the header sticks where the second one says.
  place();
  if (resized || restuck) document.dispatchEvent(new Event(SHELL_NOTICE_EVENT));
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
 * On a page that scrolls the storage banner stays, with the header under it,
 * and the others go up out of sight. What hangs from the header goes by where
 * it is now (BELOW_HEADER), which goes on <html> too, on each scroll while a
 * notice is up.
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
    // One listener each, however many places have notices.
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    // As the words wrap, as the box around them comes, goes or is capped, and
    // as the header goes (presenting) and comes back.
    const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(publish) : null;
    const watch = () => {
      sizes?.disconnect();
      // Header geometry matters only while this group has a notice. Measuring empty
      // groups when a scrollbar comes and goes can start another WebKit resize
      // pass before the previous one has finished. The child observer below
      // resumes tracking the header as soon as a notice appears.
      const header = around.childElementCount
        ? document.querySelector("[data-chrome='header']")
        : null;
      for (const el of [around, header, ...Array.from(around.children)]) if (el) sizes?.observe(el);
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
      if (shellNoticeBoxes.size === 0) {
        window.removeEventListener("scroll", place);
        window.removeEventListener("resize", place);
      }
      publish();
    };
  }, []);

  return (
    <div ref={ref} {...{ [SHELL_NOTICES_ATTR]: "" }} className="contents">
      {children}
    </div>
  );
}
