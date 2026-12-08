/**
 * Typing on the board with a touch screen's keyboard.
 *
 * iOS Safari zooms the page in when a text field under 16 px takes focus,
 * and leaves it zoomed; the board is touch-none, so it can't be pinched
 * back out over it. Board text is often smaller than that (a 14 px frame
 * name, a 13 px card title) and is drawn under the camera's zoom besides.
 * An editor on a touch screen is set at 16 px or more and scaled back down
 * to the object's own size (editorFontFit): the field's computed size is
 * what iOS reads, and what shows is the object as it was, so the text
 * doesn't jump or reflow as the edit opens. The object's stored size is
 * never touched.
 */

/** The smallest computed font size iOS takes focus at without zooming, px. */
export const TOUCH_EDITOR_MIN_FONT_PX = 16;

/** Whether the screen's main pointer is a finger now (a phone, a tablet). */
export function isCoarsePointerNow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

/**
 * The editor's font size and the scale it's drawn at, for text of
 * `fontSize` px: on a touch screen (`coarse`) under 16 px, 16 px scaled
 * down by fontSize / 16, which draws it at `fontSize` again; otherwise as
 * it is, at 1.
 */
export function editorFontFit(
  fontSize: number,
  coarse: boolean
): { fontSize: number; scale: number } {
  if (!coarse || !(fontSize > 0) || fontSize >= TOUCH_EDITOR_MIN_FONT_PX) {
    return { fontSize, scale: 1 };
  }
  return { fontSize: TOUCH_EDITOR_MIN_FONT_PX, scale: fontSize / TOUCH_EDITOR_MIN_FONT_PX };
}

/**
 * Whether Return adds a line rather than finishing the edit. A touch
 * screen's keyboard has no Shift+Return to reach, so in text that runs to
 * several lines (a sticky, a text box, a shape's text) Return is a new
 * line there, and Done on the edit bar, or a tap outside, finishes. A
 * title or a label is one line: Return finishes it everywhere, and a
 * keyboard's Return finishes every edit, as it always has.
 */
export function returnAddsLine(multiline: boolean): boolean {
  return multiline && isCoarsePointerNow();
}
