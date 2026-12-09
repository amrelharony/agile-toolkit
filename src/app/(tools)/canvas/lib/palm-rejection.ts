/**
 * Palm rejection: the hand that holds a pen rests on the screen as it
 * writes, and that palm must not draw, select or open anything. The rule
 * has two parts, both for touch only (a mouse and the pen itself are never
 * affected):
 *
 * 1. While a pen touches the screen, and for PALM_AFTER_PEN_MS after it
 *    lifts (the palm stays down between strokes), every touch on the board
 *    is ignored: it presses, pans, taps, holds and pinches nothing, and
 *    its moves and lifts end nothing of the pen's (its drag, stroke,
 *    shape, marquee or connector goes on). It only ends what a finger
 *    began before the pen landed.
 * 2. Once a pen has been seen (pressed, anywhere, since the page loaded), a
 *    finger on the board only moves it: one finger pans, two pinch and pan.
 *    It no longer selects, drags, resizes or turns an object, draws or adds
 *    with the armed tool, makes a connector, or changes the selection with
 *    a tap, and the long-press menu and the double-tap (edit, fit) never
 *    start from a finger. The pen does all of those. The board's chrome
 *    (the dock, the bars, the sheets) still takes fingers as before.
 *
 * The flag lives as long as the page: a reload forgets the pen. Pens are
 * reported here by useInputClass's window listeners, which see every press
 * and lift before the board's own handlers do.
 */

/** How long after a pen lifts the palm under it is still ignored. */
export const PALM_AFTER_PEN_MS = 500;

let penSeen = false;
const pensDown = new Set<number>();
let lastPenLift = -Infinity;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** A pen pressed (pointerdown). */
export function notePenDown(pointerId: number): void {
  penSeen = true;
  pensDown.add(pointerId);
}

/** A pen lifted, or the browser took it (pointerup, pointercancel, pointerleave). */
export function notePenUp(pointerId: number, at: number = now()): void {
  // A hovering pen leaving the page was never down: no palm to wait out.
  if (!pensDown.delete(pointerId)) return;
  lastPenLift = at;
}

/** Whether a pen has pressed since the page loaded (part 2). */
export function penHasBeenSeen(): boolean {
  return penSeen;
}

/** Whether a pen is down, or lifted under PALM_AFTER_PEN_MS ago (part 1). */
export function inPalmWindow(at: number = now()): boolean {
  return pensDown.size > 0 || at - lastPenLift < PALM_AFTER_PEN_MS;
}

/** A touch the board ignores outright: a palm under a pen (part 1). */
export function ignoresTouch(pointerType: string, at?: number): boolean {
  return pointerType === "touch" && inPalmWindow(at);
}

/** A finger that only moves the board: a pen has been seen (part 2). */
export function fingerOnlyPans(pointerType: string): boolean {
  return pointerType === "touch" && penSeen;
}

/** Forgets every pen, as a reload does. For tests. */
export function forgetPen(): void {
  penSeen = false;
  pensDown.clear();
  lastPenLift = -Infinity;
}
