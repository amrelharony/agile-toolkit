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
 * A finger's 44 px targets need room across the selection's shorter side
 * too. The handles share one layer, so where two targets overlap the later
 * one takes the press (nw, n, ne, e, se, s, sw, w):
 *
 *  - an edge's target reaches 22 px into the selection, and an e or w one
 *    covers the corners' dots on a selection 44 px tall or less. So on
 *    touch the edges show only when the shorter side is 88 px or more,
 *    which leaves a 44 px band through the middle to drag it by; under
 *    that, the corners (a 240 x 40 text);
 *  - at 22 px or less, the corners across the shorter side reach each
 *    other's dots: then the two ends of the longer side, its edges (a thin
 *    line lengthens by them without tilting).
 *
 * A handle that doesn't show isn't rendered, so it's out of reach and out
 * of the Tab order as well as out of sight.
 *
 * A finger's target also gives way to a control the selected object
 * draws on its box (a mind map's collapse toggle on its top-right corner,
 * a comment pin on its bottom-right, a timer's buttons in its bottom
 * middle): the handles sit over the board in z, so a target over the
 * control would take every tap meant for it. The
 * handles whose targets would lie over one (handlesOver) are `avoid`ed:
 * left out of the subset, and never a small selection's one corner (on a
 * short one, both corners of the control's side can reach it). Where
 * that would leave no handle at all (a timer zoomed far out, its buttons'
 * hit areas reaching every corner), only the handles `over` the drawn
 * controls themselves give way: a handle may take the edge of a hit area,
 * never the button a finger aims at.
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

/**
 * Whether a finger's rotation knob goes under the selection instead of
 * over it: `box` is the selection on screen and `safe` the board's safe
 * rect (both in the viewport's px). Over it, as anywhere else, unless
 * more of its 44 px target shows inside the safe rect under it, as for a
 * selection just under a compact board's top bar: its knob stays in
 * reach there without the board moving. Under it, the target reaches the
 * same 58 px out of the bottom edge as it does over the top one.
 */
export function knobGoesUnder(box: Rect, safe: Rect | null): boolean {
  if (!safe) return false;
  const shown = (from: number) =>
    Math.max(0, Math.min(from + HANDLE_HIT_COARSE, safe.y + safe.h) - Math.max(from, safe.y));
  const over = shown(box.y - HANDLE_REACH_COARSE.above);
  const under = shown(box.y + box.h + HANDLE_REACH_COARSE.above - HANDLE_HIT_COARSE);
  return under > over;
}

export const ALL_HANDLES: readonly ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
export const CORNER_HANDLES: readonly ResizeHandle[] = ["nw", "ne", "se", "sw"];
/** The ends of a wide selection's longer side, and of a tall one's. */
export const WIDE_ENDS: readonly ResizeHandle[] = ["e", "w"];
export const TALL_ENDS: readonly ResizeHandle[] = ["n", "s"];

/** Under this many px on its larger side, a selection has one corner handle. */
export const ONE_CORNER_BELOW_PX = 64;
/** Under this many, the four corners. */
export const CORNERS_BELOW_PX = 120;
/**
 * On touch, the edges show from this many px on the shorter side: two
 * targets' reach into the selection and a target-wide band between them.
 */
export const EDGES_FROM_COARSE_PX = HANDLE_HIT_COARSE * 2;
/** On touch, at or under this many the corners across it reach each other's dots. */
export const ENDS_AT_COARSE_PX = HANDLE_HIT_COARSE / 2;

/** "ends": the two edges at the ends of the longer side. */
export type HandleTier = "one" | "ends" | "corners" | "all";

/**
 * Which handles a selection `screenW` x `screenH` px on screen gets;
 * `coarse`, a finger's 44 px targets.
 */
export function handleTier(screenW: number, screenH: number, coarse = false): HandleTier {
  const w = Math.abs(screenW);
  const h = Math.abs(screenH);
  const long = Math.max(w, h);
  if (long < ONE_CORNER_BELOW_PX) return "one";
  if (coarse) {
    const short = Math.min(w, h);
    if (short <= ENDS_AT_COARSE_PX) return "ends";
    if (short < EDGES_FROM_COARSE_PX) return "corners";
  }
  if (long < CORNERS_BELOW_PX) return "corners";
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

/** Where `handle` sits on `box`: a corner, or an edge's middle (selection-handles). */
export function handlePoint(box: Rect, handle: ResizeHandle): Vec2 {
  return {
    x: handle.includes("w") ? box.x : handle.includes("e") ? box.x + box.w : box.x + box.w / 2,
    y: handle.includes("n") ? box.y : handle.includes("s") ? box.y + box.h : box.y + box.h / 2,
  };
}

/**
 * The handles of `box` whose finger's target (HANDLE_HIT_COARSE, centred on
 * its point) would lie over any of `controls`, boxes the selected object
 * draws, in the same px (on screen): those give way to the controls
 * (handleSubset's avoid).
 */
export function handlesOver(box: Rect, controls: readonly Rect[]): ResizeHandle[] {
  const r = HANDLE_HIT_COARSE / 2;
  return ALL_HANDLES.filter((handle) => {
    const p = handlePoint(box, handle);
    return controls.some(
      (c) => p.x + r > c.x && p.x - r < c.x + c.w && p.y + r > c.y && p.y - r < c.y + c.h
    );
  });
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
 * rect, and on a tie, the bottom-right. Never one of `avoid` (the next in
 * the tie order instead), unless every corner is: then never one `over` a
 * drawn control, unless every corner is that too.
 */
export function farthestCorner(
  box: Rect,
  safe: Rect | null,
  avoid: readonly ResizeHandle[] = [],
  over: readonly ResizeHandle[] = []
): ResizeHandle {
  const clear = CORNER_PREFERENCE.filter((c) => !avoid.includes(c));
  const offDrawn = CORNER_PREFERENCE.filter((c) => !over.includes(c));
  const corners = clear.length > 0 ? clear : offDrawn.length > 0 ? offDrawn : CORNER_PREFERENCE;
  if (!safe) return corners[0];
  let best: ResizeHandle = corners[0];
  let bestDepth = -Infinity;
  for (const corner of corners) {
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
 * the board's safe rect (both in the viewport's px), with a finger's
 * targets when `coarse`. `keep`, when given, always shows, and is the one
 * corner of a small selection: the handle a resize is pulling (so it never
 * goes from under the finger), or the corner a moving selection had when
 * it started to move (so it doesn't hop from side to side as the object
 * crosses the board's middle). `avoid`: handles whose targets would lie
 * over a control of the selected object (handlesOver), which don't show
 * (keep aside); `over`: those over the drawn controls themselves, which
 * alone give way where `avoid` would leave no handle.
 */
export function handleSubset(
  box: Rect,
  safe: Rect | null,
  keep: ResizeHandle | null = null,
  coarse = false,
  avoid: readonly ResizeHandle[] = [],
  over: readonly ResizeHandle[] = []
): readonly ResizeHandle[] {
  const tier = handleTier(box.w, box.h, coarse);
  if (tier === "one") return ONE_CORNER[keep ?? farthestCorner(box, safe, avoid, over)];
  const tiered =
    tier === "all"
      ? ALL_HANDLES
      : tier === "corners"
        ? CORNER_HANDLES
        : Math.abs(box.w) >= Math.abs(box.h)
          ? WIDE_ENDS
          : TALL_ENDS;
  const clear = avoid.length > 0 ? tiered.filter((h) => !avoid.includes(h)) : tiered;
  const shown = clear.length > 0 ? clear : tiered.filter((h) => !over.includes(h));
  return keep && !shown.includes(keep) ? [...shown, keep] : shown;
}
