import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { normalizedRect, rectUnion, type Rect } from "@/lib/geometry/bbox";

/** The least a side of the box is, in board px: a straight line has none. */
const MIN_SIDE = 1;

/**
 * The box the selected objects take on the board, to zoom to (Zoom to
 * selection) or to open their menu by (Shift+F10). A connector keeps no
 * box of its own (it's stored at 0,0 with no size, drawn between its two
 * ends), so it counts as the objects it joins; a line drawn straight
 * across or down has no height or width, so each side is given at least
 * MIN_SIDE (a fit refuses a box with no area). Null when nothing selected
 * has a place on the board.
 */
export function selectionBox(
  selected: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): Rect | null {
  const rects = selected.flatMap((o) =>
    o.type === "connector"
      ? [byId.get(o.fromId), byId.get(o.toId)].flatMap((end) =>
          end && end.type !== "connector" ? [normalizedRect(end)] : []
        )
      : [normalizedRect(o)]
  );
  if (rects.length === 0) return null;
  const { x, y, w, h } = rects.reduce(rectUnion);
  return {
    x: w < MIN_SIDE ? x - (MIN_SIDE - w) / 2 : x,
    y: h < MIN_SIDE ? y - (MIN_SIDE - h) / 2 : y,
    w: Math.max(w, MIN_SIDE),
    h: Math.max(h, MIN_SIDE),
  };
}
