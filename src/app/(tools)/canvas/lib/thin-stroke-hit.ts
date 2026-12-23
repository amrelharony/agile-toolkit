/**
 * Thin strokes under a pointer: connectors, lines, arrows and Pen strokes.
 *
 * Drawn 1 to 3 px wide, they are a pixel target. Each has an invisible hit
 * stroke along its line, THIN_HIT_MIN wide for a mouse, and on a coarse
 * pointer THIN_HIT_PX on screen when that's wider (thinHitWidth). That is
 * CSS (THIN_HIT_CLASS), set by the board's zoom (BOARD_ZOOM_VAR on the
 * world layer), so a pinch re-renders no object. The line's or stroke's box
 * takes no presses: one beside a diagonal arrow, or on a sticky inside a
 * circle drawn round it, isn't the arrow's or the circle's.
 *
 * And when a finger's tap lands on no object at all, the thin stroke
 * nearest to it within THIN_PICK_PX on screen is picked
 * (nearestThinStroke), so a near miss still selects it.
 */

import type { CSSProperties } from "react";
import type { Vec2 } from "@/lib/geometry/bbox";
import { routeConnector } from "@/lib/geometry/path-routing";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/** A thin stroke's hit width on a coarse pointer, at least (screen px). */
export const THIN_HIT_PX = 24;
/** And with a mouse, at least (world px). */
const THIN_HIT_MIN = 12;
/** How near to a thin stroke a finger's missed tap still picks it (screen px). */
export const THIN_PICK_PX = 12;

/** The board's zoom, as a CSS number on its world layer. */
export const BOARD_ZOOM_VAR = "--board-zoom";
/** A thin stroke's own hit width (world px), for THIN_HIT_CLASS. */
export const THIN_HIT_WIDTH_VAR = "--thin-hit-w";

/** Strokes with no area of their own: a finger needs their hit stroke. */
export const isThinStroke = (o: WhiteboardObject) =>
  o.type === "connector" || o.type === "line" || o.type === "arrow" || o.type === "freehand";

/**
 * A thin stroke's hit width on a coarse pointer, in world px: its own
 * (`existing`) or THIN_HIT_PX on screen at `zoom`, whichever is wider.
 * What THIN_HIT_CLASS works out in CSS.
 */
export function thinHitWidth(existing: number, zoom: number): number {
  const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  return Math.max(existing, THIN_HIT_PX / z);
}

/**
 * A hit stroke's width on a coarse pointer: thinHitWidth, in CSS (its own
 * width comes in THIN_HIT_WIDTH_VAR, thinHitStyle; the 24 is THIN_HIT_PX).
 * The CSS stroke-width wins over the element's stroke-width attribute,
 * which a fine pointer keeps.
 */
export const THIN_HIT_WIDTH_CLASS =
  "pointer-coarse:[stroke-width:max(var(--thin-hit-w),calc(24px/var(--board-zoom,1)))]";

/** The hit stroke a line, an arrow or a Pen stroke adds: presses along its line. */
export const THIN_HIT_CLASS = `[pointer-events:stroke] ${THIN_HIT_WIDTH_CLASS}`;

/** A thin stroke's box: presses go to its hit stroke only. */
export const THIN_BOX_CLASS = "pointer-events-none";

/** The hit stroke's own width for a line drawn `strokeWidth` wide (world px). */
export const thinHitOwnWidth = (strokeWidth: number) => Math.max(THIN_HIT_MIN, strokeWidth);

/** The hit stroke's own width (world px), for THIN_HIT_CLASS. */
export function thinHitStyle(existing: number): CSSProperties {
  return { [THIN_HIT_WIDTH_VAR]: `${existing}px` } as CSSProperties;
}

/** A connector's routed path as points (its curves flattened). */
export function pathPoints(d: string, curveSteps = 12): Vec2[] {
  const tokens = d.match(/[MLC]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  const out: Vec2[] = [];
  let cmd = "";
  let i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/^[MLC]$/i.test(tokens[i])) cmd = tokens[i++].toUpperCase();
    if (cmd === "M" || cmd === "L") {
      out.push({ x: num(), y: num() });
    } else if (cmd === "C") {
      const p0 = out[out.length - 1] ?? { x: 0, y: 0 };
      const c1 = { x: num(), y: num() };
      const c2 = { x: num(), y: num() };
      const p3 = { x: num(), y: num() };
      for (let s = 1; s <= curveSteps; s++) {
        const t = s / curveSteps;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const e = t * t * t;
        out.push({
          x: a * p0.x + b * c1.x + c * c2.x + e * p3.x,
          y: a * p0.y + b * c1.y + c * c2.y + e * p3.y,
        });
      }
    } else {
      // Nothing this path uses: skip the token.
      i++;
    }
  }
  return out;
}

/** How far `p` is from the segment a-b. */
function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** How far `p` is from a polyline (a single point counts as one). */
function polylineDistance(p: Vec2, pts: readonly Vec2[]): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++)
    best = Math.min(best, segmentDistance(p, pts[i - 1], pts[i]));
  return best;
}

/** The line a thin stroke draws, in world px; null for anything else. */
function strokeLine(
  o: WhiteboardObject,
  byId: ReadonlyMap<string, WhiteboardObject>
): Vec2[] | null {
  if (o.type === "line" || o.type === "arrow") {
    return [
      { x: o.x, y: o.y },
      { x: o.x + o.w, y: o.y + o.h },
    ];
  }
  if (o.type === "freehand") {
    const pts: Vec2[] = [];
    for (let i = 0; i + 1 < o.points.length; i += 2)
      pts.push({ x: o.points[i], y: o.points[i + 1] });
    return pts;
  }
  if (o.type === "connector") {
    const from = byId.get(o.fromId);
    const to = byId.get(o.toId);
    if (!from || !to) return null;
    const path = routeConnector(
      { x: from.x, y: from.y, w: from.w, h: from.h },
      { x: to.x, y: to.y, w: to.w, h: to.h },
      o.routing,
      o.fromAnchor,
      o.toAnchor,
      o.bend
    );
    return pathPoints(path.d);
  }
  return null;
}

/**
 * The thin stroke whose edge is nearest to `world` and within
 * THIN_PICK_PX on screen at `zoom` (its own half width counts as on it),
 * or null. The topmost wins a tie. Locked strokes are picked too, as a
 * press on one selects it.
 */
export function nearestThinStroke(
  objects: readonly WhiteboardObject[],
  world: Vec2,
  zoom: number
): WhiteboardObject | null {
  const z = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  const reach = THIN_PICK_PX / z;
  let byId: Map<string, WhiteboardObject> | null = null;
  let best: { o: WhiteboardObject; gap: number } | null = null;
  for (const o of objects) {
    if (!isThinStroke(o)) continue;
    if (o.type === "connector" && !byId) byId = new Map(objects.map((x) => [x.id, x]));
    const line = strokeLine(o, byId ?? new Map());
    if (!line) continue;
    const half = ("strokeWidth" in o && typeof o.strokeWidth === "number" ? o.strokeWidth : 0) / 2;
    const gap = Math.max(0, polylineDistance(world, line) - half);
    if (gap > reach) continue;
    if (!best || gap < best.gap || (gap === best.gap && o.z >= best.o.z)) best = { o, gap };
  }
  return best?.o ?? null;
}
