/**
 * A right-click, as the board tells one apart from a touch screen's own
 * long-press menu event and from a plain Ctrl+click.
 */

/** macOS (and iPadOS, which says it's a Mac). Read when asked, so a test can be one. */
export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /^(macOS|Mac)/i.test(nav.userAgentData?.platform ?? nav.platform ?? "");
}

/**
 * A Mac's Ctrl+click: the system's right-click, though its press comes as
 * the left button's with Ctrl held. It opens the object menu as the right
 * button does, so it neither adds to nor takes from the selection, as a
 * Ctrl+click does elsewhere.
 */
export function isMacContextClick(e: {
  pointerType: string;
  button: number;
  ctrlKey: boolean;
}): boolean {
  return e.pointerType === "mouse" && e.button === 0 && e.ctrlKey && isMacPlatform();
}

/**
 * Whether a `contextmenu` the board didn't send itself is a mouse's or a
 * pen's right-click (a Mac's Ctrl+click too), not a touch screen's own
 * long-press menu event: a finger's hold opens the board's menus by
 * itself (use-canvas-touch-gestures). The event is a PointerEvent where
 * the browser says which pointer it was; where it doesn't, a touch's
 * comes with the left button (0) and a right-click's with the right (2).
 */
export function isRightClickMenuEvent(e: MouseEvent): boolean {
  const pointerType = (e as MouseEvent & { pointerType?: string }).pointerType;
  if (pointerType === "touch") return false;
  if (pointerType === "mouse" || pointerType === "pen") return true;
  return e.button === 2 || (e.ctrlKey && isMacPlatform());
}
