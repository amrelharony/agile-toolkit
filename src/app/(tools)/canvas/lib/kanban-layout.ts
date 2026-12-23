import type { Vec2 } from "@/lib/geometry/bbox";
import type {
  WhiteboardCard,
  WhiteboardKanbanFrame,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";
import { isLiveChild } from "./live-board-ids";
import {
  KANBAN_CARD_GAP,
  KANBAN_FOOT_PX,
  KANBAN_HEADER_PX,
  columnIndexAt,
  columnLabel,
  columnWidth,
  inKanban,
  isPlainKanban,
  kanbanAt,
} from "./kanban-columns";
import { takesASpot } from "./next-sticky";

/**
 * How a plain kanban lays its cards out: stacked in their column from
 * under its name down, KANBAN_CARD_GAP apart, in the order they stand in.
 * It does so when this client puts a card in a column, takes one out, or
 * changes the columns, never to match a peer's edit, so two clients never
 * trade writes over it. A board from before stacking keeps its cards
 * where they were put until someone moves one.
 *
 * What it leaves where it is, and stacks past: a card that is locked,
 * turned or in a group, a sticky or a shape put in the column. A Sprint
 * board lays out its own cards (lib/live-boards).
 */

/** A change to one object, as the board's patch path takes them. */
export interface KanbanEntry {
  id: string;
  patch: Partial<WhiteboardObject>;
}

/** A column's first card starts this far under the kanban's top, world px. */
export const KANBAN_STACK_TOP = KANBAN_HEADER_PX + 4;
/** The narrowest a card is made to fit its column, world px. */
const MIN_CARD_W = 40;

const centreOf = (o: WhiteboardObject): Vec2 => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });
const byIdOf = (objects: readonly WhiteboardObject[]) => new Map(objects.map((o) => [o.id, o]));

/** A card the kanban may move: its own to lay out, and nobody has pinned it. */
function stacks(c: WhiteboardCard, byId: ReadonlyMap<string, WhiteboardObject>): boolean {
  return !c.locked && !c.rotation && !c.groupId && !isLiveChild(c, byId);
}

/** Every column's cards by where they stand, top to bottom. */
export function cardsByColumn(
  k: WhiteboardKanbanFrame,
  objects: readonly WhiteboardObject[]
): WhiteboardCard[][] {
  const out: WhiteboardCard[][] = k.columns.map(() => []);
  if (out.length === 0) return out;
  for (const o of objects) {
    if (o.type !== "card") continue;
    const c = centreOf(o);
    if (c.x < k.x || c.x > k.x + k.w || c.y < k.y || c.y > k.y + k.h) continue;
    out[columnIndexAt(k, c.x)].push(o);
  }
  for (const list of out) {
    list.sort((a, b) => centreOf(a).y - centreOf(b).y || a.x - b.x || a.z - b.z);
  }
  return out;
}

/** How many cards stand in each column. */
export function columnCounts(
  k: WhiteboardKanbanFrame,
  objects: readonly WhiteboardObject[]
): number[] {
  return cardsByColumn(k, objects).map((list) => list.length);
}

/**
 * The cards of columns `cols` (every one, left out) stacked, and the
 * kanban grown to hold them. A locked kanban doesn't grow: a column with
 * no room left in it stays as it is.
 */
export function stackEntries(
  k: WhiteboardKanbanFrame,
  objects: readonly WhiteboardObject[],
  cols?: ReadonlySet<number>
): KanbanEntry[] {
  if (!isPlainKanban(k) || k.rotation) return [];
  const byId = byIdOf(objects);
  const colW = columnWidth(k);
  const inner = Math.max(MIN_CARD_W, colW - 2 * KANBAN_CARD_GAP);
  const entries: KanbanEntry[] = [];
  let height = k.h;
  cardsByColumn(k, objects).forEach((cards, i) => {
    if (cols && !cols.has(i)) return;
    const mine = cards.filter((c) => stacks(c, byId));
    if (mine.length === 0) return;
    const left = k.x + i * colW;
    const moving = new Set(mine.map((c) => c.id));
    const pinned = objects
      .filter((o) => {
        if (moving.has(o.id) || o.id === k.id || !takesASpot(o)) return false;
        const c = centreOf(o);
        return c.x >= left && c.x < left + colW && inKanban(k, o);
      })
      .sort((a, b) => a.y - b.y);
    const placed: KanbanEntry[] = [];
    let y = k.y + KANBAN_STACK_TOP;
    for (const card of mine) {
      for (const p of pinned) {
        if (p.y < y + card.h + KANBAN_CARD_GAP && p.y + p.h + KANBAN_CARD_GAP > y) {
          y = p.y + p.h + KANBAN_CARD_GAP;
        }
      }
      const w = Math.min(card.w, inner);
      const x = left + (colW - w) / 2;
      if (x !== card.x || y !== card.y || w !== card.w) {
        placed.push({ id: card.id, patch: { x, y, w } });
      }
      y += card.h + KANBAN_CARD_GAP;
    }
    const needed = y - KANBAN_CARD_GAP + KANBAN_FOOT_PX - k.y;
    if (needed > k.h && k.locked) return;
    entries.push(...placed);
    height = Math.max(height, needed);
  });
  if (height > k.h) entries.push({ id: k.id, patch: { h: height } });
  return entries;
}

/** `objects` with `entries` made to them, as the board will have them (versions aside). */
export function withEntries(
  objects: readonly WhiteboardObject[],
  entries: readonly KanbanEntry[]
): WhiteboardObject[] {
  if (entries.length === 0) return [...objects];
  const patches = new Map<string, Partial<WhiteboardObject>>();
  for (const e of mergeEntries(entries)) patches.set(e.id, e.patch);
  return objects.map((o) => {
    const patch = patches.get(o.id);
    return patch ? ({ ...o, ...patch } as WhiteboardObject) : o;
  });
}

/** One entry an object: later patches over earlier ones. */
export function mergeEntries(...lists: readonly (readonly KanbanEntry[])[]): KanbanEntry[] {
  const out = new Map<string, Partial<WhiteboardObject>>();
  for (const list of lists) {
    for (const e of list) {
      out.set(e.id, { ...out.get(e.id), ...e.patch } as Partial<WhiteboardObject>);
    }
  }
  return Array.from(out, ([id, patch]) => ({ id, patch }));
}

/**
 * The columns each of `was` (cards as they were) stood in, by plain
 * kanban on `objects`: what a card moved or taken off the board left.
 */
function columnsLeft(
  was: readonly WhiteboardObject[],
  objects: readonly WhiteboardObject[]
): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const o of was) {
    if (o.type !== "card") continue;
    const c = centreOf(o);
    const k = kanbanAt(objects, c, { plainOnly: true });
    if (!k || k.columns.length === 0) continue;
    const cols = out.get(k.id) ?? new Set<number>();
    cols.add(columnIndexAt(k, c.x));
    out.set(k.id, cols);
  }
  return out;
}

/**
 * Every plain kanban column a card of `cards` stands in on `objects`, or
 * stood in as one of `was`, stacked again: what closes up behind a card
 * that has gone and makes room for one that came. `objects` is the board
 * with the change made; a kanban in `still` (dragged with its cards) is
 * left as it is.
 */
export function restackEntries(
  objects: readonly WhiteboardObject[],
  {
    cards = [],
    was = [],
    still,
  }: {
    cards?: readonly WhiteboardObject[];
    was?: readonly WhiteboardObject[];
    still?: ReadonlySet<string>;
  }
): KanbanEntry[] {
  const touched = columnsLeft([...cards, ...was], objects);
  const out: KanbanEntry[] = [];
  for (const [id, cols] of Array.from(touched.entries())) {
    if (still?.has(id)) continue;
    const k = objects.find((o) => o.id === id);
    if (k?.type === "kanban") out.push(...stackEntries(k, objects, cols));
  }
  return out;
}

/** A kanban moved over what it holds: everything in its box, but for what's locked. */
export function kanbanCarry(
  k: WhiteboardObject | null | undefined,
  objects: readonly WhiteboardObject[]
): WhiteboardObject[] {
  if (!k || k.type !== "kanban" || !isPlainKanban(k) || k.rotation) return [];
  const byId = byIdOf(objects);
  return objects.filter((o) => {
    if (o.locked || o.type === "frame" || o.type === "kanban" || o.type === "connector") {
      return false;
    }
    if (isLiveChild(o, byId)) return false;
    const c = centreOf(o);
    return c.x >= k.x && c.x <= k.x + k.w && c.y >= k.y && c.y <= k.y + k.h;
  });
}

/**
 * Kanban `before` changed to `after` (its box, or its columns): each card
 * goes with its column, found by the column's key, and is stacked in it.
 * A card whose column has gone joins the one nearest where it was, with
 * that column's status. The entries are the cards' (and the kanban's
 * height, when it grows): the change itself is the caller's.
 */
export function relayoutEntries(
  before: WhiteboardKanbanFrame,
  after: WhiteboardKanbanFrame,
  objects: readonly WhiteboardObject[]
): KanbanEntry[] {
  const n = after.columns.length;
  if (!isPlainKanban(after) || after.rotation || n === 0) return [];
  const byId = byIdOf(objects);
  const colW = columnWidth(after);
  const moves: KanbanEntry[] = [];
  cardsByColumn(before, objects).forEach((cards, i) => {
    const key = before.columns[i];
    const same = after.columns.indexOf(key);
    const col = same >= 0 ? same : Math.min(i, n - 1);
    for (const card of cards) {
      if (!stacks(card, byId)) continue;
      const patch: Partial<WhiteboardCard> = {
        x: after.x + (col + 0.5) * colW - card.w / 2,
        // Within the box whatever became of it, in the order they stood.
        y: Math.min(
          after.y + after.h - card.h / 2 - 1,
          Math.max(after.y + 1 - card.h / 2, card.y - before.y + after.y)
        ),
      };
      if (same < 0) patch.status = after.columns[col];
      moves.push({ id: card.id, patch: patch as Partial<WhiteboardObject> });
    }
  });
  if (moves.length === 0) return [];
  const moved = withEntries(
    objects.map((o) => (o.id === after.id ? after : o)),
    moves
  );
  return mergeEntries(moves, stackEntries(after, moved)).filter((e) => changes(byId.get(e.id), e));
}

/** Whether `entry` changes anything on `o` (the kanban's own height always does). */
function changes(o: WhiteboardObject | undefined, entry: KanbanEntry): boolean {
  if (!o || o.type === "kanban") return true;
  const now = o as unknown as Record<string, unknown>;
  return Object.entries(entry.patch).some(([key, value]) => now[key] !== value);
}

/**
 * Card `card` given status `status` in its Details or on its bar: moved
 * to the foot of that column of the plain kanban it stands in, the column
 * it left closed up. Empty when it stands in none, or that kanban has no
 * such column.
 */
export function statusMoveEntries(
  card: WhiteboardCard,
  status: string | undefined,
  objects: readonly WhiteboardObject[]
): KanbanEntry[] {
  const k = kanbanAt(objects, centreOf(card), { plainOnly: true });
  if (!k || status === undefined || !stacks(card, byIdOf(objects))) return [];
  const to = k.columns.indexOf(status);
  const from = columnIndexAt(k, centreOf(card).x);
  if (to < 0 || to === from) return [];
  const colW = columnWidth(k);
  const last = cardsByColumn(k, objects)[to].pop();
  // Its centre just inside the foot: under every card there, whatever its height.
  const cy = Math.min(k.y + k.h - 1, last ? last.y + last.h : k.y + KANBAN_STACK_TOP);
  const at: Partial<WhiteboardCard> = {
    x: k.x + (to + 0.5) * colW - card.w / 2,
    y: Math.max(cy, last ? centreOf(last).y + 1 : cy) - card.h / 2,
    status,
    frameId: k.id,
  };
  const move: KanbanEntry[] = [{ id: card.id, patch: at as Partial<WhiteboardObject> }];
  return mergeEntries(move, stackEntries(k, withEntries(objects, move), new Set([from, to])));
}

/** Most cards a column's limit can be set to. */
export const COLUMN_LIMIT_MAX = 99;

/** Column `i`'s limit on cards in progress, or null with none. */
export function columnLimit(k: WhiteboardKanbanFrame, i: number): number | null {
  const key = k.columns[i];
  if (key === undefined || !k.limits || !Object.prototype.hasOwnProperty.call(k.limits, key)) {
    return null;
  }
  const n = k.limits[key];
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Column `i` limited to `limit` cards (null: no limit), or null when that's what it has. */
export function limitPatch(
  k: WhiteboardKanbanFrame,
  i: number,
  limit: number | null
): Partial<WhiteboardKanbanFrame> | null {
  const key = k.columns[i];
  if (key === undefined) return null;
  const next = limit === null ? null : Math.min(COLUMN_LIMIT_MAX, Math.max(1, Math.round(limit)));
  if (next === columnLimit(k, i)) return null;
  const limits: Record<string, number> = {};
  k.columns.forEach((c, j) => {
    const n = j === i ? next : columnLimit(k, j);
    if (n !== null) limits[c] = n;
  });
  return { limits: Object.keys(limits).length > 0 ? limits : undefined };
}

/**
 * What the board says once cards came into columns that then hold more
 * than their limit ("Doing is over its limit: 4 of 3"), or null. A limit
 * is the team's own agreement: it tells, it never stops a card.
 */
export function overLimitNote(
  objects: readonly WhiteboardObject[],
  came: readonly WhiteboardObject[]
): string | null {
  for (const [id, cols] of Array.from(columnsLeft(came, objects).entries())) {
    const k = objects.find((o) => o.id === id);
    if (k?.type !== "kanban") continue;
    const counts = columnCounts(k, objects);
    for (const i of Array.from(cols)) {
      const limit = columnLimit(k, i);
      if (limit !== null && counts[i] > limit) {
        return `${columnLabel(k, i)} is over its limit: ${counts[i]} of ${limit}`;
      }
    }
  }
  return null;
}

/** `entries` as the objects they make of `objects`, each a version on. */
export function asUpdates(
  objects: readonly WhiteboardObject[],
  entries: readonly KanbanEntry[],
  now = new Date().toISOString()
): WhiteboardObject[] {
  if (entries.length === 0) return [];
  const byId = byIdOf(objects);
  return mergeEntries(entries).flatMap(({ id, patch }) => {
    const o = byId.get(id);
    return o
      ? [{ ...o, ...patch, version: o.version + 1, updatedAt: now } as WhiteboardObject]
      : [];
  });
}

/**
 * New object `made` as it joins `board`: itself, and when it's a card in a
 * plain kanban's column, stacked there with what its coming moves. The new
 * object is first.
 */
export function settledNew(
  made: WhiteboardObject,
  board: readonly WhiteboardObject[]
): WhiteboardObject[] {
  if (made.type !== "card") return [made];
  const entries = restackEntries([...board, made], { cards: [made] });
  const own = entries.find((e) => e.id === made.id);
  return [
    own ? ({ ...made, ...own.patch } as WhiteboardObject) : made,
    ...asUpdates(
      board,
      entries.filter((e) => e.id !== made.id)
    ),
  ];
}

/**
 * What a resize leaves to settle on `objects` (the board after it), from
 * the boxes it began with: a kanban's cards go with their columns, and a
 * resized card's column makes room for it.
 */
export function settledAfterResize(
  objects: readonly WhiteboardObject[],
  began: Readonly<Record<string, { x: number; y: number; w: number; h: number }>>
): WhiteboardObject[] {
  const resized = objects.filter((o) => began[o.id]);
  const entries: KanbanEntry[] = [];
  for (const o of resized) {
    if (o.type === "kanban") entries.push(...relayoutEntries({ ...o, ...began[o.id] }, o, objects));
  }
  const cards = resized.filter((o) => o.type === "card");
  if (cards.length > 0) {
    const still = new Set(resized.map((o) => o.id));
    entries.push(...restackEntries(withEntries(objects, entries), { cards, still }));
  }
  return asUpdates(objects, entries);
}
