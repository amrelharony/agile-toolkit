/**
 * Layout breakpoints shared by code that can't use Tailwind classes (media
 * queries in JS, toaster offsets, the mascot). They mirror Tailwind's
 * defaults: a phone is anything below `sm` (640px).
 *
 * tailwind.config.ts imports this file (for the `compact-board` variant), so
 * it stays plain TypeScript: no path aliases, no imports, and nothing that
 * touches the DOM until a function is called.
 */

/** Widest viewport, in CSS pixels, that counts as a phone. */
export const PHONE_MAX_PX = 639;

/** Media query matching a phone-width viewport. */
export const PHONE_MEDIA_QUERY = `(max-width: ${PHONE_MAX_PX}px)`;

/** True when the current viewport is phone width. False on the server. */
export function isPhoneViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.(PHONE_MEDIA_QUERY).matches === true;
}

/**
 * Where the board is the whole page (the `compact-board:` variant). A phone
 * in portrait is narrower than `sm` whatever its pointer; a phone in
 * landscape is wider than that but short, and has a touch screen. Tablets
 * (768x1024 either way up) and desktops match neither, so they keep the page
 * layout.
 */
export const COMPACT_BOARD_MEDIA = `(max-width: ${PHONE_MAX_PX}px), (pointer: coarse) and (max-height: 540px)`;

/**
 * Development-only override: with `localStorage["canvas:force-compact"]`
 * set to "1", useCompactBoard puts this attribute on <html> and the
 * `compact-board:` variant applies at any size (a desktop browser can then
 * check the phone layout at 812x375 without a touch screen).
 */
export const FORCE_COMPACT_ATTR = "data-force-compact";
export const FORCE_COMPACT_STORAGE_KEY = "canvas:force-compact";

/**
 * True when the board takes the compact layout: the media query matches or
 * the development override is on. False on the server. For code outside
 * React; components use useCompactBoard.
 */
export function isCompactBoardViewport(): boolean {
  if (typeof window === "undefined") return false;
  if (document.documentElement.hasAttribute(FORCE_COMPACT_ATTR)) return true;
  return window.matchMedia?.(COMPACT_BOARD_MEDIA).matches === true;
}
