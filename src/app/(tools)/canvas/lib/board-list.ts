import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { orderedFrames } from "@/lib/whiteboard/frame-order";
import { readingRows } from "@/lib/whiteboard/layout";
import { objectWords } from "@/lib/whiteboard/object-words";
import { normalizedRect } from "@/lib/geometry/bbox";
import { frameMembers, isHoldingFrame } from "./frame-membership";
import { columnIndexAt, columnLabel, isPlainKanban } from "./kanban-columns";
import { liveContainerOf } from "./live-boards";

/**
 * The board as a list (components/board-list-sheet): its sections in the
 * order they're presented, a kanban's columns, then what is in none of
 * them, each in the order it's read on the board. It's what a phone reads
 * a wide board with, and what a screen reader has in place of a picture.
 *
 * Pure, and made from where things are, as the frames are
 * (lib/frame-membership): nothing about the list is kept anywhere.
 */

/** Where something from the list goes: a frame, a kanban's column, or the open board. */
export type ListPlace =
  | { kind: "frame"; id: string }
  | { kind: "column"; id: string; col: number }
  | { kind: "open" };

export interface ListGroup {
  /** The same for the same place, for React and for finding it again. */
  key: string;
  name: string;
  /** Where its "+" and Move to… put things; null for a live board, which lays out its own. */
  place: ListPlace | null;
  rows: WhiteboardObject[];
}

export const OPEN_KEY = "open";

export function placeKey(place: ListPlace): string {
  if (place.kind === "open") return OPEN_KEY;
  return place.kind === "frame" ? `frame:${place.id}` : `column:${place.id}:${place.col}`;
}

/** What says nothing without words: a drawn shape. Lines and ink are never listed. */
const NEEDS_WORDS: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "rect",
  "ellipse",
  "diamond",
  "triangle",
  "diagramShape",
  "text",
]);
const NEVER: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "frame",
  "kanban",
  "connector",
  "line",
  "arrow",
  "freehand",
]);

/** Whether `o` is a row of the list. */
export function isListed(o: WhiteboardObject): boolean {
  if (NEVER.has(o.type)) return false;
  return !NEEDS_WORDS.has(o.type) || objectWords(o) !== "";
}

/** `objects` as they're read on the board: row by row, left to right. */
export function inReadingOrder(objects: readonly WhiteboardObject[]): WhiteboardObject[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  return readingRows(objects.map((o) => ({ id: o.id, ...normalizedRect(o) })))
    .flat()
    .flatMap((n) => byId.get(n.id) ?? []);
}

/** What a frame or a kanban with no name is called in the list. */
const UNNAMED = { frame: "Untitled frame", kanban: "Kanban" };

/** The board's groups. A group is there while it's empty: a note can be added to it. */
export function boardList(objects: readonly WhiteboardObject[]): ListGroup[] {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const members = frameMembers(objects, byId);
  const taken = new Set<string>();
  const groups: ListGroup[] = [];
  const live = new Map<string, WhiteboardObject[]>();
  const kanbans = objects.filter((o) => o.type === "kanban");
  const columns = new Map<string, WhiteboardObject[]>();

  for (const o of objects) {
    if (NEVER.has(o.type)) continue;
    const container = liveContainerOf(o.id, byId);
    if (container) {
      live.set(container.id, [...(live.get(container.id) ?? []), o]);
      taken.add(o.id);
      continue;
    }
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    for (const k of kanbans) {
      if (k.type !== "kanban" || k.rotation || k.columns.length === 0 || !isPlainKanban(k)) {
        continue;
      }
      const inBox = cx >= k.x && cx <= k.x + k.w && cy >= k.y && cy <= k.y + k.h;
      if (!inBox && !(o.type === "card" && o.frameId === k.id)) continue;
      const own = o.type === "card" && o.status ? k.columns.indexOf(o.status) : -1;
      const col = inBox || own < 0 ? columnIndexAt(k, cx) : own;
      const key = `${k.id}:${col}`;
      columns.set(key, [...(columns.get(key) ?? []), o]);
      taken.add(o.id);
      break;
    }
  }

  const add = (group: Omit<ListGroup, "rows">, held: readonly WhiteboardObject[]) =>
    groups.push({ ...group, rows: inReadingOrder(held.filter(isListed)) });

  for (const f of orderedFrames(objects)) {
    const name = f.label?.trim() || UNNAMED.frame;
    const holding: boolean = isHoldingFrame(f);
    if (!holding) {
      // A story map: its cards are Story Mapper's. A turned frame holds nothing.
      const own = live.get(f.id);
      if (own) add({ key: `live:${f.id}`, name, place: null }, own);
      continue;
    }
    const held = (members.get(f.id) ?? []).filter((o) => !taken.has(o.id));
    held.forEach((o) => taken.add(o.id));
    add(
      { key: placeKey({ kind: "frame", id: f.id }), name, place: { kind: "frame", id: f.id } },
      held
    );
  }
  for (const k of inReadingOrder(kanbans)) {
    if (k.type !== "kanban") continue;
    const name = k.label?.trim() || UNNAMED.kanban;
    if (!isPlainKanban(k)) {
      const own = live.get(k.id);
      if (own) add({ key: `live:${k.id}`, name, place: null }, own);
      continue;
    }
    if (k.rotation) continue;
    k.columns.forEach((_, col) => {
      const place: ListPlace = { kind: "column", id: k.id, col };
      add(
        { key: placeKey(place), name: `${name}: ${columnLabel(k, col)}`, place },
        columns.get(`${k.id}:${col}`) ?? []
      );
    });
  }
  const rest = objects.filter((o) => !NEVER.has(o.type) && !taken.has(o.id));
  const name = groups.length === 0 ? "On the board" : "Not in a frame";
  add({ key: OPEN_KEY, name, place: { kind: "open" } }, rest);
  return groups;
}

/**
 * What each thing is in, by its id, as the list names it: its frame, or
 * its kanban's column. A labelled line in a frame too, which the list has
 * no row for. Nothing for what is out on the open board.
 */
export function placeNames(objects: readonly WhiteboardObject[]): Map<string, string> {
  const out = new Map<string, string>();
  const members = frameMembers(objects);
  for (const f of objects) {
    if (f.type !== "frame") continue;
    for (const o of members.get(f.id) ?? []) out.set(o.id, f.label?.trim() || UNNAMED.frame);
  }
  for (const g of boardList(objects)) {
    if (g.key !== OPEN_KEY) for (const o of g.rows) out.set(o.id, g.name);
  }
  return out;
}

/** The groups with only the rows `matches` takes; the empty ones left out. */
export function filterList(
  groups: readonly ListGroup[],
  matches: (o: WhiteboardObject) => boolean
): ListGroup[] {
  return groups
    .map((g) => ({ ...g, rows: g.rows.filter(matches) }))
    .filter((g) => g.rows.length > 0);
}
