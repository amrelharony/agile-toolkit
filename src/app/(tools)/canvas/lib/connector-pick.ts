/**
 * What a connector can join, and the connector the Connector tool makes.
 * Shared by the mouse's two clicks (use-object-interactions), a finger's
 * or pen's drag and taps (the pointer machine) and Reconnect.
 */

import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardConnector, WhiteboardObject } from "@/lib/stores/workspace-types";
import { hitsObject } from "./board-hit-test";
import { makeConnector } from "./create-object";

/**
 * The kinds a connector can end on. Phase 25+ added card, kanban, timer,
 * voting, table, mindMapNode and diagramShape: without those here, the
 * connector tool silently no-ops on one of them (no cursor change, no
 * toast, just a dead click). Keep in sync with WhiteboardObjectKind.
 */
export const CONNECTOR_ENDPOINT_TYPES: ReadonlySet<WhiteboardObject["type"]> = new Set<
  WhiteboardObject["type"]
>([
  "sticky",
  "rect",
  "ellipse",
  "diamond",
  "triangle",
  "frame",
  "image",
  "card",
  "kanban",
  "timer",
  "voting",
  "table",
  "mindMapNode",
  "diagramShape",
]);

/** Whether a connector can end on `o`. */
export const isConnectable = (o: WhiteboardObject | undefined | null): o is WhiteboardObject =>
  !!o && CONNECTOR_ENDPOINT_TYPES.has(o.type);

/**
 * The object a connector dragged to `world` ends on: the topmost one a
 * connector can end on (a frame's body counts), or null.
 */
export function connectorTargetAt(
  objects: readonly WhiteboardObject[],
  world: Vec2
): WhiteboardObject | null {
  let top: WhiteboardObject | null = null;
  for (const o of objects) {
    if (!isConnectable(o) || !hitsObject(o, world)) continue;
    if (top === null || o.z >= top.z) top = o;
  }
  return top;
}

/**
 * The connector the Connector tool makes from `fromId` to `toId`, with no
 * maker: lib/create-object's makeConnector, for a caller (a test's
 * fixture) with an id and z of its own. The tool itself stamps its maker.
 */
export function newConnector(p: {
  id: string;
  boardId: string;
  fromId: string;
  toId: string;
  z: number;
  now?: string;
}): WhiteboardConnector {
  return makeConnector(
    { id: p.id, boardId: p.boardId, z: p.z, now: p.now },
    { fromId: p.fromId, toId: p.toId }
  );
}

/**
 * Whether `targetId` can become the `end` of `connector`: an object a
 * connector ends on, not the connector itself, and not the object its
 * other end is on already (a loop is made with the tool, not here).
 */
export function canReconnectTo(
  connector: WhiteboardObject | undefined,
  end: "from" | "to",
  target: WhiteboardObject | undefined
): boolean {
  if (!connector || connector.type !== "connector" || !isConnectable(target)) return false;
  const other = end === "from" ? connector.toId : connector.fromId;
  return target.id !== other && target.id !== connector.id;
}
