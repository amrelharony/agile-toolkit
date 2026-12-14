/**
 * A sticky's text size. With no `fontSize` of its own a sticky's text
 * scales with the note's SHORTER side, so a tall thin note still fits
 * its text across and a wide one still fits it down. Floor 16 (the
 * smallest legible body text), ceiling 64 (a 500x400 note reads like a
 * poster). Divisor 7:
 *
 *   80x60 (thumbnail) → 60/7 = 8   → floor 16
 *   200x160 (default) → 160/7 = 22 → 22 px
 *   400x300           → 300/7 = 42 → 42 px
 *   600x500           → 500/7 = 71 → ceiling 64
 *
 * The renderer (objects/sticky-object) and the property bar's Auto size
 * both read it from here, so the bar marks the size the note is drawn at.
 * Text too long for that size is set smaller still, down to 12 px, so it
 * fits the note (lib/fit-text, which sets it in the note's own box below).
 */

/** A sticky's padding, line height and font when it has none of its own. */
export const STICKY_PADDING = 10;
export const STICKY_LINE_HEIGHT = 1.2;
export const STICKY_FONT_FAMILY = "ui-sans-serif, system-ui, sans-serif";

export const STICKY_AUTO_FONT_MIN = 16;
export const STICKY_AUTO_FONT_MAX = 64;
const STICKY_AUTO_FONT_DIVISOR = 7;

/** The size a sticky of `w` x `h` draws its text at when it has none set. */
export function stickyAutoFontSize(w: number, h: number): number {
  return Math.max(
    STICKY_AUTO_FONT_MIN,
    Math.min(STICKY_AUTO_FONT_MAX, Math.floor(Math.min(w, h) / STICKY_AUTO_FONT_DIVISOR))
  );
}

/** The size a sticky draws its text at: its own, or the auto size. */
export function stickyFontSize(o: { fontSize?: number; w: number; h: number }): number {
  return o.fontSize ?? stickyAutoFontSize(o.w, o.h);
}

/**
 * Text under this many px on screen doesn't read. Zoomed out past 25%
 * (whiteboard-canvas's low detail), a sticky whose text draws smaller
 * than this shows its colour and first line only: a default note's 22 px
 * is under it there, but a big note's 64 px header still reads at 20%
 * and draws in full until about 9%. A big Auto note whose long text is
 * fitted smaller goes by the size it's drawn at (lib/fit-text's
 * stickyDrawnTextTooSmall).
 */
export const STICKY_BRIEF_TEXT_PX = 6;

/** Whether sticky `o`'s text, at `zoom`, draws under STICKY_BRIEF_TEXT_PX on screen, before any fit. */
export function stickyTextTooSmall(
  o: { fontSize?: number; w: number; h: number },
  zoom: number
): boolean {
  return stickyFontSize(o) * zoom < STICKY_BRIEF_TEXT_PX;
}
