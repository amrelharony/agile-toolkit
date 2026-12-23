import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * The order a board's frames are walked through in: Present's slides, and
 * the Frames panel's list. Put in an order there, each frame has its
 * `order`; until then, and for frames made since, it's how they read on
 * the board, in rows from the top and left to right (after the ordered
 * ones).
 */

/** How far apart two frames' tops may be and still stand in one row, px. */
const ROW_PX = 100;
/** Where a frame with no order of its own stands: after all that have one. */
const LAST = Number.MAX_SAFE_INTEGER;

function byPlace(a: WhiteboardFrame, b: WhiteboardFrame): number {
  return Math.floor(a.y / ROW_PX) - Math.floor(b.y / ROW_PX) || a.x - b.x;
}

export function orderedFrames(objects: readonly WhiteboardObject[]): WhiteboardFrame[] {
  return objects
    .filter((o): o is WhiteboardFrame => o.type === "frame")
    .sort((a, b) => (a.order ?? LAST) - (b.order ?? LAST) || byPlace(a, b));
}

/** A frame's label as it's made, until it lands on a board and gets a number. */
export const NEW_FRAME_LABEL = "Frame";

/** A new frame's name: "Frame 1", then the first number no frame has yet. */
export function newFrameName(objects: readonly WhiteboardObject[]): string {
  const taken = new Set(objects.map((o) => (o.type === "frame" ? o.label.trim() : "")));
  let n = objects.filter((o) => o.type === "frame").length + 1;
  while (taken.has(`Frame ${n}`)) n++;
  return `Frame ${n}`;
}

/**
 * What saves `frames` (as listed) with the one at `from` moved to `to`:
 * each frame whose place in the list changes. All get an order the first
 * time, so the list stays as it's seen when a frame is dragged about.
 */
export function moveFrame(
  frames: readonly WhiteboardFrame[],
  from: number,
  to: number
): { id: string; patch: { order: number } }[] {
  if (from === to || !frames[from] || !frames[to]) return [];
  const next = frames.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next.flatMap((f, order) => (f.order === order ? [] : [{ id: f.id, patch: { order } }]));
}
