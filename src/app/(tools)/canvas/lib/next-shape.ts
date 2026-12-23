import { autoAnchor } from "@/lib/geometry/anchors";
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type {
  ConnectorAnchor,
  WhiteboardDiagramShape,
  WhiteboardObject,
  WhiteboardShape,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { isShapeObject } from "@/lib/whiteboard/shape-kinds";
import { overlaps, takesASpot } from "./next-sticky";

/**
 * Where a flowchart's next box goes: beside the one it comes from with
 * room for the arrow between, and when something stands there, a branch
 * to either side of that spot.
 */
export type Side = Exclude<ConnectorAnchor, "auto">;

/** Room between a box and its next, for the connector and its arrowhead. */
export const NEXT_SHAPE_GAP = 80;
/** Room between two branches off one side. */
export const BRANCH_GAP = 32;
/** Branches tried each way before settling for the first spot. */
const MAX_BRANCHES = 6;

export const oppositeSide: Readonly<Record<Side, Side>> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

/** What a connected next one can be made from: a shape, a diagram shape or a sticky. */
export type FlowBox = WhiteboardShape | WhiteboardDiagramShape | WhiteboardSticky;

export function isFlowBox(o: WhiteboardObject | null | undefined): o is FlowBox {
  return isShapeObject(o) || o?.type === "diagramShape" || o?.type === "sticky";
}

/** The next box's place off `side` of `src`, `size` big (the source's own size unless said). */
export function nextShapeRect(
  src: Pick<WhiteboardObject, "id" | "x" | "y" | "w" | "h">,
  side: Side,
  objects: readonly WhiteboardObject[],
  size: { w: number; h: number } = src
): Rect {
  const { w, h } = size;
  const blockers = objects.filter((o) => o.id !== src.id && takesASpot(o) && !overlaps(o, src));
  const across = side === "left" || side === "right";
  const at = (branch: number): Rect => {
    if (across) {
      return {
        x: side === "right" ? src.x + src.w + NEXT_SHAPE_GAP : src.x - NEXT_SHAPE_GAP - w,
        y: src.y + (src.h - h) / 2 + branch * (h + BRANCH_GAP),
        w,
        h,
      };
    }
    return {
      x: src.x + (src.w - w) / 2 + branch * (w + BRANCH_GAP),
      y: side === "bottom" ? src.y + src.h + NEXT_SHAPE_GAP : src.y - NEXT_SHAPE_GAP - h,
      w,
      h,
    };
  };
  for (let i = 0; i <= MAX_BRANCHES; i++) {
    for (const branch of i === 0 ? [0] : [i, -i]) {
      const r = at(branch);
      if (!blockers.some((o) => overlaps(r, o))) return r;
    }
  }
  return at(0);
}

/**
 * The place of a box, `size` big, that a connector pulled from `src` was
 * let go for at `point`: the side facing `src` is where it was let go.
 */
export function droppedShapeRect(src: Rect, point: Vec2, size: { w: number; h: number }): Rect {
  const { w, h } = size;
  switch (autoAnchor(src, point)) {
    case "right":
      return { x: point.x, y: point.y - h / 2, w, h };
    case "left":
      return { x: point.x - w, y: point.y - h / 2, w, h };
    case "bottom":
      return { x: point.x - w / 2, y: point.y, w, h };
    case "top":
      return { x: point.x - w / 2, y: point.y - h, w, h };
  }
}
