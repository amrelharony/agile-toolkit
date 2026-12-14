/**
 * When a drag, resize or rotate starts, the undo step it records, and how
 * to take it back.
 *
 * A press on an object or a handle changes nothing until the pointer has
 * travelled past its slop (lib/gesture-constants): a fingertip wobbles a
 * few px on a plain tap, which must stay a tap. So the gesture records its
 * undo step then, on the first move past the slop and just before its
 * first change, rather than on the press: a tap, or a click that never
 * moves, no longer leaves an undo step that changes nothing.
 *
 * A second finger landing mid-gesture makes it a pinch, which cancels the
 * gesture: `revert` puts back what it touched and takes its undo step off
 * unused, which gives back the redo steps its push cleared. Only the
 * touched objects are written, over their live state, so a collaborator's
 * edits in the meantime stay; the board's snapshot is never applied.
 *
 * The step rides on the gesture's own state in the canvas store (drag,
 * resize, rotation), so it ends with the gesture however that ends.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { UndoToken } from "../use-undo-stack";
import { dragSlopPx, pastDragSlop } from "./gesture-constants";

export interface GestureStep {
  /** What pressed: "touch", "pen" or "mouse". */
  readonly pointerType: string;
  /** Whether the gesture has started: its pointer went past the slop. */
  readonly started: boolean;
  /** The undo step it recorded as it started (null before, or once reverted). */
  readonly token: UndoToken | null;
  /** Whether a pointer now at (clientX, clientY) has gone past the press's slop. */
  pastSlop(clientX: number, clientY: number): boolean;
  /**
   * Starts the gesture, just before its first change: notes the objects
   * it will touch as they are, and records its undo step when it has one.
   * Only the first call does anything.
   */
  start(): void;
  /**
   * Cancels a started gesture: puts the objects it touched back as they
   * were when it started and takes its undo step back off. Nothing for a
   * gesture that never started; only the first call does anything.
   */
  revert(): void;
  /**
   * As a started gesture ends: when every object it touched ended where
   * it began (a text box pulled up into its text grows back to hold it),
   * takes its undo step back off unused and returns true, so the gesture
   * logs nothing either. False otherwise, the step left as it is.
   */
  dropIfUnchanged(): boolean;
}

/** The board's objects as they are now. */
const liveObjects = () => useWorkspaceStore.getState().whiteboardObjects ?? [];

/**
 * What a drag, resize or rotate changes: place, size, rotation, and a
 * freehand stroke's points, and the z a dragged frame takes under what it
 * carries. Connectors have none of their own to put back; they follow the
 * objects they join.
 */
function sameGeometry(a: WhiteboardObject, b: WhiteboardObject): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    a.z === b.z &&
    a.rotation === b.rotation &&
    (a.type !== "freehand" || b.type !== "freehand" || a.points === b.points)
  );
}

/** `now` with `was`'s geometry, as a new version so peers take it too. */
function withGeometryOf(now: WhiteboardObject, was: WhiteboardObject, at: string) {
  const next = {
    ...now,
    x: was.x,
    y: was.y,
    w: was.w,
    h: was.h,
    z: was.z,
    rotation: was.rotation,
    version: now.version + 1,
    updatedAt: at,
  } as WhiteboardObject;
  if (was.rotation === undefined) delete next.rotation;
  if (next.type === "freehand" && was.type === "freehand") next.points = was.points;
  return next;
}

export function createGestureStep(options: {
  /** The press: where it landed (client px) and what pressed. */
  press: { clientX: number; clientY: number; pointerType: string };
  /** The objects the gesture changes, a live board's cards included. */
  ids: readonly string[];
  /** False for a gesture that needs no undo step of its own. */
  recordUndo?: boolean;
  pushSnapshot: () => UndoToken | null;
  discardSnapshot: (token: UndoToken) => boolean;
  upsertMany: (objs: WhiteboardObject[]) => void;
}): GestureStep {
  const { pushSnapshot, discardSnapshot, upsertMany } = options;
  const { clientX: pressX, clientY: pressY } = options.press;
  const slopPx = dragSlopPx(options.press.pointerType);
  const recordUndo = options.recordUndo ?? true;
  let started = false;
  let reverted = false;
  // The touched objects as they were. The store replaces an object on
  // every write, so holding the old ones is enough.
  let before: WhiteboardObject[] = [];
  let token: UndoToken | null = null;
  return {
    pointerType: options.press.pointerType,
    get started() {
      return started;
    },
    get token() {
      return reverted ? null : token;
    },
    pastSlop: (clientX, clientY) => pastDragSlop(clientX - pressX, clientY - pressY, slopPx),
    start() {
      if (started) return;
      started = true;
      const ids = new Set(options.ids);
      before = liveObjects().filter((o) => ids.has(o.id));
      if (recordUndo) token = pushSnapshot();
    },
    revert() {
      if (!started || reverted) return;
      reverted = true;
      const live = new Map(liveObjects().map((o) => [o.id, o]));
      const at = new Date().toISOString();
      const updates: WhiteboardObject[] = [];
      for (const was of before) {
        const now = live.get(was.id);
        // Deleted since, or still where it was: nothing to write.
        if (!now || sameGeometry(now, was)) continue;
        updates.push(withGeometryOf(now, was, at));
      }
      if (updates.length > 0) upsertMany(updates);
      if (token != null) discardSnapshot(token);
    },
    dropIfUnchanged() {
      if (!started || reverted) return false;
      const live = new Map(liveObjects().map((o) => [o.id, o]));
      // Deleted since counts as a change: its step keeps it to undo.
      const unchanged = before.every((was) => {
        const now = live.get(was.id);
        return !!now && sameGeometry(now, was);
      });
      if (!unchanged) return false;
      reverted = true;
      if (token != null) discardSnapshot(token);
      return true;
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
