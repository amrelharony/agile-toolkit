/**
 * Small controls on the board, grown to a fingertip on a coarse pointer
 * without changing what's drawn or how it's laid out: an invisible
 * ::before over the control takes its presses (a press on a
 * pseudo-element is its element's). A fine pointer keeps the control's own
 * box. The control must be positioned (absolute or relative) for its
 * ::before to sit on it.
 *
 * Literal class strings, so Tailwind finds them here.
 */

import type { Rect } from "@/lib/geometry/bbox";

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
 * A small control in the world layer near its object's bottom-right corner
 * (a sticky's dot vote button, 12 px over the note's foot): its hit area
 * TOUCH_HIT_PX on screen at the board's zoom, never under its own size,
 * grown to the left from its right edge and up about its middle, but never
 * more than 12 px under it: into its own object, never out past its edge
 * or its foot over the next one, where a press would vote on this note
 * and not reach that one. The 44 is TOUCH_HIT_PX.
 */
export const WORLD_FOOT_TOUCH_HIT_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:right-0 pointer-coarse:before:bottom-[max(-12px,(100%_-_max(100%,44px/var(--board-zoom,1)))/2)] pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))] pointer-coarse:before:w-[max(100%,44px/var(--board-zoom,1))]";

/**
 * The control 4 px left of a WORLD_FOOT one (a sticky's "−" beside its dot
 * button): grown to the left from half the gap, and up as that one is.
 * Drawn over it (a z-index of its own), so where that one's hit area
 * grows left past its own box this one's takes the press: each takes
 * every press on what it draws.
 */
export const WORLD_FOOT_PAIR_FIRST_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:right-[-2px] pointer-coarse:before:bottom-[max(-12px,(100%_-_max(100%,44px/var(--board-zoom,1)))/2)] pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))] pointer-coarse:before:w-[max(100%_+_2px,44px/var(--board-zoom,1))]";

/**
 * A widget's pair of small buttons side by side in the world layer, 4 px
 * apart (a timer's Start or Pause, then its Reset): each one's hit area
 * TOUCH_HIT_PX on screen at the board's zoom, centred on the button's
 * height and grown sideways away from the other, from half the gap, so
 * the two never overlap. Grown in layout instead (min-touch-coarse), they
 * would spill the timer's content out of its fixed box. The 44 is
 * TOUCH_HIT_PX. A finger's handles give way to them (pairTouchHitBox,
 * lib/handle-subset's avoid).
 */
export const WORLD_TOUCH_HIT_PAIR_FIRST_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:right-[-2px] pointer-coarse:before:top-[calc((100%_-_max(100%,44px/var(--board-zoom,1)))/2)] pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))] pointer-coarse:before:w-[max(100%_+_2px,44px/var(--board-zoom,1))]";
export const WORLD_TOUCH_HIT_PAIR_SECOND_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:left-[-2px] pointer-coarse:before:top-[calc((100%_-_max(100%,44px/var(--board-zoom,1)))/2)] pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))] pointer-coarse:before:w-[max(100%_+_2px,44px/var(--board-zoom,1))]";

/**
 * A wide, short control in the world layer (a kanban column's "+ Add
 * card"): its hit area TOUCH_HIT_PX tall on screen at the board's zoom,
 * never under its own size, and as wide as it is. It grows about its
 * middle, but never more than 6 px under it (the button's inset from the
 * kanban's bottom edge, kanban-object), so zoomed out it stays inside the
 * kanban and a press on bare board under it pans the board, as it looks.
 * The 44 is TOUCH_HIT_PX.
 */
export const WORLD_ROW_TOUCH_HIT_CLASS =
  "pointer-coarse:before:absolute pointer-coarse:before:content-[''] pointer-coarse:before:inset-x-0 pointer-coarse:before:bottom-[max(-6px,(100%_-_max(100%,44px/var(--board-zoom,1)))/2)] pointer-coarse:before:h-[max(100%,44px/var(--board-zoom,1))]";

/**
 * Where a WORLD_TOUCH_HIT_PAIR takes a finger's presses, on screen: `pair`
 * (the two buttons and their gap, on screen) grown about its middle as
 * their hit areas grow it, each TOUCH_HIT_PX wide from the gap's middle
 * and as tall, never under the buttons themselves.
 */
export function pairTouchHitBox(pair: Rect): Rect {
  const halfW = Math.max(pair.w / 2, TOUCH_HIT_PX);
  const halfH = Math.max(pair.h / 2, TOUCH_HIT_PX / 2);
  return {
    x: pair.x + pair.w / 2 - halfW,
    y: pair.y + pair.h / 2 - halfH,
    w: halfW * 2,
    h: halfH * 2,
  };
}

/**
 * Where a row of WORLD_FOOT controls takes a finger's presses, on screen:
 * `row` (the controls, on screen) grown to the left and up from its
 * bottom-right corner as their hit areas grow it, room for two fingertips
 * wide and one tall, never more than `below` px (on screen) under it.
 */
export function footTouchHitBox(row: Rect, below: number): Rect {
  const w = Math.max(row.w, 2 * TOUCH_HIT_PX);
  const h = Math.max(row.h, TOUCH_HIT_PX);
  const bottom = row.y + row.h + Math.min(below, (h - row.h) / 2);
  return { x: row.x + row.w - w, y: bottom - h, w, h };
}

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
