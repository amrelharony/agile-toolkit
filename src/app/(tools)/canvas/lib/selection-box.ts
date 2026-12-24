import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { normalizedRect, rectUnion, rotateRect, type Rect } from "@/lib/geometry/bbox";
import { drawnTurn } from "./turn";

/** The least a side of the box is, in board px: a straight line has none. */
const MIN_SIDE = 1;

/**
 * Each object's own box, for a fit or a snap: a connector has none (it's
 * stored at 0,0 with no size), and counted as one it put the board's
 * origin into every fit, so a board with one connector fitted at a
 * fraction of the size. What it joins is on the board itself.
 */
export function contentRects(objects: readonly (Rect & { type?: string })[]): Rect[] {
  return objects.filter((o) => o.type !== "connector").map(normalizedRect);
}

const NOT_SPACED: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "connector",
  "line",
  "arrow",
  "freehand",
  "frame",
]);

/**
 * The boxes a drag is spaced out with: not the lines between them, ink, or
 * the frame round them.
 */
export function spacedRects(objects: readonly WhiteboardObject[]): Rect[] {
  return objects.filter((o) => !NOT_SPACED.has(o.type)).map(normalizedRect);
}

/**
 * The box the selection's outline, handles and bars go by: what the
 * selected objects themselves take, or, for connectors alone, what they
 * join, so the bar shows by the connector and not by the board's origin.
 */
export function selectionFrame(
  selected: readonly WhiteboardObject[],
  byId: ReadonlyMap<string, WhiteboardObject>
): Rect | null {
  const own = contentRects(selected);
  return own.length > 0 ? own.reduce(rectUnion) : selectionBox(selected, byId);
}

/**
 * `frame` (selectionFrame's) out to what the selected objects cover turned:
 * a turned note's corners stand out of its own box, and what's placed
 * beside the selection (the property bar, the + buttons) keeps off them.
 */
export function turnedFrame(selected: readonly WhiteboardObject[], frame: Rect): Rect {
  if (!selected.some(drawnTurn)) return frame;
  return selected
    .filter((o) => o.type !== "connector")
    .map((o) => rotateRect(normalizedRect(o), drawnTurn(o)))
    .reduce(rectUnion);
}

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
