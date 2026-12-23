import { duplicateObjects } from "@/lib/whiteboard/clipboard";
import type { ObjectAuthor } from "@/lib/whiteboard/object-author";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isHoldingFrame } from "./frame-membership";
import { isLiveContainer, liveContainerOf } from "./live-board-ids";

/**
 * Alt-drag: a drag of copies, the originals staying where they are. The
 * copies are made on the drag's first move, exactly over their originals
 * and on top of the board, so a press with Alt that never moves makes
 * nothing. From there it's an ordinary drag, of the copies.
 */

/** How far an Alt-drag goes before it copies, px on screen: a mouse's own slop is less. */
export const COPY_SLOP_PX = 4;

/**
 * Whether a drag of `ids` can be of copies: not with a frame among them
 * (Alt moves a frame without what it holds, as it always has), nor with a
 * live board or its cards (its board lays those out), nor a teammate's
 * private note, whose words aren't here to copy.
 */
export function canDragCopies(
  ids: readonly string[],
  byId: ReadonlyMap<string, WhiteboardObject>,
  selfId: string | undefined
): boolean {
  return (
    ids.length > 0 &&
    ids.every((id) => {
      const o = byId.get(id);
      return (
        !!o &&
        !isHoldingFrame(o) &&
        !isLiveContainer(o) &&
        !liveContainerOf(id, byId) &&
        !isHiddenFrom(o, selfId)
      );
    })
  );
}

/**
 * The copies a drag of `ids` starts with, over their originals: those,
 * bottom first, and each selected connector that joins one of them (it
 * has no place of its own to be dragged from). `z` stacks them: `count`
 * of them from what it returns.
 */
export function makeDragCopies(options: {
  ids: readonly string[];
  selection: readonly string[];
  objects: readonly WhiteboardObject[];
  boardId: string;
  author: ObjectAuthor | null | undefined;
  claimZ: (count: number) => number;
}): WhiteboardObject[] {
  const { objects, boardId, author, claimZ } = options;
  const ids = new Set(options.ids);
  const selected = new Set(options.selection);
  const from = objects
    .filter(
      (o) =>
        ids.has(o.id) ||
        (o.type === "connector" && selected.has(o.id) && (ids.has(o.fromId) || ids.has(o.toId)))
    )
    .sort((a, b) => a.z - b.z);
  if (from.length === 0) return [];
  const base = claimZ(from.length);
  return duplicateObjects(from, boardId, author, 0).map((o, i) => ({ ...o, z: base + i }));
}
