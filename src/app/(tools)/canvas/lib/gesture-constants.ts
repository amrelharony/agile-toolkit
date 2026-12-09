/**
 * The board's gesture thresholds, named in one place.
 *
 * The long-press and double-tap values were private to
 * use-canvas-touch-gestures. The touch model needs the same numbers in
 * the pointer machine and the object handlers too, so they live here.
 * Every value is in screen px or ms, never world units, so a gesture
 * feels the same at any zoom.
 */

/**
 * How far a press may travel before it counts as a drag, per pointer
 * type. A fingertip wobbles a few px on a plain tap and a pen less;
 * a mouse drag starts on the first px, as it always has.
 */
export const DRAG_SLOP_PX = { touch: 8, pen: 4, mouse: 0 } as const;

/** Hold time for a long-press (the actions menu). */
export const LONG_PRESS_MS = 500;
/** Finger movement that cancels a long-press, and disqualifies a tap. */
export const LONG_PRESS_SLOP_PX = 8;

/** Most time between two taps that still count as a double-tap. */
export const DOUBLE_TAP_MS = 300;
/** Most distance between two taps that still count as a double-tap. */
export const DOUBLE_TAP_PX = 24;
/**
 * How long after a touch double-tap the browser's own `dblclick` for it
 * is ignored: the touch model already handled the double-tap, and the
 * object under the finger mustn't run its desktop double-click too.
 */
export const TOUCH_DBLCLICK_SHADOW_MS = 500;

/** The slop for a pointer type; an unknown type is treated as a mouse. */
export function dragSlopPx(pointerType: string): number {
  return pointerType === "touch"
    ? DRAG_SLOP_PX.touch
    : pointerType === "pen"
      ? DRAG_SLOP_PX.pen
      : DRAG_SLOP_PX.mouse;
}

/**
 * Whether a press that has travelled (dx, dy) screen px is a drag. Up to
 * the slop it is still a tap, as for the long-press; a slop of 0 (the
 * mouse) makes every move a drag.
 */
export function pastDragSlop(dx: number, dy: number, slopPx: number): boolean {
  return slopPx <= 0 || Math.hypot(dx, dy) > slopPx;
}
