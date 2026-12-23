import { rectUnion, type Rect } from "@/lib/geometry/bbox";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { centreOf } from "./frame-membership";
import { contentRects } from "./selection-box";

/** What of the board an export takes. */
export type ExportScope =
  | { kind: "board" }
  /** One frame, cut at its edge as Present shows it. */
  | { kind: "frame"; id: string }
  /** These objects, with what they hold, and nothing else that's there. */
  | { kind: "objects"; ids: readonly string[] };

export const WHOLE_BOARD: ExportScope = { kind: "board" };

/** One picture to take: the part of the board, and only these objects of it (all without). */
export interface ExportArea {
  rect: Rect;
  only?: ReadonlySet<string>;
}

/** Board kept round the content, world px. */
const ROUND = 32;

const grown = (r: Rect, by: number): Rect => ({
  x: r.x - by,
  y: r.y - by,
  w: r.w + by * 2,
  h: r.h + by * 2,
});

const holds = (box: Rect, o: Rect): boolean => {
  const c = centreOf(o);
  return c.x >= box.x && c.x <= box.x + box.w && c.y >= box.y && c.y <= box.y + box.h;
};

/** A frame's own picture: inside its dashed edge and that edge's round corners. */
export const frameArea = (f: WhiteboardFrame): ExportArea => ({ rect: grown(f, -3) });

/**
 * `ids` and what goes with them in a picture: what a frame or a kanban
 * among them holds, and the connectors between any two of them.
 */
export function withHeld(
  ids: readonly string[],
  objects: readonly WhiteboardObject[]
): Set<string> {
  const out = new Set(ids);
  const boxes = objects.filter((o) => out.has(o.id) && (o.type === "frame" || o.type === "kanban"));
  for (const o of objects) {
    if (o.type !== "connector" && boxes.some((b) => holds(b, o))) out.add(o.id);
  }
  for (const o of objects) {
    if (o.type === "connector" && out.has(o.fromId) && out.has(o.toId)) out.add(o.id);
  }
  return out;
}

/** The objects `scope` takes, for the formats written from the board's data. */
export function exportObjects(
  scope: ExportScope,
  objects: readonly WhiteboardObject[]
): readonly WhiteboardObject[] {
  if (scope.kind === "board") return objects;
  const ids = withHeld(scope.kind === "frame" ? [scope.id] : scope.ids, objects);
  return objects.filter((o) => ids.has(o.id));
}

/** The picture `scope` takes; null with nothing there to take. */
export function exportArea(
  scope: ExportScope,
  objects: readonly WhiteboardObject[]
): ExportArea | null {
  if (scope.kind === "frame") {
    const f = objects.find((o): o is WhiteboardFrame => o.id === scope.id && o.type === "frame");
    return f ? frameArea(f) : null;
  }
  const taken = exportObjects(scope, objects);
  const rects = contentRects(taken);
  if (rects.length === 0) return null;
  return {
    rect: grown(rects.reduce(rectUnion), ROUND),
    ...(scope.kind === "objects" ? { only: new Set(taken.map((o) => o.id)) } : {}),
  };
}
