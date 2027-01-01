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
 * On <html>: the height of those that stay at the top of the screen as the
 * page scrolls (the storage warning). The header sticks under them, and what
 * the browser scrolls to stops below both (globals.css). Unset without one,
 * and on a board page, where nothing scrolls away.
 */
export const SHELL_STUCK_VAR = "--shell-stuck-h";

/**
 * On <html>: where the header's row starts, and where the header and a notice
 * under it end, px from the top of the screen as it is scrolled now. Unset
 * while there are no notices: the header is at the top then, --header-h tall.
 */
export const HEADER_TOP_VAR = "--header-top";
export const BELOW_HEADER_VAR = "--below-header";

/**
 * The first line of the screen clear of the header and the notices, for what
 * hangs from there: the Activity panel, the messages at the top, the moment
 * chip, and Amr in a top corner. In CSS, so it goes where the header goes.
 */
export const BELOW_HEADER = `var(${BELOW_HEADER_VAR}, var(--header-h, 56px))`;

/**
 * Sent on the document each time either height changes, for what is placed from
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

/** The height of those that stick to the top of the screen: as the browser has them, not by name. */
export function stuckHeight(): number {
  return Array.from(shellNoticeBoxes)
    .flatMap((around) => Array.from(around.children))
    .filter((notice) => window.getComputedStyle(notice).position === "sticky")
    .reduce((sum, notice) => sum + notice.getBoundingClientRect().height, 0);
}

/**
 * What hangs from the header keeps this much of the screen, px, where several
 * notices on a small screen, or in large text, would push it off the bottom:
 * room for Amr and a message under him before it clears the notice under the
 * header, and for Amr alone before it clears the header.
 */
const ROOM_UNDER_NOTICE = 200;
const ROOM_UNDER_HEADER = 96;

/**
 * Where the header's row starts and where it and the notices end, px from the
 * top of the screen, measured now. Without a header (presenting, a phone's
 * canvas) both are where the notices end.
 */
export function readHeaderPlace(): { top: number; below: number } {
  const atMost = (px: number, room: number) => Math.max(0, Math.min(px, window.innerHeight - room));
  const header = document.querySelector("[data-chrome='header']")?.getBoundingClientRect();
  const notices = Math.max(
    0,
    ...Array.from(shellNoticeBoxes)
      .flatMap(noticeRects)
      .map((rect) => rect.bottom)
  );
  const top = atMost(header?.height ? header.top : notices, ROOM_UNDER_HEADER);
  const end = atMost(header?.height ? header.bottom : notices, ROOM_UNDER_HEADER);
  return { top, below: Math.max(end, atMost(notices, ROOM_UNDER_NOTICE)) };
}
