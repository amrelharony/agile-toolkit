/**
 * The Eraser's reach (Canvas round 2, PR 12): which pen strokes a drag
 * crosses.
 *
 * Only pen strokes go, the Pen's and the Highlighter's (both `freehand`),
 * and never a locked one: a drag across a sticky, a shape or a frame
 * takes nothing of theirs, so an eraser can't wipe a board's content by
 * a slip. A stroke is crossed where the drag's path comes within its hit
 * width of the stroke's line: its own width, or THIN_HIT_PX on screen for
 * a thin one (lib/thin-stroke-hit's thinHitWidth), so a 2 px line is as
 * easy to catch with a mouse as with a finger.
 *
 * Pure: the drag (hooks/use-eraser) asks for each step of the pointer,
 * from its last point to its new one, so a fast flick can't jump a stroke.
 */

import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardFreehand, WhiteboardObject } from "@/lib/stores/workspace-types";
import { THIN_HIT_PX, thinHitWidth } from "./thin-stroke-hit";

/** The Pointer Events `buttons` bit of a stylus's eraser end in contact. */
const ERASER_BUTTONS = 32;
/** The Pointer Events `button` of a stylus's eraser end pressing. */
const ERASER_BUTTON = 5;

/**
 * A press of a stylus's eraser end (its other end, or its eraser button):
 * the board erases with it as with the Eraser while the Pen, the
 * Highlighter or the Eraser is armed, and the armed tool stays for the
 * tip (hooks/use-canvas-pointer-machine).
 */
export function isStylusEraser(e: {
  pointerType: string;
  button: number;
  buttons: number;
}): boolean {
  return (
    e.pointerType === "pen" && (e.button === ERASER_BUTTON || (e.buttons & ERASER_BUTTONS) !== 0)
  );
}

/**
 * The Eraser's pointer: a ring as wide as its reach on a thin stroke, light
 * on dark so it shows on any ink and either paper.
 */
export const ERASER_CURSOR = (() => {
  const size = THIN_HIT_PX + 2;
  const c = size / 2;
  const ring = (stroke: string, width: number) =>
    `<circle cx='${c}' cy='${c}' r='${THIN_HIT_PX / 2 - 1}' fill='none' stroke='${stroke}' stroke-width='${width}'/>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>${ring("#0b0f17", 3)}${ring("#ffffff", 1.25)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${c} ${c}, crosshair`;
})();

/** A stroke the Eraser takes: a pen or highlighter stroke that isn't locked. */
export function isErasable(o: WhiteboardObject): o is WhiteboardFreehand {
  return o.type === "freehand" && !o.locked;
}

/** How far `p` is from the segment a-b. */
function pointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Which side of a-b `p` is on (the cross product's sign). */
const side = (a: Vec2, b: Vec2, p: Vec2) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

/** How far apart the segments a-b and c-d come (0 where they cross). */
export function segmentGap(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  const d1 = side(a, b, c);
  const d2 = side(a, b, d);
  const d3 = side(c, d, a);
  const d4 = side(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return 0;
  }
  return Math.min(
    pointToSegment(c, a, b),
    pointToSegment(d, a, b),
    pointToSegment(a, c, d),
    pointToSegment(b, c, d)
  );
}

/**
 * Whether the drag's step from `a` to `b` (world px) crosses `stroke` at
 * `zoom`: comes within half its hit width (thinHitWidth) of its line.
 */
export function crossesStroke(stroke: WhiteboardFreehand, a: Vec2, b: Vec2, zoom: number): boolean {
  const pts = stroke.points;
  if (pts.length < 2) return false;
  const reach = thinHitWidth(stroke.strokeWidth, zoom) / 2;
  // Off its box by more than the reach: nothing to look at closely.
  const left = Math.min(a.x, b.x) - reach;
  const right = Math.max(a.x, b.x) + reach;
  const top = Math.min(a.y, b.y) - reach;
  const bottom = Math.max(a.y, b.y) + reach;
  if (
    stroke.x > right ||
    stroke.y > bottom ||
    stroke.x + Math.max(0, stroke.w) < left ||
    stroke.y + Math.max(0, stroke.h) < top
  ) {
    return false;
  }
  let prev: Vec2 = { x: pts[0], y: pts[1] };
  // A dot (one point) is a segment of no length.
  if (pts.length < 4) return segmentGap(a, b, prev, prev) <= reach;
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const next = { x: pts[i], y: pts[i + 1] };
    if (segmentGap(a, b, prev, next) <= reach) return true;
    prev = next;
  }
  return false;
}

/**
 * The ids of the pen strokes the step from `a` to `b` crosses, other than
 * those in `already` (crossed earlier in the same drag).
 */
export function strokesCrossed(
  objects: readonly WhiteboardObject[],
  a: Vec2,
  b: Vec2,
  zoom: number,
  already: ReadonlySet<string> = new Set()
): string[] {
  const out: string[] = [];
  for (const o of objects) {
    if (!isErasable(o) || already.has(o.id)) continue;
    if (crossesStroke(o, a, b, zoom)) out.push(o.id);
  }
  return out;
}
