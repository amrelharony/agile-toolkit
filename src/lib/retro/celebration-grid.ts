/**
 * The Celebration Grid on the Retro board: what happened, sorted by what it
 * was (a mistake, an experiment, an everyday practice) and by whether it
 * worked. The format (lib/constants/retro-formats) has one column per cell;
 * this module reads a board in it as the grid: each cell's cards, votes and
 * top cards, our own note on each learning zone, and the grid's Markdown.
 *
 * A cell holds the cards the team wrote or sent there, one per group (a
 * grouped card lands with the top card of its group, its votes added in).
 * Action items and carried-over actions are left out: they are what the
 * team will do, not what happened. A card sent from another tool lands
 * where its tone put it (lib/handoffs/targets/retro-board) and counts.
 *
 * The practice's credit (lib/management-kit/credit) is never stored in a
 * board: the summary renders it and the Markdown appends it at export.
 *
 * Pure: no store, no React, so Retro, its Markdown and the Management Kit's
 * grid tab read it alike.
 */

import { retroFormats, type RetroColumn, type RetroFormat } from "@/lib/constants/retro-formats";
import { CELEBRATION_GRID_CREDIT, PRACTICE_NAMES } from "@/lib/management-kit/credit";
import type { RetroCard } from "@/lib/stores/workspace-types";

export const CELEBRATION_GRID_FORMAT_ID = "celebration-grid";

/** What a card was, across the grid. */
export const GRID_BEHAVIOURS = ["mistake", "experiment", "practice"] as const;
export type GridBehaviour = (typeof GRID_BEHAVIOURS)[number];

/** Whether it worked, down the grid: worked on top. */
export const GRID_OUTCOMES = ["worked", "failed"] as const;
export type GridOutcome = (typeof GRID_OUTCOMES)[number];

/** A cell, as the format's column key. */
export type GridCellKey = `${GridBehaviour}-${GridOutcome}`;

/** The cells in the format's column order. */
export const GRID_CELL_KEYS: readonly GridCellKey[] = [
  "mistake-failed",
  "mistake-worked",
  "experiment-failed",
  "experiment-worked",
  "practice-failed",
  "practice-worked",
];

/** A behaviour's heading in the summary. */
export const GRID_BEHAVIOUR_LABEL: Record<GridBehaviour, string> = {
  mistake: "Mistakes",
  experiment: "Experiments",
  practice: "Practices",
};

/** The behaviour where most learning happens, marked in the summary. */
export const GRID_LEARNING_BEHAVIOUR: GridBehaviour = "experiment";

/** Our own note on each learning zone. */
export const GRID_ZONES: Record<GridCellKey, string> = {
  "experiment-worked": "We tried something and it paid off: share it.",
  "experiment-failed": "We learned what doesn't work, cheaply: celebrate that.",
  "practice-worked": "Doing what we know works: keep it up.",
  "practice-failed": "Something changed: look at this practice again.",
  "mistake-failed": "A known trap: what would stop it next time?",
  "mistake-worked": "Lucky: find out why before it happens again.",
};

/** How many cards each cell names, most votes first, then in board order. */
export const GRID_TOP_CARDS = 3;

/**
 * What the summary and the export call those cards. Not "Most votes": a
 * cell names its first cards before anyone has voted too, and each card
 * shows its votes only once it has some.
 */
export const GRID_TOP_LABEL = "Top cards";

/** A cell's key for a behaviour and an outcome. */
export function gridCellKey(behaviour: GridBehaviour, outcome: GridOutcome): GridCellKey {
  return `${behaviour}-${outcome}`;
}

const isCellKey = (key: unknown): key is GridCellKey =>
  typeof key === "string" && (GRID_CELL_KEYS as readonly string[]).includes(key);

/** The board this module reads: a current or archived Retro board, or the page's own state. */
export interface GridBoard {
  format: Pick<RetroFormat, "id" | "columns">;
  cards: readonly Pick<
    RetroCard,
    "id" | "columnKey" | "text" | "votes" | "groupedWith" | "isActionItem" | "carriedFrom"
  >[];
}

/** Whether a board runs as a Celebration Grid: its format, with all six cells. */
export function isCelebrationGrid(
  board: { format?: Pick<RetroFormat, "id" | "columns"> | null } | null | undefined
): boolean {
  const format = board?.format;
  if (!format || format.id !== CELEBRATION_GRID_FORMAT_ID) return false;
  const columns = Array.isArray(format.columns) ? format.columns : [];
  const keys = new Set(columns.map((c) => c?.key));
  return GRID_CELL_KEYS.every((k) => keys.has(k));
}

/** One card a cell names: the card that stands for its group, with the group's votes. */
export interface GridCellCard {
  id: string;
  text: string;
  votes: number;
}

export interface GridCell {
  key: GridCellKey;
  behaviour: GridBehaviour;
  outcome: GridOutcome;
  /** The board's own column label, as its column shows it. */
  label: string;
  /** The column's colour and icon, as the board keeps them. */
  color: string;
  icon: string;
  /** Cards in the cell, one per group. */
  count: number;
  /** Their votes, the grouped cards' included. */
  votes: number;
  /** Up to GRID_TOP_CARDS of them, most votes first, then in board order. */
  top: GridCellCard[];
}

type Card = GridBoard["cards"][number];

/** A card that lands in a cell: not an action, not carried over, with words, in one of the cells. */
function lands(c: Card): boolean {
  return (
    !c.isActionItem &&
    !c.carriedFrom &&
    isCellKey(c.columnKey) &&
    typeof c.text === "string" &&
    c.text.trim() !== ""
  );
}

const votesOf = (c: Card) =>
  typeof c.votes === "number" && Number.isFinite(c.votes) ? Math.max(0, c.votes) : 0;

/** A text on one line ("" for anything that isn't text). */
const oneLine = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

/** The top card of `card`'s group, following `groupedWith` up (a loop or a missing card stops it). */
function topOf(card: Card, byId: ReadonlyMap<string, Card>): Card {
  let at = card;
  const seen = new Set<string>([card.id]);
  while (at.groupedWith) {
    const up = byId.get(at.groupedWith);
    if (!up || seen.has(up.id)) break;
    seen.add(up.id);
    at = up;
  }
  return at;
}

/** The built-in format's column for `key`, for a board whose own lacks a label. */
const BUILT_IN: ReadonlyMap<string, RetroColumn> = new Map(
  (retroFormats.find((f) => f.id === CELEBRATION_GRID_FORMAT_ID)?.columns ?? []).map((c) => [
    c.key,
    c,
  ])
);

/**
 * Each cell's cards, votes and top cards, in the format's column order. A
 * group lands once, in the cell of its top card; when the top card doesn't
 * land (the team grouped its cards under an action), the group's first card
 * that does stands for it, so no team card drops off. A group's votes are
 * those of its cards that land.
 */
export function gridCells(board: GridBoard): GridCell[] {
  const cards = Array.isArray(board.cards) ? board.cards : [];
  const byId = new Map(cards.map((c) => [c.id, c]));
  const order = new Map(cards.map((c, i) => [c.id, i]));
  /** Each group's cards in board order, by its top card's id. */
  const groups = new Map<string, Card[]>();
  for (const c of cards) {
    const top = topOf(c, byId).id;
    groups.set(top, [...(groups.get(top) ?? []), c]);
  }
  const landed: { lead: Card; key: GridCellKey; votes: number; index: number }[] = [];
  groups.forEach((members, top) => {
    const lead = members.find((m) => m.id === top && lands(m)) ?? members.find(lands);
    if (!lead) return;
    const votes = members.filter(lands).reduce((sum, m) => sum + votesOf(m), 0);
    landed.push({
      lead,
      key: lead.columnKey as GridCellKey,
      votes,
      index: order.get(lead.id) ?? 0,
    });
  });
  const columns = new Map(
    (Array.isArray(board.format?.columns) ? board.format.columns : []).map((c) => [c?.key, c])
  );
  return GRID_CELL_KEYS.map((key) => {
    const [behaviour, outcome] = key.split("-") as [GridBehaviour, GridOutcome];
    const own = columns.get(key);
    const builtIn = BUILT_IN.get(key);
    const here = landed
      .filter((g) => g.key === key)
      .sort((a, b) => b.votes - a.votes || a.index - b.index);
    return {
      key,
      behaviour,
      outcome,
      label: oneLine(own?.label) || builtIn?.label || key,
      color: (typeof own?.color === "string" && own.color) || builtIn?.color || "",
      icon: typeof own?.icon === "string" ? own.icon : (builtIn?.icon ?? ""),
      count: here.length,
      votes: here.reduce((sum, g) => sum + g.votes, 0),
      top: here
        .slice(0, GRID_TOP_CARDS)
        .map((g) => ({ id: g.lead.id, text: oneLine(g.lead.text), votes: g.votes })),
    };
  });
}

/** The cell for a behaviour and an outcome (`cells` from `gridCells`). */
export function gridCell(
  cells: readonly GridCell[],
  behaviour: GridBehaviour,
  outcome: GridOutcome
): GridCell | undefined {
  return cells.find((c) => c.behaviour === behaviour && c.outcome === outcome);
}

/** How many of the grid's cards are experiments, and how many it has. */
export function experimentShare(cells: readonly GridCell[]): {
  experiments: number;
  total: number;
} {
  let experiments = 0;
  let total = 0;
  for (const c of cells) {
    total += c.count;
    if (c.behaviour === GRID_LEARNING_BEHAVIOUR) experiments += c.count;
  }
  return { experiments, total };
}

/** "2 of 9 cards are experiments, where most learning happens." */
export function experimentShareLine(experiments: number, total: number): string {
  const cards = total === 1 ? "card" : "cards";
  const are = experiments === 1 ? "is an experiment" : "are experiments";
  return `${experiments} of ${total} ${cards} ${are}, where most learning happens.`;
}

/** The credit as one Markdown line: its words, then its link. */
export function celebrationGridCreditLine(): string {
  const text = oneLine(CELEBRATION_GRID_CREDIT.text);
  const url = CELEBRATION_GRID_CREDIT.url?.trim();
  return url ? `${text} · ${url}` : text;
}

/** A table cell: one line, its pipes escaped. */
const mdCell = (s: string) => oneLine(s).replace(/\|/g, "\\|");

/** "Pair on flaky tests (3 votes)"; no count before anyone has voted. */
function withVotes(card: GridCellCard): string {
  if (card.votes <= 0) return card.text;
  return `${card.text} (${card.votes} ${card.votes === 1 ? "vote" : "votes"})`;
}

/**
 * The "## Celebration Grid" section: one row per cell in the board's column
 * order (its cards, votes, top cards and our note on its zone), how many
 * cards are experiments, then the practice's credit.
 */
export function celebrationGridMarkdown(cells: readonly GridCell[]): string[] {
  const lines = [
    "",
    `## ${PRACTICE_NAMES.grid}`,
    "",
    `| Cell | Cards | Votes | ${GRID_TOP_LABEL} | What it tells you |`,
    "| --- | ---: | ---: | --- | --- |",
  ];
  for (const c of cells) {
    const top = c.top.map((t) => mdCell(withVotes(t))).join("; ") || "—";
    lines.push(
      `| ${mdCell(c.label)} | ${c.count} | ${c.votes} | ${top} | ${mdCell(GRID_ZONES[c.key])} |`
    );
  }
  const { experiments, total } = experimentShare(cells);
  if (total > 0) lines.push("", experimentShareLine(experiments, total));
  lines.push("", celebrationGridCreditLine());
  return lines;
}
