/**
 * Equal spacing while something is dragged: between two neighbours in a
 * row or a column, or as far from the nearest as that one is from the next.
 */

import type { Rect } from "@/lib/geometry/bbox";
import type { AlignmentGuide } from "./snap";

/** One axis's extent of a rect, and the other's. */
interface Span {
  lo: number;
  hi: number;
  crossLo: number;
  crossHi: number;
}

type Axis = "x" | "y";

const spanOf = (r: Rect, axis: Axis): Span =>
  axis === "x"
    ? { lo: r.x, hi: r.x + r.w, crossLo: r.y, crossHi: r.y + r.h }
    : { lo: r.y, hi: r.y + r.h, crossLo: r.x, crossHi: r.x + r.w };

/** Gaps this near to each other are equal (board px). */
const SAME_GAP = 0.5;

const overlaps = (a: Span, b: Span) => a.crossLo < b.crossHi && b.crossLo < a.crossHi;

/** The nearest of `row` that ends before `at`, or starts after it. */
function beside(row: readonly Span[], at: number, way: "before" | "after"): Span | null {
  let best: Span | null = null;
  for (const s of row) {
    if (way === "before" ? s.hi > at : s.lo < at) continue;
    if (!best || (way === "before" ? s.hi > best.hi : s.lo < best.lo)) best = s;
  }
  return best;
}

/** A guide across the gap between two of a row, with its size. */
function gapGuide(a: Span, b: Span, axis: Axis): AlignmentGuide {
  const lo = Math.max(a.crossLo, b.crossLo);
  const hi = Math.min(a.crossHi, b.crossHi);
  return {
    orientation: axis === "x" ? "horizontal" : "vertical",
    position: (lo + hi) / 2,
    rangeMin: a.hi,
    rangeMax: b.lo,
    gap: Math.round(b.lo - a.hi),
  };
}

interface SpacingOptions {
  /** How near to an equal gap pulls it there (board px). */
  tol: number;
  /** A wider gap than this isn't a row's (board px). */
  maxGap: number;
  /** What an alignment holds already: that axis isn't moved, only measured. */
  held?: { x?: boolean; y?: boolean };
}

function alongAxis(
  dragging: Rect,
  others: readonly Rect[],
  axis: Axis,
  { tol, maxGap, held }: SpacingOptions
): { by: number; guides: AlignmentGuide[] } {
  const d = spanOf(dragging, axis);
  const row = others.map((r) => spanOf(r, axis)).filter((s) => overlaps(s, d));
  if (row.length < 2) return { by: 0, guides: [] };
  const size = d.hi - d.lo;
  const before = beside(row, d.lo + tol, "before");
  const after = beside(row, d.hi - tol, "after");

  const places: { lo: number; guides: (at: Span) => AlignmentGuide[] }[] = [];
  if (before && after && after.lo - before.hi > size && after.lo - before.hi - size <= maxGap * 2) {
    places.push({
      lo: (before.hi + after.lo - size) / 2,
      guides: (at) => [gapGuide(before, at, axis), gapGuide(at, after, axis)],
    });
  }
  const second = before && beside(row, before.lo, "before");
  if (before && second && overlaps(before, second)) {
    const gap = before.lo - second.hi;
    if (gap >= 1 && gap <= maxGap) {
      places.push({
        lo: before.hi + gap,
        guides: (at) => [gapGuide(second, before, axis), gapGuide(before, at, axis)],
      });
    }
  }
  const third = after && beside(row, after.hi, "after");
  if (after && third && overlaps(after, third)) {
    const gap = third.lo - after.hi;
    if (gap >= 1 && gap <= maxGap) {
      places.push({
        lo: after.lo - gap - size,
        guides: (at) => [gapGuide(at, after, axis), gapGuide(after, third, axis)],
      });
    }
  }

  const reach = held?.[axis] ? SAME_GAP : tol;
  let best: (typeof places)[number] | null = null;
  for (const p of places) {
    if (Math.abs(p.lo - d.lo) >= reach) continue;
    if (!best || Math.abs(p.lo - d.lo) < Math.abs(best.lo - d.lo)) best = p;
  }
  if (!best) return { by: 0, guides: [] };
  const at = held?.[axis] ? d : { ...d, lo: best.lo, hi: best.lo + size };
  // Every other place that one is too: three in a row on both its sides.
  const guides = places
    .filter((p) => Math.abs(p.lo - at.lo) < SAME_GAP)
    .flatMap((p) => p.guides(at))
    .filter((g, i, all) => all.findIndex((x) => x.rangeMin === g.rangeMin) === i);
  return { by: at.lo - d.lo, guides };
}

/**
 * `dragging` moved to the nearest equal spacing with `others` within
 * `tol`, along each axis, and a guide with its size for each equal gap.
 */
export function snapToSpacing(
  dragging: Rect,
  others: readonly Rect[],
  options: SpacingOptions
): { rect: Rect; guides: AlignmentGuide[] } {
  const x = alongAxis(dragging, others, "x", options);
  const y = alongAxis({ ...dragging, x: dragging.x + x.by }, others, "y", options);
  return {
    rect: { ...dragging, x: dragging.x + x.by, y: dragging.y + y.by },
    guides: [...x.guides, ...y.guides],
  };
}
