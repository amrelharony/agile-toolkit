/**
 * Connector path routing.
 *
 * Three styles:
 * - `straight`   — direct segment between anchor midpoints.
 * - `curved`     — quadratic Bezier with control point pulled along
 *                  each anchor's outward normal. Cheap, smooth, no obstacle
 *                  avoidance.
 * - `orthogonal` — elbow router (1- or 2-bend right-angle path). The full
 *                  A*-on-grid avoidance would be ~150 LOC and rarely worth
 *                  it for a brainstorm board; we use a deterministic elbow
 *                  router that picks the shorter of two bends based on the
 *                  anchor normals.
 *
 * Every routing returns an SVG path `d` string for direct render.
 */

import type { Rect, Vec2 } from "./bbox";
import type { ConnectorRouting } from "@/lib/stores/workspace-types";
import { anchorNormal, resolveAnchors } from "./anchors";
import type { ConnectorAnchor } from "@/lib/stores/workspace-types";

const ANCHOR_INSET = 6;

export interface RoutedPath {
  /** SVG path "d" attribute value. */
  d: string;
  /** First and last points of the rendered path (for arrowhead placement). */
  start: Vec2;
  end: Vec2;
  /** Tangent vector at the end (unit length, for arrowhead rotation). */
  endTangent: Vec2;
  /** The same at the start: the way out of the path, back the way it came. */
  startTangent: Vec2;
  /** The point halfway along, on the path: where its label and its bend handle go. */
  middle: Vec2;
  /**
   * The unit way a connector's `bend` moves the middle: across the line
   * between its ends, or along the axis its middle leg slides on. Null
   * when there's nothing to bend (an elbow with one corner).
   */
  bendAxis: Vec2 | null;
}

/**
 * Route a connector between two rectangles.
 *
 * Anchor sides default to "auto" — autoAnchor picks the closest face.
 */
/** Degenerate-rect guard. A connector whose endpoint rect has a non-finite
 * coordinate or zero/negative dimension would otherwise propagate NaN
 * through resolveAnchors → start/end → the `d` string, rendering as
 * `<path d="M NaN NaN L NaN NaN">` (browser swallows it silently but
 * Chrome devtools spam warnings). Bail to an empty path that React renders
 * as a no-op rather than crashing the surrounding SVG layer. */
function rectIsValid(r: Rect): boolean {
  return (
    Number.isFinite(r.x) &&
    Number.isFinite(r.y) &&
    Number.isFinite(r.w) &&
    Number.isFinite(r.h) &&
    r.w > 0 &&
    r.h > 0
  );
}

export function routeConnector(
  fromRect: Rect,
  toRect: Rect,
  routing: ConnectorRouting,
  fromAnchor: ConnectorAnchor = "auto",
  toAnchor: ConnectorAnchor = "auto",
  /** How far its middle is moved from where the routing puts it, along `bendAxis`. */
  bend = 0
): RoutedPath {
  if (!rectIsValid(fromRect) || !rectIsValid(toRect)) {
    // Degenerate: emit an empty path. The renderer's <path d=""> is a
    // no-op in every major browser, and a zero tangent keeps any
    // downstream arrowhead math from producing NaNs.
    const zero: Vec2 = { x: 0, y: 0 };
    return {
      d: "",
      start: zero,
      end: zero,
      endTangent: { x: 1, y: 0 },
      startTangent: { x: -1, y: 0 },
      middle: zero,
      bendAxis: null,
    };
  }
  // R11-fix: self-loop. When fromRect === toRect (or the rects are
  // visually coincident — same center within 1 world unit), the
  // resolveAnchors path picks the same side for both endpoints and
  // produces a zero-length line. Render an explicit loop arc emerging
  // from the right side of the rect and returning to the bottom —
  // matches Miro / draw.io conventions.
  const sameCenter =
    Math.abs(fromRect.x + fromRect.w / 2 - (toRect.x + toRect.w / 2)) < 1 &&
    Math.abs(fromRect.y + fromRect.h / 2 - (toRect.y + toRect.h / 2)) < 1 &&
    Math.abs(fromRect.w - toRect.w) < 1 &&
    Math.abs(fromRect.h - toRect.h) < 1;
  if (sameCenter) {
    const r = Math.max(20, Math.min(fromRect.w, fromRect.h) * 0.35);
    const startPt: Vec2 = { x: fromRect.x + fromRect.w, y: fromRect.y + fromRect.h / 2 };
    const endPt: Vec2 = { x: fromRect.x + fromRect.w / 2, y: fromRect.y + fromRect.h };
    // SVG path: emerge right → curve out and around → land on the
    // bottom edge with an arrowhead pointing down-into the rect.
    const cp1: Vec2 = { x: startPt.x + r * 2, y: startPt.y };
    const cp2: Vec2 = { x: endPt.x, y: endPt.y + r * 2 };
    return {
      d: `M ${startPt.x} ${startPt.y} C ${cp1.x} ${cp1.y}, ${cp2.x} ${cp2.y}, ${endPt.x} ${endPt.y}`,
      start: startPt,
      end: endPt,
      endTangent: { x: 0, y: -1 },
      startTangent: { x: -1, y: 0 },
      middle: cubicMiddle(startPt, cp1, cp2, endPt),
      bendAxis: null,
    };
  }
  const { from, to } = resolveAnchors(fromRect, toRect, fromAnchor, toAnchor);
  // Inset endpoints slightly along their normal so the line stops at the
  // rectangle border rather than buried under it.
  const fNorm = anchorNormal(from.side);
  const tNorm = anchorNormal(to.side);
  const start: Vec2 = {
    x: from.point.x + fNorm.x * ANCHOR_INSET,
    y: from.point.y + fNorm.y * ANCHOR_INSET,
  };
  const end: Vec2 = {
    x: to.point.x + tNorm.x * ANCHOR_INSET,
    y: to.point.y + tNorm.y * ANCHOR_INSET,
  };

  switch (routing) {
    case "straight":
      return routeStraight(start, end, tNorm, bend);
    case "curved":
      return routeCurved(start, end, fNorm, tNorm, bend);
    case "orthogonal":
    default:
      return routeOrthogonal(start, end, fNorm, tNorm, bend);
  }
}

/** Across a line from `a` to `b`: the way its bend moves it. */
function acrossChord(a: Vec2, b: Vec2): Vec2 {
  const along = unit({ x: b.x - a.x, y: b.y - a.y });
  return { x: -along.y, y: along.x };
}

/** Halfway along a cubic Bezier. */
function cubicMiddle(a: Vec2, c1: Vec2, c2: Vec2, b: Vec2): Vec2 {
  return {
    x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8,
    y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8,
  };
}

/** A straight line; bent, a bow through where its middle was dragged to. */
function routeStraight(a: Vec2, b: Vec2, bNorm: Vec2, bend: number): RoutedPath {
  const bendAxis = acrossChord(a, b);
  const middle = {
    x: (a.x + b.x) / 2 + bendAxis.x * bend,
    y: (a.y + b.y) / 2 + bendAxis.y * bend,
  };
  if (bend !== 0) {
    // A quadratic through `middle`, written as the cubic it is.
    const c = { x: 2 * middle.x - (a.x + b.x) / 2, y: 2 * middle.y - (a.y + b.y) / 2 };
    const c1 = { x: a.x + (2 / 3) * (c.x - a.x), y: a.y + (2 / 3) * (c.y - a.y) };
    const c2 = { x: b.x + (2 / 3) * (c.x - b.x), y: b.y + (2 / 3) * (c.y - b.y) };
    return {
      d: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`,
      start: a,
      end: b,
      endTangent: unit({ x: b.x - c.x, y: b.y - c.y }),
      startTangent: unit({ x: a.x - c.x, y: a.y - c.y }),
      middle,
      bendAxis,
    };
  }
  // Degenerate case: a ≈ b → fall back to the target's outward normal
  // (negated to point INTO the rect, the way an arrow would land).
  // Without this, unit() returns its default (1, 0) and the arrowhead
  // points right regardless of which side of the source the target sits.
  const raw = { x: b.x - a.x, y: b.y - a.y };
  const tangent = Math.hypot(raw.x, raw.y) < 1e-6 ? { x: -bNorm.x, y: -bNorm.y } : unit(raw);
  return {
    d: `M ${a.x} ${a.y} L ${b.x} ${b.y}`,
    start: a,
    end: b,
    endTangent: tangent,
    startTangent: { x: -tangent.x, y: -tangent.y },
    middle,
    bendAxis,
  };
}

function routeCurved(a: Vec2, b: Vec2, aNorm: Vec2, bNorm: Vec2, bend: number): RoutedPath {
  // Pull control points proportional to the chord length so very short
  // connectors don't bend awkwardly.
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  const pull = Math.max(40, Math.min(180, chord * 0.4));
  // Its middle moves by three quarters of what both control points do.
  const bendAxis = acrossChord(a, b);
  const push = (bend * 4) / 3;
  const c1: Vec2 = {
    x: a.x + aNorm.x * pull + bendAxis.x * push,
    y: a.y + aNorm.y * pull + bendAxis.y * push,
  };
  const c2: Vec2 = {
    x: b.x + bNorm.x * pull + bendAxis.x * push,
    y: b.y + bNorm.y * pull + bendAxis.y * push,
  };
  // For a quadratic/cubic Bezier the true end tangent is along
  // (end - last-control-point). When b ≈ c2 (very short connector with
  // a small pull) that vector is zero — fall back to -bNorm (pointing
  // into the target) so the arrowhead aligns with the target's facing
  // side regardless of how short the curve is.
  const tRaw = { x: b.x - c2.x, y: b.y - c2.y };
  const tangent = Math.hypot(tRaw.x, tRaw.y) < 1e-6 ? { x: -bNorm.x, y: -bNorm.y } : unit(tRaw);
  const sRaw = { x: a.x - c1.x, y: a.y - c1.y };
  return {
    d: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`,
    start: a,
    end: b,
    endTangent: tangent,
    startTangent: Math.hypot(sRaw.x, sRaw.y) < 1e-6 ? { x: -aNorm.x, y: -aNorm.y } : unit(sRaw),
    middle: cubicMiddle(a, c1, c2, b),
    bendAxis,
  };
}

/**
 * Orthogonal elbow router.
 *
 * Logic: if both anchors point horizontally (left/right) we route H→V→H;
 * if both vertically we route V→H→V; if mixed we use a single right-angle.
 * `bend` slides the middle leg of the first two from halfway.
 */
function routeOrthogonal(a: Vec2, b: Vec2, aNorm: Vec2, bNorm: Vec2, bend: number): RoutedPath {
  const aHorz = aNorm.x !== 0;
  const bHorz = bNorm.x !== 0;
  let mid: Vec2;
  let segments: Vec2[];
  let bendAxis: Vec2 | null = null;

  if (aHorz && bHorz) {
    // H-V-H: split the horizontal distance evenly.
    const midX = (a.x + b.x) / 2 + bend;
    bendAxis = { x: 1, y: 0 };
    segments = [
      { x: midX, y: a.y },
      { x: midX, y: b.y },
    ];
    mid = { x: midX, y: (a.y + b.y) / 2 };
  } else if (!aHorz && !bHorz) {
    // V-H-V.
    const midY = (a.y + b.y) / 2 + bend;
    bendAxis = { x: 0, y: 1 };
    segments = [
      { x: a.x, y: midY },
      { x: b.x, y: midY },
    ];
    mid = { x: (a.x + b.x) / 2, y: midY };
  } else if (aHorz) {
    // a horizontal, b vertical → single L: travel along x then y.
    segments = [{ x: b.x, y: a.y }];
    mid = segments[0];
  } else {
    // a vertical, b horizontal → travel along y then x.
    segments = [{ x: a.x, y: b.y }];
    mid = segments[0];
  }

  const pts = [a, ...segments, b];
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const last2 = pts.slice(-2);
  // If source and target overlap, two adjacent path points can coincide;
  // last2[1]-last2[0] is then (0,0) and unit() falls back to (1,0). Fall
  // back to the target's anti-normal so the arrowhead at least points
  // into the target rect rather than always pointing right.
  const tRaw = { x: last2[1].x - last2[0].x, y: last2[1].y - last2[0].y };
  const tangent = Math.hypot(tRaw.x, tRaw.y) < 1e-6 ? { x: -bNorm.x, y: -bNorm.y } : unit(tRaw);
  const sRaw = { x: a.x - pts[1].x, y: a.y - pts[1].y };
  return {
    d,
    start: a,
    end: b,
    endTangent: tangent,
    startTangent: Math.hypot(sRaw.x, sRaw.y) < 1e-6 ? { x: -aNorm.x, y: -aNorm.y } : unit(sRaw),
    middle: mid,
    bendAxis,
  };
}

function unit(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  return len === 0 ? { x: 1, y: 0 } : { x: v.x / len, y: v.y / len };
}

/**
 * Compute the arrowhead path (filled triangle) at point `tip` rotated to
 * match `tangent`. Result is an SVG `<polygon points="...">` value.
 */
export function arrowheadPoints(tip: Vec2, tangent: Vec2, size = 10): string {
  // Perpendicular vector for the base of the triangle.
  const px = -tangent.y;
  const py = tangent.x;
  const baseX = tip.x - tangent.x * size;
  const baseY = tip.y - tangent.y * size;
  const half = size * 0.5;
  const p1 = `${tip.x},${tip.y}`;
  const p2 = `${baseX + px * half},${baseY + py * half}`;
  const p3 = `${baseX - px * half},${baseY - py * half}`;
  return `${p1} ${p2} ${p3}`;
}
