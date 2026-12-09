/**
 * Small controls on the board, grown to a fingertip on a coarse pointer
 * without changing what's drawn: an invisible ::before, centred on the
 * control, takes its presses (a press on a pseudo-element is its
 * element's). A fine pointer keeps the control's own box. The control
 * must be positioned (absolute or relative) for its ::before to sit on it.
 *
 * Literal class strings, so Tailwind finds them here.
 */

/** A fingertip's target, on screen (WCAG 2.2's 44 px). */
export const TOUCH_HIT_PX = 44;

/**
 * A control drawn in the world layer, which scales with the board, on its
 * object's top-right corner (a mind map's collapse toggle): its hit area
 * TOUCH_HIT_PX on screen at the board's zoom (BOARD_ZOOM_VAR,
 * lib/thin-stroke-hit), never under the control's own size. It grows up
 * and to the right, out over the board, from the control's bottom-left:
 * no further into the object than the control itself, so a finger's tap,
 * second tap or drag on the object's body stays the object's at any zoom.
 * The 44 is TOUCH_HIT_PX. A finger's corner handle gives way to it
 * (lib/handle-subset's avoid).
 */
export const WORLD_CORNER_TOUCH_HIT_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:bottom-0 pointer-coarse:before:left-0 pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))] pointer-coarse:before:w-[max(100%,44px/var(--board-zoom,1))]";

/**
 * A 24 px control over the board, in screen px (a comment pin): 12 px more
 * each side, past TOUCH_HIT_PX inside its border. A pin on an object sits
 * on its bottom-right corner, whose finger's handle gives way to it while
 * the object is selected (lib/handle-subset's avoid).
 */
export const PIN_TOUCH_HIT_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-['']";

/**
 * A kanban's band of column headers, on a coarse pointer only: as tall as
 * its labels at least, and TOUCH_HIT_PX on screen at the board's zoom
 * (the 44), never over half the board. It counts as the kanban's name tab,
 * which a finger picks the kanban by (its body pans the board until it's
 * selected).
 */
export const KANBAN_HEADER_HIT_CLASS =
  "hidden pointer-coarse:block absolute inset-x-0 top-0 h-[min(50%,max(28px,calc(44px/var(--board-zoom,1))))]";
