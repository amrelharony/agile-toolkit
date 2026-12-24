/**
 * The ends of a line or an arrow that stick to what they were dropped on.
 *
 * A connector joins two objects and is routed between them; a line goes
 * from one point to another, and those can be on an object: it keeps where
 * on it (`fromAt`, `toAt`, across and down its box before its turn), and
 * goes there again whenever that object moves, grows or turns. The line's
 * own place stays the truth, so an older client draws it where it is.
 *
 *  - An end pulled or drawn onto an object sticks where it lands, or to
 *    the middle of a side it is near (stickAt). Ctrl or Cmd held, it
 *    doesn't.
 *  - Every write to the board goes through withStuckEnds, which adds the
 *    lines stuck to what moved, in the same write and so the same undo
 *    step.
 *  - A line moved by itself comes unstuck from what stayed.
 */

import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import { normalizedRect } from "@/lib/geometry/bbox";
import type { WhiteboardLine, WhiteboardObject } from "@/lib/stores/workspace-types";
import { endFields, isLine, stuckEnd, type Spot, type StuckEnd } from "@/lib/whiteboard/stuck-line";
import { toLocalPoint } from "./board-hit-test";
import { drawnTurn } from "./turn";
import { lineEndAt } from "./line-ends";

/** How far outside an object an end still sticks to it, and how near the middle of a side pulls it there (screen px). */
export const STICK_PX = 10;

const HOLDS: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "sticky",
  "rect",
  "ellipse",
  "diamond",
  "triangle",
  "text",
  "image",
  "embed",
  "card",
  "timer",
  "voting",
  "table",
  "mindMapNode",
  "diagramShape",
]);

/** The middle of a side. */
export const sideSpot: Record<"top" | "right" | "bottom" | "left", Spot> = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5],
};

/** Whether a line's end can stick to `o`. */
export const holdsEnds = (o: WhiteboardObject) => HOLDS.has(o.type);

/** Where `spot` on `host` is on the board. */
export function spotPoint(host: WhiteboardObject, [u, v]: Spot): Vec2 {
  const r = normalizedRect(host);
  const dx = (u - 0.5) * r.w;
  const dy = (v - 0.5) * r.h;
  const rad = (drawnTurn(host) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: r.x + r.w / 2 + dx * cos - dy * sin,
    y: r.y + r.h / 2 + dx * sin + dy * cos,
  };
}

const SLANTED: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "ellipse",
  "diamond",
  "triangle",
]);

const SIDE_MIDDLES: readonly Spot[] = Object.values(sideSpot);

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * What an end put down at `at` sticks to, and where: the topmost object
 * there that holds one, `reach` board px round it included; null on bare
 * board. In reach of a side's middle it goes to that, and of a side, onto
 * it.
 */
export function stickAt(
  objects: readonly WhiteboardObject[],
  at: Vec2,
  reach: number
): (StuckEnd & { point: Vec2 }) | null {
  let host: WhiteboardObject | null = null;
  let on: Vec2 = at;
  for (const o of objects) {
    if (!holdsEnds(o) || (host && o.z < host.z)) continue;
    const p = toLocalPoint(o, at);
    const { w, h } = normalizedRect(o);
    if (w <= 0 || h <= 0) continue;
    if (p.x < -reach || p.y < -reach || p.x > w + reach || p.y > h + reach) continue;
    host = o;
    on = p;
  }
  if (!host) return null;
  const { w, h } = normalizedRect(host);
  // A small object keeps an inside to be put on. A round or a slanted
  // outline isn't the box's sides: only its middles pull.
  const near = (size: number) => (SLANTED.has(host.type) ? 0 : Math.min(reach, size / 4));
  const middle = SIDE_MIDDLES.find(
    ([u, v]) => Math.hypot(on.x - u * w, on.y - v * h) <= Math.max(reach, 1)
  );
  const onto = (n: number, size: number) =>
    n <= near(size) ? 0 : n >= size - near(size) ? 1 : clamp01(n / size);
  const spot: Spot = middle ? [...middle] : [onto(on.x, w), onto(on.y, h)];
  return { id: host.id, at: spot, point: spotPoint(host, spot) };
}

/**
 * stickAt for a line's end whose other end is on `other`: on that same
 * object it stays where it is put, or a line drawn out of an object would
 * first cling to its side.
 */
export function stickEndAt(
  objects: readonly WhiteboardObject[],
  at: Vec2,
  reach: number,
  other: StuckEnd | null
): (StuckEnd & { point: Vec2 }) | null {
  const hit = stickAt(objects, at, reach);
  return hit && hit.id === other?.id ? stickAt(objects, at, 0) : hit;
}

/** Ends this near to where they'd be stuck are there (board px): rounding, not a move. */
const SAME_PX = 0.5;

const apart = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y) > SAME_PX;

const between = (start: Vec2, end: Vec2): Rect => ({
  x: start.x,
  y: start.y,
  w: end.x - start.x,
  h: end.y - start.y,
});

/**
 * `updates` with the lines they pull along: every line of `board` stuck to
 * something in them, its end where that is now. A line in them that moved
 * keeps what moved with it and comes unstuck from the rest. The same array
 * when no line is touched.
 */
export function withStuckEnds(
  updates: WhiteboardObject[],
  board: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const stuck = board.filter(
    (o): o is WhiteboardLine => isLine(o) && (!!stuckEnd(o, "start") || !!stuckEnd(o, "end"))
  );
  const own = updates.some((o) => isLine(o) && (!!o.fromId || !!o.toId));
  if (stuck.length === 0 && !own) return updates;

  const written = new Map(updates.map((o) => [o.id, o]));
  let byId: Map<string, WhiteboardObject> | null = null;
  const live = (id: string) => {
    if (written.has(id)) return written.get(id);
    byId ??= new Map(board.map((o) => [o.id, o]));
    return byId.get(id);
  };

  /** `line` with its stuck ends where their objects are; `loose`: an end that isn't there comes unstuck. */
  const settled = (line: WhiteboardLine, loose: boolean): WhiteboardLine => {
    const at = { start: lineEndAt(line, "start"), end: lineEndAt(line, "end") };
    let fields: Partial<WhiteboardLine> = {};
    let moved = false;
    for (const end of ["start", "end"] as const) {
      const s = stuckEnd(line, end);
      if (!s) continue;
      const host = live(s.id);
      const to = host && spotPoint(host, s.at);
      if (to && !apart(to, at[end])) continue;
      if (loose) fields = { ...fields, ...endFields(end, null) };
      else if (to) {
        at[end] = to;
        moved = true;
      }
    }
    return { ...line, ...fields, ...(moved ? between(at.start, at.end) : {}) };
  };

  const out = updates.map((o) => {
    if (!isLine(o) || (!o.fromId && !o.toId)) return o;
    // Moved together with one of them: held by both, as a connector is.
    const carried = [o.fromId, o.toId].some((id) => id !== undefined && written.has(id));
    return settled(o, !carried);
  });
  const now = new Date().toISOString();
  for (const line of stuck) {
    if (written.has(line.id)) continue;
    if (![line.fromId, line.toId].some((id) => id !== undefined && written.has(id))) continue;
    const next = settled(line, false);
    if (next.x === line.x && next.y === line.y && next.w === line.w && next.h === line.h) continue;
    out.push({ ...next, version: line.version + 1, updatedAt: now });
  }
  return out;
}
