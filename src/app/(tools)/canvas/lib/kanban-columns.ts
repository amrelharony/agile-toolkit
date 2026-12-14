import type { Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardKanbanFrame, WhiteboardObject } from "@/lib/stores/workspace-types";
import { MAX_SHORT_LEN } from "@/lib/whiteboard/object-validator";
import { isSprintBoard } from "./live-board-ids";
import { TOUCH_HIT_PX } from "./touch-hit";

/**
 * A plain kanban's columns: which one a point is in, and its columns
 * renamed, added and taken away. A card is in a column by its `status`
 * (the column's key) and its `frameId` (the kanban's id); cards sit where
 * people put them, since a plain kanban lays nothing out. A Sprint
 * board's columns are its sprint's (lib/live-boards): it keeps its own
 * flow, and none of this changes it.
 */

/** The band of column names along a kanban's top, world px: a double-click there renames that column. */
export const KANBAN_HEADER_PX = 28;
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

/** How many cards are in column `i` (by status) of `k`. */
export function columnCardCount(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): number {
  const key = k.columns[i];
  return objects.filter((o) => o.type === "card" && o.frameId === k.id && o.status === key).length;
}

/**
 * Column `i` taken away, as one change of the kanban and its cards, or
 * null: the last column stays, and so does one with cards in it (they'd
 * be left with a status no column has; move them first). The kanban loses
 * that column's width, and the cards right of it move left with theirs.
 */
export function removeColumnEntries(
  k: WhiteboardKanbanFrame,
  i: number,
  objects: readonly WhiteboardObject[]
): { id: string; patch: Partial<WhiteboardObject> }[] | null {
  if (k.columns.length <= 1 || i < 0 || i >= k.columns.length) return null;
  if (columnCardCount(k, i, objects) > 0) return null;
  const colW = columnWidth(k);
  const cut = k.x + (i + 1) * colW;
  const labels = labelsOf(k);
  const entries: { id: string; patch: Partial<WhiteboardObject> }[] = [
    {
      id: k.id,
      patch: {
        columns: k.columns.filter((_, j) => j !== i),
        columnLabels: labels.filter((_, j) => j !== i),
        w: k.w - colW,
      } as Partial<WhiteboardObject>,
    },
  ];
  for (const o of objects) {
    if (o.type !== "card" || o.frameId !== k.id || o.x + o.w / 2 < cut) continue;
    entries.push({ id: o.id, patch: { x: o.x - colW } });
  }
  return entries;
}
