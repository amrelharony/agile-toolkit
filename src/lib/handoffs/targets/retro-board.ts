/**
 * The current retro board as a hand-off target, shared by the retro-topic
 * and retro-action routes: a card appended to the board under
 * `retro:current`, in the column its tone fits.
 *
 * With no current retro, the send starts one in the first format (Start /
 * Stop / Continue), following the newest archived retro the way the Retro
 * tool's format picker does, so the item is waiting when the team meets.
 * Undo of that send removes the board again if nothing else was added.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { retroFormats, type RetroFormat } from "@/lib/constants/retro-formats";
import {
  RETRO_CARD_MAX,
  RETRO_CURRENT_ID,
  blankRetroBoard,
  newestArchivedRetro,
} from "@/lib/retro/board";
import { isIsoDate } from "@/lib/sprints/calendar";
import { cutText } from "@/lib/utils/cut-text";
import type { HandoffSource } from "../types";

/** The current retro's id (lib/retro/board). */
export const RETRO_BOARD_ID = RETRO_CURRENT_ID;

export { RETRO_CARD_MAX };

/**
 * Column keys for each tone, best first; a format without any uses its first
 * column. A question is neither good nor bad news, so it goes where a team talks
 * things over (To Discuss, Learned, Island, Improve, Start), never into Stop,
 * Mad or Drop; on Mad, Sad, Glad it takes Glad. On a Celebration Grid a concern
 * is a practice that let us down, an appreciation one that worked, and a
 * question an experiment to learn from. On an overall retro a concern gets in
 * the way between teams, an appreciation helps across teams, and a question
 * asks to change the system. Lists only grow at their ends, so every other
 * format keeps its columns.
 */
const COLUMN_PREFERENCE: Record<NonNullable<HandoffSource["tone"]>, readonly string[]> = {
  concern: [
    "to-discuss",
    "lacked",
    "anchor",
    "sad",
    "improve",
    "less-of",
    "stop",
    "mad",
    "rocks",
    "lows",
    "practice-failed",
    "between-us",
  ],
  appreciation: [
    "glad",
    "liked",
    "keep",
    "continue",
    "wind",
    "more-of",
    "to-discuss",
    "highs",
    "practice-worked",
    "across-helps",
  ],
  question: [
    "to-discuss",
    "learned",
    "island",
    "improve",
    "start",
    "glad",
    "steady",
    "experiment-failed",
    "system",
  ],
};

/** The column a card of `tone` goes in on a board of `format`. */
export function retroColumnFor(
  format: Pick<RetroFormat, "columns"> | undefined,
  tone: HandoffSource["tone"] = "concern"
): string {
  const keys = (format?.columns ?? []).map((c) => c.key);
  return COLUMN_PREFERENCE[tone].find((k) => keys.includes(k)) ?? keys[0] ?? "start";
}

/** The board under the current retro's id (by id alone, so a send never replaces that row). */
export function currentRetroBoard(): RetroBoard | undefined {
  return (useWorkspaceStore.getState().retroBoards ?? []).find((b) => b.id === RETRO_BOARD_ID);
}

/** A new current board, as the Retro tool's format picker starts one. */
function newBoard(): RetroBoard {
  const previous = newestArchivedRetro(useWorkspaceStore.getState().retroBoards ?? []);
  return blankRetroBoard(retroFormats[0], previous ? { previousRetroId: previous.id } : {});
}

/** Cards whose send started the board (Undo takes the board away with them). */
const startedBoardFor = new Set<string>();

/** Whether `due` is a YYYY-MM-DD day the calendar has. */
function isDueDay(due: string | undefined): due is string {
  return typeof due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(due) && isIsoDate(due);
}

/**
 * The card's words. A card has no notes, so a source longer than a card
 * (an Improve countermeasure or a Kickoff line runs to 1000 characters)
 * ends in "…": the cut shows, and the card's source link holds the rest.
 * Never cut through a character (a lone surrogate fails the board's push).
 */
function cardText(title: string): string {
  const full = title.trim();
  return full.length > RETRO_CARD_MAX ? `${cutText(full, RETRO_CARD_MAX - 1).trimEnd()}…` : full;
}

export function buildRetroCard(
  src: HandoffSource,
  format: Pick<RetroFormat, "columns"> | undefined,
  action: boolean,
  id = crypto.randomUUID()
): RetroCard {
  return {
    id,
    columnKey: retroColumnFor(format, src.tone),
    text: cardText(src.title),
    votes: 0,
    groupedWith: null,
    isActionItem: action,
    assignee: action ? (src.owner ?? "").trim() : "",
    discussing: false,
    // An action keeps the day it is due (an Improve countermeasure's date).
    ...(action && isDueDay(src.due) ? { dueDate: src.due } : {}),
    sourceRef: src.sourceRef,
  };
}

/** Append a card for `src` to the current board (starting one if needed); returns its id. */
export function addRetroCard(src: HandoffSource, action: boolean): string {
  const existing = currentRetroBoard();
  const board = existing ?? newBoard();
  const card = buildRetroCard(src, board.format, action);
  useWorkspaceStore.getState().upsertRetroBoard({ ...board, cards: [...board.cards, card] });
  if (!existing) startedBoardFor.add(card.id);
  return card.id;
}

/**
 * The card on any board: an archived copy keeps its cards' ids, so a sent
 * item is still found (and its link still live) after New Retro.
 */
export function findRetroCard(id: string): RetroCard | undefined {
  for (const b of useWorkspaceStore.getState().retroBoards ?? []) {
    const card = b.cards.find((c) => c.id === id);
    if (card) return card;
  }
  return undefined;
}

/** Remove the card; and the board, when this card's send started it and it is empty again. */
export function removeRetroCard(id: string): void {
  const board = currentRetroBoard();
  const started = startedBoardFor.delete(id);
  if (!board || !board.cards.some((c) => c.id === id)) return;
  const cards = board.cards.filter((c) => c.id !== id);
  if (started && cards.length === 0) useWorkspaceStore.getState().removeRetroBoard(RETRO_BOARD_ID);
  else useWorkspaceStore.getState().upsertRetroBoard({ ...board, cards });
}
