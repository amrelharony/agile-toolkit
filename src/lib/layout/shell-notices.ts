/**
 * The app's own notices around the site header, in the page's flow
 * (components/layout/shell-notices), for what has to keep clear of them.
 */

/**
 * On <html>: the notices' height together. Unset while there are none, so
 * read it with a fallback: var(--shell-notice-h, 0px).
 */
export const SHELL_NOTICE_VAR = "--shell-notice-h";

/**
 * Sent on the document each time that height changes, for what is placed from
 * a reading of the page rather than by CSS (Amr's open panel).
 */
export const SHELL_NOTICE_EVENT = "shell-notices";

/** Marks each element around some of them. The first in the page is the one above the header. */
export const SHELL_NOTICES_ATTR = "data-shell-notices";

/** Those elements, while they're on the page (ShellNotices keeps this). */
export const shellNoticeBoxes = new Set<Element>();

/**
 * Where the notices in one of them are on the screen: the element itself where
 * it has a box (on a board page they scroll in it, globals.css), each notice's
 * own where it has none.
 */
export function noticeRects(around: Element): DOMRect[] {
  const box = around.getBoundingClientRect();
  return box.height > 0
    ? [box]
    : Array.from(around.children, (notice) => notice.getBoundingClientRect());
}

/**
 * The notices' height together, measured now. SHELL_NOTICE_VAR follows the
 * page by a moment (a ResizeObserver reports after the resize), so whoever
 * acts on a resize measures instead of reading it.
 */
export function noticesHeight(): number {
  return Array.from(shellNoticeBoxes)
    .flatMap(noticeRects)
    .reduce((sum, rect) => sum + rect.height, 0);
}
