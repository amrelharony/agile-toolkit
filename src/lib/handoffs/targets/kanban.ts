/**
 * Hand-off target: a card in the Kanban backlog.
 *
 * Appends to the board singleton (`KANBAN_BOARD_ID`) the same card
 * `tool.kanban.add_card` makes with its defaults (backlog column, standard
 * class, in Backlog since now), assigned to the source's owner when it has
 * one, plus `sourceRef`. The board is read fresh right before the write, so a
 * card added a moment ago isn't dropped.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { KANBAN_BOARD_ID, type KanbanBoard, type KanbanCard } from "@/lib/stores/workspace-types";
import type { HandoffRoute, HandoffSource } from "../types";

/** The board's id, defined once in workspace-types (re-exported for older imports). */
export { KANBAN_BOARD_ID };

function emptyBoard(): KanbanBoard {
  return {
    id: KANBAN_BOARD_ID,
    cards: [],
    wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 },
  };
}

function currentBoard(): KanbanBoard | undefined {
  return (useWorkspaceStore.getState().kanbanBoards ?? []).find((b) => b.id === KANBAN_BOARD_ID);
}

export function buildKanbanCard(src: HandoffSource, id = crypto.randomUUID()): KanbanCard {
  // Same caps as the board's own add form.
  const description = (src.description ?? "").trim().slice(0, 4000);
  const assignee = (src.owner ?? "").trim().slice(0, 120);
  const now = new Date().toISOString();
  // The shape tool.kanban.add_card makes: in Backlog since now.
  return {
    id,
    title: src.title.trim().slice(0, 240),
    ...(description ? { description } : {}),
    ...(assignee ? { assignee } : {}),
    column: "backlog",
    class: "standard",
    createdAt: now,
    columnSince: now,
    sourceRef: src.sourceRef,
  };
}

export const kanbanRoute: HandoffRoute = {
  id: "kanban",
  label: "Kanban card",
  doneLabel: "Added to the Kanban backlog",
  targetToolId: "kanban",
  // The Flow board, where the card lives (a viewer's default may be the Sprint board).
  targetHref: () => "/kanban?board=flow",
  send: (src) => {
    const card = buildKanbanCard(src);
    const board = currentBoard() ?? emptyBoard();
    useWorkspaceStore.getState().upsertKanbanBoard({ ...board, cards: [...board.cards, card] });
    return card.id;
  },
  remove: (id) => {
    const board = currentBoard();
    if (!board || !board.cards.some((c) => c.id === id)) return;
    useWorkspaceStore
      .getState()
      .upsertKanbanBoard({ ...board, cards: board.cards.filter((c) => c.id !== id) });
  },
  snapshot: (id) => currentBoard()?.cards.find((c) => c.id === id),
  exists: (id) => Boolean(currentBoard()?.cards.some((c) => c.id === id)),
  isDone: (id) => currentBoard()?.cards.find((c) => c.id === id)?.column === "done",
};
