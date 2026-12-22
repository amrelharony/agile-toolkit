/**
 * A pen stroke pulled straight: hold still at the end of a line drawn
 * freehand (HOLD_MS), or hold Shift as it's drawn, and it becomes the line
 * from its start to the pointer, which the rest of the drag still moves. Only
 * a stroke that is nearly a line already: a circle, a letter or a wave with
 * a pause in it stays as drawn.
 */

import { boundingBoxOfPoints, type Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardFreehand } from "@/lib/stores/workspace-types";

/** How long the pointer rests before the stroke is pulled straight, ms. */
export const HOLD_MS = 550;
/** How far it may wander and still be resting, px on screen. */
export const HOLD_SLOP_PX = 4;
/** The shortest line worth straightening, px on screen. */
const MIN_LENGTH_PX = 30;
/** How much of the stroke's path its start and end are apart, for a line drawn by hand. */
const MIN_STRAIGHTNESS = 0.9;
/** A line this near to level, upright or 45° becomes it, degrees. */
const SNAP_DEG = 4;

const start = (points: readonly number[]): Vec2 => ({ x: points[0], y: points[1] });
const end = (points: readonly number[]): Vec2 => ({
  x: points[points.length - 2],
  y: points[points.length - 1],
});

/** Whether a stroke is long and straight enough to be meant as a line. */
export function isNearlyStraight(points: readonly number[], zoom: number): boolean {
  if (points.length < 4) return false;
  const [a, b] = [start(points), end(points)];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord * zoom < MIN_LENGTH_PX) return false;
  let path = 0;
  for (let i = 2; i + 1 < points.length; i += 2) {
    path += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  }
  return chord / path >= MIN_STRAIGHTNESS;
}

/** `stroke` as the straight line from its start to `to`, one even width. */
export function straightStroke(stroke: WhiteboardFreehand, to: Vec2): WhiteboardFreehand {
  const from = start(stroke.points);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
  const near = Math.round(angle / 45) * 45;
  let at = to;
  if (Math.abs(angle - near) <= SNAP_DEG) {
    const rad = (near * Math.PI) / 180;
    at = { x: from.x + length * Math.cos(rad), y: from.y + length * Math.sin(rad) };
  }
  const middle = { x: (from.x + at.x) / 2, y: (from.y + at.y) / 2 };
  const next: WhiteboardFreehand = {
    ...stroke,
    ...boundingBoxOfPoints([from, at]),
    points: [from, middle, at].flatMap((p) => [p.x, p.y]),
  };
  // A stylus's pressures are one a point, and a straight line has one width.
  delete next.pressures;
  return next;
}
