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
 * 2. Once a pen has pressed on the board (since the page loaded), a finger
 *    no longer works its objects, the plan's sites: on an object, a
 *    connector or a selection handle it presses as bare board (a drag
 *    pans; its tap selects nothing, nor does it pick a thin stroke it just
 *    missed), and the long-press and the double-tap never start from it.
 *    The pen does those: its hold is the long-press (the board and object
 *    menus, use-canvas-touch-gestures), its double-click edits. Bare
 *    board stays a finger's as before: it pans,
 *    taps, draws or adds with the armed tool, drops a comment pin. The
 *    board's chrome (the dock, the bars, the sheets) takes fingers too.
 *
 * The flag lives as long as the page: a reload forgets the pen. A pen on
 * the page's chrome (a link, the dock, a sheet) doesn't set it, only one
 * on the board (notePenOnBoard, from the board's own pointerdown); pens
 * down anywhere are reported by useInputClass's window listeners, which
 * see every press and lift before the board's own handlers do: the palm
 * under a pen on the dock can still rest on the board.
 */

/** How long after a pen lifts the palm under it is still ignored. */
export const PALM_AFTER_PEN_MS = 500;

let penSeen = false;
const pensDown = new Set<number>();
let lastPenLift = -Infinity;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** A pen pressed (pointerdown), anywhere on the page. */
export function notePenDown(pointerId: number): void {
  pensDown.add(pointerId);
}

/** A pen pressed on the board (part 2). */
export function notePenOnBoard(): void {
  penSeen = true;
}

/** A pen lifted, or the browser took it (pointerup, pointercancel, pointerleave). */
export function notePenUp(pointerId: number, at: number = now()): void {
  // A hovering pen leaving the page was never down: no palm to wait out.
  if (!pensDown.delete(pointerId)) return;
  lastPenLift = at;
}

/** Whether a pen has pressed on the board since the page loaded (part 2). */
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

/** A finger that works no object: a pen has been seen on the board (part 2). */
export function fingerOnlyPans(pointerType: string): boolean {
  return pointerType === "touch" && penSeen;
}

/** Forgets every pen, as a reload does. For tests. */
export function forgetPen(): void {
  penSeen = false;
  pensDown.clear();
  lastPenLift = -Infinity;
}
