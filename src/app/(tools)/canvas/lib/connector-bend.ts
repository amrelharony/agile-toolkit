import type { Vec2 } from "@/lib/geometry/bbox";
import { routeConnector, type RoutedPath } from "@/lib/geometry/path-routing";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";

/** This near to where the routing puts it, in screen px, a dragged bend goes back there. */
export const BEND_SNAP_PX = 6;
/** The furthest a bend goes, in board px (the validator's limit too). */
export const MAX_BEND = 10_000;

/** A connector's path as the board has it, or null when an end is gone. */
export function connectorPath(
  c: WhiteboardConnector,
  byId: ReadonlyMap<string, WhiteboardObject>
): RoutedPath | null {
  const from = byId.get(c.fromId);
  const to = byId.get(c.toId);
  if (!from || !to) return null;
  return routeConnector(from, to, c.routing, c.fromAnchor, c.toAnchor, c.bend);
}

/**
 * The bend after its middle is dragged by `by`, from a bend of `from`: only
 * the way along `axis` counts. `snap` board px round the routing's own
 * place is that place.
 */
export function bentBy(from: number, axis: Vec2, by: Vec2, snap = 0): number {
  const to = from + by.x * axis.x + by.y * axis.y;
  if (Math.abs(to) <= snap) return 0;
  return Math.max(-MAX_BEND, Math.min(MAX_BEND, Math.round(to)));
}

/** The pointer over the handle: which way it goes. */
export function bendCursor(axis: Vec2): string {
  if (Math.abs(axis.x) > 0.9) return "ew-resize";
  if (Math.abs(axis.y) > 0.9) return "ns-resize";
  return "move";
}

/** `c` with that bend; none is stored for none. */
export function withBend(c: WhiteboardConnector, bend: number): WhiteboardConnector {
  return { ...c, bend: bend === 0 ? undefined : bend };
}
