import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { LineEnd } from "@/lib/whiteboard/stuck-line";

/**
 * A line or an arrow as its two ends. It is saved as where it starts and
 * the signed way to where it ends (x, y, w, h), so its box alone doesn't
 * say which corner it starts from.
 */
export type { LineEnd } from "@/lib/whiteboard/stuck-line";

export const LINE_ENDS: readonly LineEnd[] = ["start", "end"];

/** Shorter than this, in board px, a line is too small to see or to grab again. */
const MIN_LINE = 4;

/** Where a line's `end` is. */
export function lineEndAt(line: Rect, end: LineEnd): Vec2 {
  return end === "start" ? { x: line.x, y: line.y } : { x: line.x + line.w, y: line.y + line.h };
}

/** Shift's line: straight across, straight down, or at 45 degrees. */
export function straightened(dx: number, dy: number): Vec2 {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > ay * 2) return { x: dx, y: 0 };
  if (ay > ax * 2) return { x: 0, y: dy };
  const m = Math.max(ax, ay);
  return { x: Math.sign(dx) * m, y: Math.sign(dy) * m };
}

/**
 * `line` with its `end` at `to` and its other end where it was, straightened
 * from there with `straight`. Null when that leaves nothing to see.
 */
export function withLineEnd(line: Rect, end: LineEnd, to: Vec2, straight = false): Rect | null {
  const held = lineEndAt(line, end === "start" ? "end" : "start");
  let away = { x: to.x - held.x, y: to.y - held.y };
  if (straight) away = straightened(away.x, away.y);
  if (Math.hypot(away.x, away.y) < MIN_LINE) return null;
  return end === "end"
    ? { x: held.x, y: held.y, w: away.x, h: away.y }
    : { x: held.x + away.x, y: held.y + away.y, w: -away.x, h: -away.y };
}
