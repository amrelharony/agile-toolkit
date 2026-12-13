/**
 * Multi-object align + distribute.
 *
 * Six classic align operations (left / centre-x / right / top / centre-y /
 * bottom) and two distribute operations (horizontal / vertical equal-spacing).
 *
 * Each function takes a list of rects (already filtered to "movable"
 * objects by the caller; locked objects should be excluded) and returns
 * a map from id → new (x, y) so the caller can `upsertMany` and
 * version-bump.
 *
 * Math is in WORLD units — same coordinate space as everything else
 * on the canvas. No camera or zoom math here.
 */

import type { Rect } from "@/lib/geometry/bbox";

export interface AlignTarget {
  id: string;
  /** Bbox in world coords. */
  rect: Rect;
}

export interface AlignResult {
  /** New top-left in world coords for the object. */
  x: number;
  y: number;
}

export type AlignOp =
  | "align-left"
  | "align-center-x"
  | "align-right"
  | "align-top"
  | "align-center-y"
  | "align-bottom";

export type DistributeOp = "distribute-h" | "distribute-v";

/**
 * Align operations align edges or centres against the union bbox of
 * the selection (Miro/Figma convention — not against the first or
 * last selected object).
 */
export function align(targets: readonly AlignTarget[], op: AlignOp): Record<string, AlignResult> {
  const out: Record<string, AlignResult> = {};
  if (targets.length < 2) return out;
  // Union bbox of the selection.
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const t of targets) {
    if (t.rect.x < minX) minX = t.rect.x;
    if (t.rect.y < minY) minY = t.rect.y;
    if (t.rect.x + t.rect.w > maxX) maxX = t.rect.x + t.rect.w;
    if (t.rect.y + t.rect.h > maxY) maxY = t.rect.y + t.rect.h;
  }
  const unionCenterX = (minX + maxX) / 2;
  const unionCenterY = (minY + maxY) / 2;
  for (const t of targets) {
    let newX = t.rect.x;
    let newY = t.rect.y;
    switch (op) {
      case "align-left":
        newX = minX;
        break;
      case "align-right":
        newX = maxX - t.rect.w;
        break;
      case "align-center-x":
        newX = unionCenterX - t.rect.w / 2;
        break;
      case "align-top":
        newY = minY;
        break;
      case "align-bottom":
        newY = maxY - t.rect.h;
        break;
      case "align-center-y":
        newY = unionCenterY - t.rect.h / 2;
        break;
    }
    out[t.id] = { x: newX, y: newY };
  }
  return out;
}

/**
 * Sorted along the axis, with the room between the two end rects: their
 * span, and the sum of every rect's size along it.
 */
function distributeSpan(targets: readonly AlignTarget[], horizontal: boolean) {
  // Sort by leading edge along the active axis.
  const sorted = [...targets].sort((a, b) =>
    horizontal ? a.rect.x - b.rect.x : a.rect.y - b.rect.y
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  // Compute the gap that makes every adjacent pair equally spaced.
  // total span = leading edge of last − trailing edge of first
  // total width of all rects = sum of widths
  // gap × (n - 1) = span − sum(widths)
  let sumSize = 0;
  for (const t of sorted) sumSize += horizontal ? t.rect.w : t.rect.h;
  const span = horizontal
    ? last.rect.x + last.rect.w - first.rect.x
    : last.rect.y + last.rect.h - first.rect.y;
  return { sorted, first, sumSize, span };
}

/**
 * Whether `distribute` can space these out at all: false when together
 * they're longer than the span between the two end ones (a pile that
 * overlaps), where it leaves them as they are.
 */
export function distributeHasRoom(targets: readonly AlignTarget[], op: DistributeOp): boolean {
  if (targets.length < 3) return false;
  const { sumSize, span } = distributeSpan(targets, op === "distribute-h");
  return sumSize <= span;
}

/**
 * Whether any two of `targets` overlap (share some area: edges that only
 * touch don't). Says why `distribute` had no room: a pile, or rects lined
 * up the other way (a column spaced across).
 */
export function anyOverlap(targets: readonly AlignTarget[]): boolean {
  for (let i = 0; i < targets.length; i++) {
    const a = targets[i].rect;
    for (let j = i + 1; j < targets.length; j++) {
      const b = targets[j].rect;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) return true;
    }
  }
  return false;
}

/**
 * Distribute = equal spacing between rects along the axis. Requires
 * at least 3 rects (with 2, distribute is just align). Anchors the
 * leftmost/topmost and rightmost/bottommost rects in place; the
 * inner rects are evenly spaced.
 *
 * Spacing = gap between adjacent rects (not centre-to-centre) so it
 * works correctly with mixed-size objects.
 */
export function distribute(
  targets: readonly AlignTarget[],
  op: DistributeOp
): Record<string, AlignResult> {
  const out: Record<string, AlignResult> = {};
  if (targets.length < 3) return out;
  const horizontal = op === "distribute-h";
  const { sorted, first, sumSize, span } = distributeSpan(targets, horizontal);
  // R11-fix: when rects collectively exceed the span (sum of widths >
  // anchor-to-anchor span), the previous code clamped gap to 0 and
  // packed rects edge-to-edge from the leading anchor. That preserved
  // the FIRST rect's position but destroyed the LAST rect's — it
  // could end up far past `last.rect.x + last.rect.w` (audit example:
  // three 200-wide rects at x=0/50/100 distribute to 0/200/400 even
  // though the user's anchor-last was x=100).
  //
  // Now: when overlap would occur, refuse to distribute and return
  // the existing positions unchanged. Both Miro and Figma do this
  // (they show an alert). The caller tells which with
  // `distributeHasRoom`, and says so (offering Tidy up instead).
  if (sumSize > span) {
    for (const t of sorted) {
      out[t.id] = { x: t.rect.x, y: t.rect.y };
    }
    return out;
  }
  const gap = (span - sumSize) / (sorted.length - 1);
  // First and last keep their positions; middle ones get redistributed.
  // The last is copied, not summed up to: adding sizes and a fractional
  // gap lands it a hair (~1e-13) off where it is.
  let cursor = horizontal ? first.rect.x : first.rect.y;
  const last = sorted[sorted.length - 1];
  for (const t of sorted) {
    if (t === last) {
      out[t.id] = { x: t.rect.x, y: t.rect.y };
    } else if (horizontal) {
      out[t.id] = { x: cursor, y: t.rect.y };
      cursor += t.rect.w + gap;
    } else {
      out[t.id] = { x: t.rect.x, y: cursor };
      cursor += t.rect.h + gap;
    }
  }
  return out;
}
