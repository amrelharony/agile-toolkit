import type { WhiteboardCard, WhiteboardObject } from "@/lib/stores/workspace-types";
import type { CanvasUndoEffect } from "../use-undo-stack";
import { columnLabel, kanbanAt } from "./kanban-columns";
import { mergeEntries, statusMoveEntries, withEntries, type KanbanEntry } from "./kanban-layout";
import { isSprintBoard, liveContainerOf } from "./live-board-ids";
import { writeLiveCardEdit } from "./live-card-writer";
import { SPRINT_COLUMNS } from "../../kanban/sprint-view";

/** The board's patch path (whiteboard-canvas's patchStyles). */
type Patch = (entries: KanbanEntry[], effect?: CanvasUndoEffect) => void;

/**
 * A change to cards from their Details or the property bar's chips. A
 * Sprint board card's title, points, assignee and status are its story's:
 * they're saved there, the rest on the card, and Cmd+Z takes both back in
 * one step. On a plain kanban another column's status moves the card
 * there (lib/kanban-layout).
 */
export function patchCards(
  cards: readonly WhiteboardCard[],
  patch: Partial<WhiteboardCard>,
  board: {
    objects: readonly WhiteboardObject[];
    objectsById: ReadonlyMap<string, WhiteboardObject>;
    onPatch: Patch;
  }
): void {
  let entries: KanbanEntry[] = [];
  for (const card of cards) {
    if (isSprintBoard(liveContainerOf(card.id, board.objectsById))) {
      const edit = writeLiveCardEdit(card, patch);
      const own = [{ id: card.id, patch: edit.patch as Partial<WhiteboardObject> }];
      if (Object.keys(edit.patch).length === 0) continue;
      if (edit.effect) board.onPatch(own, edit.effect);
      else board.onPatch(own);
      continue;
    }
    // Each on the board the ones before it left, so two cards sent to one
    // column stack there.
    const now = withEntries(board.objects, entries);
    const live = now.find((o) => o.id === card.id);
    const moved =
      "status" in patch && live?.type === "card" ? statusMoveEntries(live, patch.status, now) : [];
    entries = mergeEntries(entries, [
      { id: card.id, patch: patch as Partial<WhiteboardObject> },
      ...moved,
    ]);
  }
  if (entries.length > 0) board.onPatch(entries);
}

/** A Sprint board card's statuses: its board's columns, each written as its story status. */
const SPRINT_STATUS_CHOICES = SPRINT_COLUMNS.map((c) => ({
  value: c.status as string,
  label: c.label,
}));

/**
 * The columns `card` can go to: its Sprint board's, or those of the plain
 * kanban it stands in, as statuses. Null for a card in neither, whose
 * status is any word.
 */
export function columnChoices(
  card: WhiteboardCard,
  objects: readonly WhiteboardObject[],
  objectsById: ReadonlyMap<string, WhiteboardObject>
): readonly { value: string; label: string }[] | null {
  if (isSprintBoard(liveContainerOf(card.id, objectsById))) return SPRINT_STATUS_CHOICES;
  const centre = { x: card.x + card.w / 2, y: card.y + card.h / 2 };
  const k = kanbanAt(objects, centre, { plainOnly: true });
  if (!k || k.columns.length === 0) return null;
  return k.columns.map((value, i) => ({ value, label: columnLabel(k, i) || value }));
}
