import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type {
  WhiteboardCard,
  WhiteboardKanbanFrame,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";
import { MAX_SHORT_LEN } from "@/lib/whiteboard/object-validator";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { isSprintBoard } from "./live-board-ids";
import { CARD_DEFAULT } from "./create-object";
import { TOUCH_HIT_PX } from "./touch-hit";

/**
 * A plain kanban's columns: which one a point or a card is in, where its
 * "+ Add card" puts the next card, and its columns renamed, added and
 * taken away. A card is in a column by its `status` (the column's key)
 * and its `frameId` (the kanban's id), and stacked there when someone
 * moves it (lib/kanban-layout). A Sprint board's columns are its sprint's
 * (lib/live-boards): it keeps its own flow, and none of this changes it.
 */

/** The band of column names along a kanban's top, world px: a double-click there renames that column. */
export const KANBAN_HEADER_PX = 28;
/** The room at a column's foot for its "+ Add card", world px. */
export const KANBAN_FOOT_PX = 40;
/** The gap between cards stacked in a column, and around them, world px. */
export const KANBAN_CARD_GAP = 12;
/** A card made by "+ Add card": as wide as the column allows, up to a card's own width. */
export const KANBAN_CARD_H = 88;
/** Most columns a kanban saves (the validator's cap). */
export const KANBAN_MAX_COLUMNS = 20;

/**
 * A kanban of the board's own, not a Sprint board: its name, columns and
 * cards are edited here. (Not a type guard: a Sprint board is a kanban too.)
 */
export function isPlainKanban(o: WhiteboardObject | null | undefined): boolean {
  return !!o && o.type === "kanban" && !isSprintBoard(o);
}

/** One column's width. */
export function columnWidth(k: WhiteboardKanbanFrame): number {
  return k.w / Math.max(1, k.columns.length);
}

/** The column under world x (the nearest end one past either side). */
export function columnIndexAt(k: WhiteboardKanbanFrame, x: number): number {
  const n = k.columns.length;
  return Math.min(n - 1, Math.max(0, Math.floor((x - k.x) / columnWidth(k))));
}

/** A column's name as the board shows it. */
export function columnLabel(k: WhiteboardKanbanFrame, i: number): string {
  return (k.columnLabels?.[i] ?? k.columns[i] ?? "").replace(/_/g, " ");
}

/**
 * What a card's tag says for its status: the name of its column as the
 * header reads, on the kanban it stands in (a Jira import's card has no
 * frameId, and the bar's Column chip goes by the same), or, out of its box
 * mid-drag, the one its frameId names; else the key as words. The key
 * itself never changes: it is made from the first name, and "column" for
 * one in Arabic.
 */
export function cardStatusLabel(
  card: WhiteboardCard,
  objects: readonly WhiteboardObject[]
): string | undefined {
  const key = card.status;
  if (!key) return undefined;
  const own = objects.find((o) => o.id === card.frameId);
  for (const k of [kanbanAt(objects, centreOf(card)), own]) {
    const i = k?.type === "kanban" ? k.columns.indexOf(key) : -1;
    if (k?.type === "kanban" && i >= 0 && columnLabel(k, i)) return columnLabel(k, i);
  }
  return key.replace(/_/g, " ");
}

/**
 * The topmost kanban whose box holds `at`, or null. With `plainOnly`
 * Sprint boards are left out. A kanban is always drawn straight, whatever
 * angle it has saved (lib/turn), so its box is what's drawn.
 */
export function kanbanAt(
  objects: readonly WhiteboardObject[],
  at: Vec2,
  opts: { plainOnly?: boolean } = {}
): WhiteboardKanbanFrame | null {
  let top: WhiteboardKanbanFrame | null = null;
  for (const o of objects) {
    if (o.type !== "kanban") continue;
    if (opts.plainOnly && !isPlainKanban(o)) continue;
    if (at.x < o.x || at.x > o.x + o.w || at.y < o.y || at.y > o.y + o.h) continue;
    if (top === null || o.z > top.z) top = o;
  }
  return top;
}

/**
 * The column a new card made at `rect` joins: the plain kanban and column
 * its centre falls in, as a drop there would put it. Null outside any.
 */
export function kanbanColumnFor(
  rect: Rect,
  objects: readonly WhiteboardObject[]
): { status: string; frameId: string } | null {
  const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const k = kanbanAt(objects, centre, { plainOnly: true });
  if (!k || k.columns.length === 0) return null;
  return { status: k.columns[columnIndexAt(k, centre.x)], frameId: k.id };
}

/** A new card with the column it's made in, or as it was outside any. */
export function withKanbanColumn<T extends WhiteboardObject>(
  card: T,
  objects: readonly WhiteboardObject[]
): T {
  if (card.type !== "card") return card;
  const column = kanbanColumnFor(card, objects);
  return column ? { ...card, ...column } : card;
}

/**
 * What a double-click or double-tap at `at` on kanban `k` edits: a
 * column's name in its band of names, else the kanban's. At `zoom` the
 * band is as tall as a finger's grip on it (KANBAN_HEADER_HIT_CLASS).
 */
export function kanbanPartAt(k: WhiteboardKanbanFrame, at: Vec2, zoom = 1): "name" | number {
  const band = Math.min(k.h / 2, Math.max(KANBAN_HEADER_PX, TOUCH_HIT_PX / Math.max(zoom, 0.01)));
  const y = at.y - k.y;
  const x = at.x - k.x;
  if (k.columns.length === 0 || y < 0 || y >= band || x < 0 || x > k.w) return "name";
  return columnIndexAt(k, at.x);
}

/** The cards whose centre is in column `col` of `k`. */
function cardsInColumn(
  k: WhiteboardKanbanFrame,
  col: number,
  objects: readonly WhiteboardObject[]
): WhiteboardCard[] {
  const w = columnWidth(k);
  const left = k.x + col * w;
  return objects.filter((o): o is WhiteboardCard => {
    if (o.type !== "card") return false;
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    return cx >= left && cx < left + w && cy >= k.y && cy <= k.y + k.h;
  });
}

/**
 * Where "+ Add card" puts column `col`'s next card: under the column's
 * lowest card (or under its name, the first), as wide as the column
 * allows. `growTo` is the kanban's new height when the card would reach
 * its foot (the "+ Add card" row), or null. A locked kanban never grows:
 * with no room left above its foot, null (no slot), so no card lands
 * over its "+ Add card" or past its edge, where the next would be made
 * on top of it.
 */
export function kanbanCardSlot(
  k: WhiteboardKanbanFrame,
  col: number,
  objects: readonly WhiteboardObject[]
): { rect: Rect; growTo: number | null } | null {
  const colW = columnWidth(k);
  const w = Math.max(40, Math.min(CARD_DEFAULT.w, colW - 2 * KANBAN_CARD_GAP));
  const cards = cardsInColumn(k, col, objects);
  const lowest = cards.reduce((max, c) => Math.max(max, c.y + c.h), -Infinity);
  const y = cards.length > 0 ? lowest + KANBAN_CARD_GAP : k.y + KANBAN_HEADER_PX + 4;
  const rect = { x: k.x + col * colW + (colW - w) / 2, y, w, h: KANBAN_CARD_H };
  const needed = rect.y + rect.h + KANBAN_FOOT_PX - k.y;
  if (needed <= k.h) return { rect, growTo: null };
  return k.locked ? null : { rect, growTo: needed };
}

/** Every column's name, written out (the keys' own where none was given). */
function labelsOf(k: WhiteboardKanbanFrame): string[] {
  return k.columns.map((_, i) => columnLabel(k, i));
}

/** A column name as saved: trimmed, and no longer than the validator takes. */
export function cleanColumnName(name: string): string {
  return name.trim().slice(0, MAX_SHORT_LEN);
}

/** Column `i` renamed, or null when the name is blank or the same. */
export function renameColumnPatch(
  k: WhiteboardKanbanFrame,
  i: number,
  name: string
): Partial<WhiteboardKanbanFrame> | null {
  const clean = cleanColumnName(name);
  if (!clean || i < 0 || i >= k.columns.length || clean === columnLabel(k, i)) return null;
  const columnLabels = labelsOf(k);
  columnLabels[i] = clean;
  return { columnLabels };
}

/** A key for a new column named `name` (a card's status), unlike any in `taken`. */
export function columnKey(name: string, taken: readonly string[]): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "column";
  let key = slug;
  for (let n = 2; taken.includes(key); n++) key = `${slug}_${n}`;
  return key;
}

/**
 * A column named `name` added at the right end, or null (a blank name, or
 * KANBAN_MAX_COLUMNS already). The kanban grows by a column, so the ones
 * it has, and the cards in them, stay where they are.
 */
export function addColumnPatch(
  k: WhiteboardKanbanFrame,
  name: string
): Partial<WhiteboardKanbanFrame> | null {
  const clean = cleanColumnName(name);
  if (!clean || k.columns.length >= KANBAN_MAX_COLUMNS) return null;
  return {
    columns: [...k.columns, columnKey(clean, k.columns)],
    columnLabels: [...labelsOf(k), clean],
    w: k.w + (k.columns.length > 0 ? columnWidth(k) : k.w),
  };
}

/**
 * Whether `o` can sit in a column: not a container (a frame, a kanban),
 * nor a connector, which goes where its ends do.
 */
function sitsInColumns(o: WhiteboardObject): boolean {
  return o.type !== "frame" && o.type !== "kanban" && o.type !== "connector";
}

/** `o`'s centre (a line's w and h run from its start, either way). */
function centreOf(o: WhiteboardObject): Vec2 {
  return { x: o.x + o.w / 2, y: o.y + o.h / 2 };
}

/**
 * What is in column `i` of `k`: anything whose centre is in the column's
 * box (a Jira import's cards, which carry a status but no frameId, a
 * sticky put there, a card from before cards joined columns), and the
 * cards it gave its status and the kanban's frameId, wherever they are.
 */
export function columnItems(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const key = k.columns[i];
  const w = columnWidth(k);
  const left = k.x + i * w;
  return objects.filter((o) => {
    if (o.id === k.id || !sitsInColumns(o)) return false;
    if (o.type === "card" && o.frameId === k.id && o.status === key) return true;
    const c = centreOf(o);
    return c.x >= left && c.x < left + w && c.y >= k.y && c.y <= k.y + k.h;
  });
}

/** Whether `o` is in kanban `k`: in its box by its centre, or a card it holds by frameId. */
export function inKanban(k: WhiteboardKanbanFrame, o: WhiteboardObject): boolean {
  if (o.id === k.id || !sitsInColumns(o)) return false;
  if (o.type === "card" && o.frameId === k.id) return true;
  const c = centreOf(o);
  return c.x >= k.x && c.x <= k.x + k.w && c.y >= k.y && c.y <= k.y + k.h;
}

/** What is in `k` right of column `i`: it moves left as that column goes. */
function rightOf(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): WhiteboardObject[] {
  const cut = k.x + (i + 1) * columnWidth(k);
  return objects.filter((o) => inKanban(k, o) && centreOf(o).x >= cut);
}

/**
 * What is locked right of column `i` (locked so nobody drags it): it
 * can't move left as the column goes, so it would be left behind, out of
 * its own column or past the kanban's edge. Unlock it first.
 */
export function lockedRightOf(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): WhiteboardObject[] {
  return rightOf(k, i, objects).filter((o) => o.locked);
}

/**
 * Column `i` taken away, as one change of the kanban and what is in it,
 * or null: the last column stays, and so does one with anything in it
 * (columnItems: a card would be left with a status no column has, and
 * any of it over the next column; move them first), or with anything
 * locked right of it (lockedRightOf). The kanban loses that column's
 * width, and everything in it right of that column moves left with its
 * own, by where it is: cards and stickies alike.
 */
export function removeColumnEntries(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): { id: string; patch: Partial<WhiteboardObject> }[] | null {
  if (k.columns.length <= 1 || i < 0 || i >= k.columns.length) return null;
  if (columnItems(k, i, objects).length > 0) return null;
  const moved = rightOf(k, i, objects);
  if (moved.some((o) => o.locked)) return null;
  const colW = columnWidth(k);
  const labels = labelsOf(k);
  const limits = Object.entries(k.limits ?? {}).filter(([key]) => key !== k.columns[i]);
  const entries: { id: string; patch: Partial<WhiteboardObject> }[] = [
    {
      id: k.id,
      patch: {
        columns: k.columns.filter((_, j) => j !== i),
        columnLabels: labels.filter((_, j) => j !== i),
        ...(k.limits ? { limits: Object.fromEntries(limits) } : {}),
        w: k.w - colW,
      } as Partial<WhiteboardObject>,
    },
  ];
  for (const o of moved) {
    // A pen stroke's points are the board's own, not from its corner.
    const patch =
      o.type === "freehand"
        ? { x: o.x - colW, points: translateFlatPoints(o.points, -colW, 0) }
        : { x: o.x - colW };
    entries.push({ id: o.id, patch: patch as Partial<WhiteboardObject> });
  }
  return entries;
}
