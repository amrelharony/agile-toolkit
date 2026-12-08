/**
 * When a drag, resize or rotate starts, and the undo step it records.
 *
 * A press on an object or a handle changes nothing until the pointer has
 * travelled past its slop (lib/gesture-constants): a fingertip wobbles a
 * few px on a plain tap, which must stay a tap. So the gesture records its
 * undo step then, on the first move past the slop and just before its
 * first change, rather than on the press: a tap, or a click that never
 * moves, no longer leaves an undo step that changes nothing.
 *
 * The step rides on the gesture's own state in the canvas store (drag,
 * resize, rotation), so it ends with the gesture however that ends.
 */

import type { UndoToken } from "../use-undo-stack";
import { dragSlopPx, pastDragSlop } from "./gesture-constants";

export interface GestureStep {
  /** Whether the gesture has started: its pointer went past the slop. */
  readonly started: boolean;
  /** Whether a pointer now at (clientX, clientY) has gone past the press's slop. */
  pastSlop(clientX: number, clientY: number): boolean;
  /**
   * Starts the gesture, just before its first change: records its undo
   * step, when it has one. Only the first call does anything.
   */
  start(): void;
}

export function createGestureStep(options: {
  /** The press: where it landed (client px) and what pressed. */
  press: { clientX: number; clientY: number; pointerType: string };
  /** False for a gesture that needs no undo step of its own. */
  recordUndo?: boolean;
  pushSnapshot: () => UndoToken | null;
}): GestureStep {
  const { pushSnapshot } = options;
  const { clientX: pressX, clientY: pressY } = options.press;
  const slopPx = dragSlopPx(options.press.pointerType);
  const recordUndo = options.recordUndo ?? true;
  let started = false;
  return {
    get started() {
      return started;
    },
    pastSlop: (clientX, clientY) => pastDragSlop(clientX - pressX, clientY - pressY, slopPx),
    start() {
      if (started) return;
      started = true;
      if (recordUndo) pushSnapshot();
    },
  };
}

/**
 * Whether a gesture's move to (clientX, clientY) may change the board,
 * starting it on its first move past the slop. A gesture without a step
 * (state set up elsewhere) always may.
 */
export function advanceGesture(
  step: GestureStep | undefined,
  clientX: number,
  clientY: number
): boolean {
  if (!step || step.started) return true;
  if (!step.pastSlop(clientX, clientY)) return false;
  step.start();
  return true;
}
