import type { Camera, Rect, Vec2 } from "@/lib/geometry/bbox";
import type { ResizeHandle } from "../use-canvas-store";

/**
 * The selection's handles: how big they are, and which of them show.
 *
 * A mouse's handle is an 8 px square, which is its own target. A finger's
 * is a 12 px dot in the middle of a 44 px target, and its rotation knob
 * sits further out. A selection only a little bigger than one target has
 * no room for eight of them: they'd cover it and each other, and a press
 * meant for the object would land on a handle. So which handles show
 * depends on the selection's size on screen (its world size times the
 * zoom), for every pointer:
 *
 *  - under 64 px on its larger side, one corner, plus the rotation knob:
 *    the corner that lies deepest in the board's safe rect, the one
 *    farthest from the chrome over the board's edges (a bar, Amr);
 *  - under 120 px, the four corners;
 *  - otherwise all eight, as before.
 *
 * A handle that doesn't show isn't rendered, so it's out of reach and out
 * of the Tab order as well as out of sight.
 */

/** A mouse's handle: an 8 px square, its own target. */
export const HANDLE_SIZE_FINE = 8;
/** A finger's handle: a 12 px dot ... */
export const HANDLE_DOT_COARSE = 12;
/** ... in the middle of a 44 px target. */
export const HANDLE_HIT_COARSE = 44;
/** The rotation knob's centre, px over the selection's top edge, with a mouse. */
export const ROTATE_OFFSET_FINE = 24;
/**
 * The same on touch: far enough out that the knob's dot sits clear of the
 * top edge's handle targets, which reach 22 px over the edge.
 */
export const ROTATE_OFFSET_COARSE = 36;
/**
 * How far a finger's handles reach out of the selection, px: the knob's
 * target over its top edge, a corner's or an edge's under its bottom edge.
 * The handles are over the property and align bars in z, so those keep
 * clear of this.
 */
export const HANDLE_REACH_COARSE = {
  above: ROTATE_OFFSET_COARSE + HANDLE_HIT_COARSE / 2,
  below: HANDLE_HIT_COARSE / 2,
} as const;

export const ALL_HANDLES: readonly ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const CORNER_HANDLES: readonly ResizeHandle[] = ["nw", "ne", "se", "sw"];

/** Under this many px on its larger side, a selection has one corner handle. */
export const ONE_CORNER_BELOW_PX = 64;
/** Under this many, the four corners. */
export const CORNERS_BELOW_PX = 120;

export type HandleTier = "one" | "corners" | "all";

/** Which handles a selection `screenW` x `screenH` px on screen gets. */
export function handleTier(screenW: number, screenH: number): HandleTier {
  const side = Math.max(Math.abs(screenW), Math.abs(screenH));
  if (side < ONE_CORNER_BELOW_PX) return "one";
  if (side < CORNERS_BELOW_PX) return "corners";
  return "all";
}

/** `bbox` (world) on screen under `camera`, in the viewport's px. */
export function screenBox(bbox: Rect, camera: Camera): Rect {
  return {
    x: (bbox.x - camera.x) * camera.zoom,
    y: (bbox.y - camera.y) * camera.zoom,
    w: bbox.w * camera.zoom,
    h: bbox.h * camera.zoom,
  };
}

export function cornerPoint(box: Rect, corner: ResizeHandle): Vec2 {
  return {
    x: corner.includes("w") ? box.x : box.x + box.w,
    y: corner.includes("n") ? box.y : box.y + box.h,
  };
}

/** How deep `p` lies in `safe`: px to its nearest edge, less than 0 outside it. */
export function depthIn(p: Vec2, safe: Rect): number {
  return Math.min(p.x - safe.x, safe.x + safe.w - p.x, p.y - safe.y, safe.y + safe.h - p.y);
}

/** The corners in the order a tie goes: bottom-right first, top-left last. */
const CORNER_PREFERENCE: readonly ResizeHandle[] = ["se", "sw", "ne", "nw"];
/** Depths closer than this count as a tie (a box in the middle of the board). */
const TIE_PX = 0.5;

/**
 * The corner of `box` (on screen) that lies deepest in `safe`, the board's
 * safe rect in the same px: the one farthest from the chrome. With no safe
 * rect, and on a tie, the bottom-right.
 */
export function farthestCorner(box: Rect, safe: Rect | null): ResizeHandle {
  if (!safe) return "se";
  let best: ResizeHandle = "se";
  let bestDepth = -Infinity;
  for (const corner of CORNER_PREFERENCE) {
    const depth = depthIn(cornerPoint(box, corner), safe);
    if (depth > bestDepth + TIE_PX) {
      best = corner;
      bestDepth = depth;
    }
  }
  return best;
}

const ONE_CORNER = Object.fromEntries(ALL_HANDLES.map((h) => [h, [h]])) as unknown as Record<
  ResizeHandle,
  readonly ResizeHandle[]
>;

/**
 * The handles a selection shows, `box` being its box on screen and `safe`
 * the board's safe rect (both in the viewport's px). `keep`, when given,
 * always shows, and is the one corner of a small selection: the handle a
 * resize is pulling (so it never goes from under the finger), or the
 * corner a moving selection had when it started to move (so it doesn't
 * hop from side to side as the object crosses the board's middle).
 */
export function handleSubset(
  box: Rect,
  safe: Rect | null,
  keep: ResizeHandle | null = null
): readonly ResizeHandle[] {
  const tier = handleTier(box.w, box.h);
  if (tier === "all") return ALL_HANDLES;
  if (tier === "corners") {
    return keep && !CORNER_HANDLES.includes(keep) ? [...CORNER_HANDLES, keep] : CORNER_HANDLES;
  }
  return ONE_CORNER[keep ?? farthestCorner(box, safe)];
}
