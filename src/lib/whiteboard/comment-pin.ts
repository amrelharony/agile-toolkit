import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";

type Pinned = Pick<WhiteboardCommentThread, "x" | "y" | "objectId" | "spot">;

const share = (n: number) => Math.min(1, Math.max(0, n));

/** Whether a comment can be pinned to `o`: anything with a box, so not a line that joins or points. */
export function takesPin(o: WhiteboardObject | null | undefined): o is WhiteboardObject {
  return !!o && o.type !== "connector" && o.type !== "line" && o.type !== "arrow";
}

/**
 * Where on `o` the world point `at` is, as shares of its size, so a pin
 * dropped there stays on that part of it as it moves and is resized.
 */
export function spotOn(o: WhiteboardObject, at: Vec2): Vec2 {
  return {
    x: o.w > 0 ? share((at.x - o.x) / o.w) : 0,
    y: o.h > 0 ? share((at.y - o.y) / o.h) : 0,
  };
}

/**
 * Where a thread's pin points, world px. On its object while that is
 * there: at the spot it was dropped on, or, for one with none, the
 * object's bottom-right corner (4 px in, so the pin doesn't overlap its
 * content). Else the thread's own point.
 */
export function pinWorldPoint(t: Pinned, objectsById: ReadonlyMap<string, WhiteboardObject>): Vec2 {
  const obj = t.objectId ? objectsById.get(t.objectId) : undefined;
  if (!obj) return { x: t.x, y: t.y };
  if (t.spot) {
    return { x: obj.x + share(t.spot.x) * obj.w, y: obj.y + share(t.spot.y) * obj.h };
  }
  return { x: obj.x + obj.w - 4, y: obj.y + obj.h - 4 };
}

/**
 * `threads` as the objects in `gone` are deleted. A thread on one stays,
 * where its pin last was, still naming it: Undo brings the object back
 * with its comments, and until then the Comments panel keeps them with
 * the resolved ones. (They were deleted with the object, for good.) One
 * with nothing said in it goes.
 */
export function threadsAfterDelete<T extends WhiteboardCommentThread>(
  threads: readonly T[],
  gone: ReadonlySet<string>,
  objects: readonly WhiteboardObject[]
): T[] {
  if (!threads.some((t) => t.objectId && gone.has(t.objectId))) return threads as T[];
  const byId = new Map(objects.map((o) => [o.id, o]));
  return threads.flatMap((t) => {
    if (!t.objectId || !gone.has(t.objectId)) return [t];
    return t.comments.length > 0 ? [{ ...t, ...pinWorldPoint(t, byId) }] : [];
  });
}
