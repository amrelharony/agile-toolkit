/**
 * The cell board: cards placed in a grid of columns and, on some boards,
 * rows, with an optional tray for the cards not placed yet. Moving
 * Motivators and the values sort (Management Kit), Open Space's agenda and
 * the product tree (Buy-a-Feature's games), Team Types, Reteaming and the
 * Team Structure Game are views on it; `CellBoard`
 * (src/components/boards/cell-board.tsx) draws one.
 *
 * A tool describes its board as a `BoardLayout` (its own lanes, in our own
 * words) and keeps the cards as `BoardCard`s (workspace-types), or builds
 * them from its own records. A card's place is its column (`col`, null in
 * the tray), its row on a board with rows (`row`) and its `order` in that
 * cell, dense from 0. This module reads, moves and exports those cards.
 *
 * Pure and server-safe: no zod (the CRUD's schema lives in
 * lib/actions/workspace/board-schema.ts), no React and no "use client"
 * imports, so Amr's verbs move cards the way the pages do.
 */

import {
  BOARD_LANE_ID_RE,
  HANDOFF_ROUTE_IDS,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type BoardCard,
  type HandoffLink,
  type HandoffRouteId,
} from "@/lib/stores/workspace-types";
import type { SectionCredit } from "@/lib/sectioned/model";
import { cutText } from "@/lib/utils/cut-text";

export type { BoardCard };

/* ── Layouts ──────────────────────────────────────────────────────── */

/** A layout's name, at most this many characters. */
export const BOARD_NAME_MAX = 60;
/** A lane's label (and the tray's), at most this many characters. */
export const BOARD_LANE_LABEL_MAX = 40;
/** A lane's hint, at most this many characters. */
export const BOARD_LANE_HINT_MAX = 120;
/** The shift's question ("How the change moves it"), at most this many characters. */
export const BOARD_SHIFT_LABEL_MAX = 60;
/** Each of the shift's words ("Less of it", "No change", "More of it"), at most this many characters. */
export const BOARD_SHIFT_WORD_MAX = 40;
/** A card's id, as the CRUD schema caps it. */
export const BOARD_CARD_ID_MAX = 64;
/** A card's `ref` (the built-in card it is), at most this many characters. */
export const BOARD_REF_MAX = 80;
/** The shift's middle word when a layout gives none. */
export const BOARD_SHIFT_NONE = "No change";
/** The tray's name when a layout gives none (only `cellName` of a board without a tray reads it). */
const TRAY_FALLBACK = "Not placed yet";

/** A column or a row of a board. */
export interface BoardLane {
  /** BOARD_LANE_ID_RE; unique among its board's columns (or rows). */
  id: string;
  /** At most BOARD_LANE_LABEL_MAX characters, our own words. */
  label: string;
  /** At most BOARD_LANE_HINT_MAX characters. */
  hint?: string;
  /** The most cards a cell in this lane holds; a cell takes its column's and its row's smaller cap. */
  max?: number;
}

/**
 * A ranked board's shift: how much a change would move each card, as
 * radios from `min` to `max` (`down` below 0, `none` at 0, `up` above).
 */
export interface BoardShift {
  min: -2 | -1;
  max: 1 | 2;
  /** The question the radios answer, at most BOARD_SHIFT_LABEL_MAX characters. */
  label: string;
  /** Below 0 ("Less of it"). */
  down: string;
  /** Above 0 ("More of it"). */
  up: string;
  /** At 0; a missing one reads BOARD_SHIFT_NONE ("No change"). */
  none?: string;
}

/** A board: its columns, its rows (if any), its tray and how its cards behave. */
export interface BoardLayout {
  /** BOARD_LANE_ID_RE. */
  id: string;
  /** At most BOARD_NAME_MAX characters. */
  name: string;
  /** 1 to TOOL_LIST_MAX.boardColumns. */
  columns: readonly BoardLane[];
  /** 1 to TOOL_LIST_MAX.boardRows, when the board has rows. */
  rows?: readonly BoardLane[];
  /** The order within a cell means something: cards get Move up and Move down. */
  ranked?: boolean;
  /** Where cards wait until they're placed. A board without one places every card. */
  tray?: { label: string };
  /** The shift radios on each placed card. */
  shift?: BoardShift;
  /** Every card has a place on the board: no tray (`layoutProblems` refuses both). */
  placeAll?: boolean;
  /** The most cards on the board, 1 to TOOL_LIST_MAX.boardCards. */
  cardMax: number;
}

/** A place on a board: a column and row, or the tray (`col: null`). */
export type BoardCell = { col: string | null; row: string | null };

/** The tray's place. */
export const TRAY_CELL: Readonly<BoardCell> = Object.freeze({ col: null, row: null });

/** Why a move was refused, in plain words (shown under the card and announced once). */
export const BOARD_REFUSALS = {
  full: "This cell is full.",
  boardFull: "This board is full.",
  noTray: "This board has no tray.",
  noPlace: "That place isn't on this board.",
  gone: "That card isn't on the board any more.",
  top: "This card is already at the top.",
  bottom: "This card is already at the bottom.",
  firstColumn: "This card is already in the first column.",
  lastColumn: "This card is already in the last column.",
  firstRow: "This card is already in the first row.",
  lastRow: "This card is already in the last row.",
  noRows: "This board has no rows.",
  notPlaced: "This card isn't on the board yet.",
} as const;

/** The result of a move: the cards (the same array when nothing changed) and why it was refused. */
export interface BoardMove<C extends BoardCard = BoardCard> {
  cards: C[];
  refused?: string;
}

/* ── Helpers ──────────────────────────────────────────────────────── */

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One line, trimmed: line breaks and runs of spaces become one space. */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

const blank = (s: string | undefined) => !s || !s.trim();

/** A line's text for comparing (lib/sectioned/model.ts `lineKey`, copied so a board needn't load the sectioned kit). */
const lineKey = (text: string) => oneLine(text).toLowerCase();

const wholeAtLeast = (n: unknown, min: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min;

/** The board's rows, or null when it has none. */
const rowsOf = (layout: BoardLayout): readonly BoardLane[] | null =>
  layout.rows && layout.rows.length > 0 ? layout.rows : null;

/** Whether cards can wait in a tray: a tray, and the board doesn't place every card. */
export function hasTray(layout: BoardLayout): boolean {
  return Boolean(layout.tray) && !layout.placeAll;
}

/** The most cards the board takes: its `cardMax`, never above TOOL_LIST_MAX.boardCards. */
function cardCap(layout: BoardLayout, max?: number): number {
  const own = wholeAtLeast(max, 0) ? max : layout.cardMax;
  const cap = wholeAtLeast(own, 0) ? own : TOOL_LIST_MAX.boardCards;
  return Math.min(cap, TOOL_LIST_MAX.boardCards);
}

const laneOf = (lanes: readonly BoardLane[] | null | undefined, id: string | null | undefined) =>
  lanes && typeof id === "string" ? lanes.find((l) => l.id === id) : undefined;

/** A card's place in a key: "(tray)", "near" or "room-1/10am" (lane ids never hold "(" or "/"). */
export function cellKey(cell: BoardCell): string {
  if (cell.col === null) return "(tray)";
  return cell.row ? `${cell.col}/${cell.row}` : cell.col;
}

/** The board's first cell: its first column, in its first row on a board with rows. */
function firstCell(layout: BoardLayout): BoardCell {
  const col = layout.columns[0]?.id ?? null;
  if (col === null) return TRAY_CELL;
  return { col, row: rowsOf(layout)?.[0]?.id ?? null };
}

/**
 * Every cell of the board in reading order: the tray first (when the board
 * has one), then each row's columns in turn (one pass over the columns on a
 * board without rows). The phone shows them in this order too.
 */
export function boardCells(layout: BoardLayout): BoardCell[] {
  const out: BoardCell[] = hasTray(layout) ? [TRAY_CELL] : [];
  const rows = rowsOf(layout);
  for (const row of rows ?? [null]) {
    for (const col of layout.columns) out.push({ col: col.id, row: row?.id ?? null });
  }
  return out;
}

/**
 * The cell a card is in, read against the layout: its own when its column
 * (and, on a board with rows, its row) is on the board; the tray otherwise.
 * A card read through `cleanBoardCards` is always where it says.
 */
export function cardCell(card: Pick<BoardCard, "col" | "row">, layout: BoardLayout): BoardCell {
  if (!laneOf(layout.columns, card.col)) return TRAY_CELL;
  const rows = rowsOf(layout);
  if (!rows) return { col: card.col, row: null };
  return laneOf(rows, card.row) ? { col: card.col, row: card.row ?? null } : TRAY_CELL;
}

/** A cell's name for people: the tray's label, a column's, or "Column, Row" on a board with rows. */
export function cellName(layout: BoardLayout, cell: BoardCell): string {
  if (cell.col === null) return oneLine(layout.tray?.label ?? "") || TRAY_FALLBACK;
  const col = laneOf(layout.columns, cell.col);
  const row = laneOf(rowsOf(layout), cell.row);
  const colLabel = oneLine(col?.label ?? cell.col);
  return row ? `${colLabel}, ${oneLine(row.label)}` : colLabel;
}

/** The most cards a cell holds: the smaller of its column's and its row's `max`; none for the tray. */
export function cellMax(layout: BoardLayout, cell: BoardCell): number | undefined {
  if (cell.col === null) return undefined;
  const caps = [laneOf(layout.columns, cell.col)?.max, laneOf(rowsOf(layout), cell.row)?.max];
  const set = caps.filter((n): n is number => wholeAtLeast(n, 0));
  return set.length > 0 ? Math.min(...set) : undefined;
}

/** Sorted by `order` (a missing or odd one last), then by where it is in the list. */
function byOrder<C extends BoardCard>(cards: readonly C[]): C[] {
  const rank = (c: C) =>
    typeof c.order === "number" && Number.isFinite(c.order) ? c.order : Infinity;
  return cards
    .map((card, i) => ({ card, i }))
    .sort((a, b) => rank(a.card) - rank(b.card) || a.i - b.i)
    .map((x) => x.card);
}

/** The cards in one cell (the tray: `col` null), in their order. It reads the cards' own lanes. */
export function cardsIn<C extends BoardCard>(cards: readonly C[], cell: BoardCell): C[] {
  return byOrder(
    cards.filter((c) =>
      cell.col === null ? c.col === null : c.col === cell.col && (c.row ?? null) === cell.row
    )
  );
}

/** The cards in one cell, read against the layout (a card on an unknown lane counts as in the tray). */
function inCell<C extends BoardCard>(
  cards: readonly C[],
  cell: BoardCell,
  layout: BoardLayout
): C[] {
  const key = cellKey(cell);
  return byOrder(cards.filter((c) => cellKey(cardCell(c, layout)) === key));
}

const withOrder = <C extends BoardCard>(card: C, order: number): C =>
  card.order === order ? card : { ...card, order };

/** The card at a place: its lanes set, and `row` only on a board with rows. */
function placed<C extends BoardCard>(
  card: C,
  cell: BoardCell,
  order: number,
  layout: BoardLayout
): C {
  const next: C = { ...card, col: cell.col, order };
  if (rowsOf(layout)) next.row = cell.row;
  else delete next.row;
  return next;
}

/** `to` checked against the layout: the cell, or why there's no such place. */
function target(layout: BoardLayout, to: BoardCell): BoardCell | string {
  if (to.col === null) return hasTray(layout) ? TRAY_CELL : BOARD_REFUSALS.noTray;
  if (!laneOf(layout.columns, to.col)) return BOARD_REFUSALS.noPlace;
  const rows = rowsOf(layout);
  if (!rows) return to.row ? BOARD_REFUSALS.noPlace : { col: to.col, row: null };
  return laneOf(rows, to.row) ? { col: to.col, row: to.row } : BOARD_REFUSALS.noPlace;
}

/* ── Checking a layout ────────────────────────────────────────────── */

function laneProblems(
  lanes: readonly BoardLane[],
  what: string,
  at: string,
  cardMax: number
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const lane of lanes) {
    const name = `${at}, ${what} "${lane.id}"`;
    if (!BOARD_LANE_ID_RE.test(lane.id)) {
      out.push(`${name}: the id must be lower case letters, digits and dashes, at most 32.`);
    }
    if (seen.has(lane.id)) out.push(`${name}: the id is used twice.`);
    seen.add(lane.id);
    if (blank(lane.label)) out.push(`${name}: it needs a label.`);
    else if (lane.label.length > BOARD_LANE_LABEL_MAX) {
      out.push(`${name}: the label is longer than ${BOARD_LANE_LABEL_MAX} characters.`);
    }
    if (lane.hint !== undefined && (blank(lane.hint) || lane.hint.length > BOARD_LANE_HINT_MAX)) {
      out.push(`${name}: the hint is empty or longer than ${BOARD_LANE_HINT_MAX} characters.`);
    }
    if (lane.max !== undefined && (!wholeAtLeast(lane.max, 1) || lane.max > cardMax)) {
      out.push(`${name}: max must be a whole number from 1 to the board's cardMax.`);
    }
  }
  return out;
}

/**
 * What is wrong with a layout, as plain sentences; empty when it is sound.
 * Each tool's test runs it over every layout it ships.
 */
export function layoutProblems(layout: BoardLayout): string[] {
  const out: string[] = [];
  const at = `Board "${layout.id}"`;
  if (!BOARD_LANE_ID_RE.test(layout.id)) {
    out.push(`${at}: the id must be lower case letters, digits and dashes, at most 32.`);
  }
  if (blank(layout.name)) out.push(`${at}: it needs a name.`);
  else if (layout.name.length > BOARD_NAME_MAX) {
    out.push(`${at}: the name is longer than ${BOARD_NAME_MAX} characters.`);
  }
  const cardMaxOk = wholeAtLeast(layout.cardMax, 1) && layout.cardMax <= TOOL_LIST_MAX.boardCards;
  if (!cardMaxOk) {
    out.push(`${at}: cardMax must be a whole number from 1 to ${TOOL_LIST_MAX.boardCards}.`);
  }
  const cardMax = cardMaxOk ? layout.cardMax : TOOL_LIST_MAX.boardCards;
  const cols = layout.columns.length;
  if (cols < 1 || cols > TOOL_LIST_MAX.boardColumns) {
    out.push(`${at}: it has ${cols} columns, and 1 to ${TOOL_LIST_MAX.boardColumns} fit.`);
  }
  out.push(...laneProblems(layout.columns, "column", at, cardMax));
  if (layout.rows !== undefined) {
    const rows = layout.rows.length;
    if (rows < 1 || rows > TOOL_LIST_MAX.boardRows) {
      out.push(`${at}: it has ${rows} rows, and 1 to ${TOOL_LIST_MAX.boardRows} fit.`);
    }
    out.push(...laneProblems(layout.rows, "row", at, cardMax));
  }
  if (layout.tray) {
    if (blank(layout.tray.label)) out.push(`${at}: the tray needs a label.`);
    else if (layout.tray.label.length > BOARD_LANE_LABEL_MAX) {
      out.push(`${at}: the tray's label is longer than ${BOARD_LANE_LABEL_MAX} characters.`);
    }
    if (layout.placeAll) out.push(`${at}: a board that places every card has no tray.`);
  }
  const shift = layout.shift;
  if (shift) {
    if (![-2, -1].includes(shift.min) || ![1, 2].includes(shift.max)) {
      out.push(`${at}: the shift runs from -2 or -1 to 1 or 2.`);
    }
    if (blank(shift.label) || shift.label.length > BOARD_SHIFT_LABEL_MAX) {
      out.push(`${at}: the shift needs a question of at most ${BOARD_SHIFT_LABEL_MAX} characters.`);
    }
    for (const [key, word] of [
      ["down", shift.down],
      ["up", shift.up],
      ["none", shift.none],
    ] as const) {
      if (key === "none" && word === undefined) continue;
      if (blank(word) || (word ?? "").length > BOARD_SHIFT_WORD_MAX) {
        out.push(
          `${at}: the shift's "${key}" word is empty or longer than ${BOARD_SHIFT_WORD_MAX} characters.`
        );
      }
    }
  }
  // Without a tray every card needs a cell: capped cells must leave room for all of them.
  if (!hasTray(layout) && cols > 0) {
    const room = boardCells(layout).reduce(
      (sum, cell) => sum + (cellMax(layout, cell) ?? Infinity),
      0
    );
    if (room < cardMax) {
      out.push(
        `${at}: its cells hold ${room} cards and it has no tray, but cardMax is ${cardMax}.`
      );
    }
  }
  return out;
}

/* ── Reading cards ────────────────────────────────────────────────── */

const ROUTES: ReadonlySet<string> = new Set(HANDOFF_ROUTE_IDS);

/** Valid hand-off links only, one per route (the last one wins); undefined when none is left. */
function cleanLinks(raw: unknown): HandoffLink[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byRoute = new Map<string, HandoffLink>();
  for (const l of raw) {
    if (!isRecord(l)) continue;
    const { route, targetId, at } = l;
    if (typeof route !== "string" || !ROUTES.has(route)) continue;
    if (typeof targetId !== "string" || !targetId || typeof at !== "string" || !at) continue;
    byRoute.delete(route);
    byRoute.set(route, { route: route as HandoffRouteId, targetId, at });
  }
  return byRoute.size > 0 ? Array.from(byRoute.values()) : undefined;
}

/** The caps `cleanBoardCards` reads with: the card count (default the layout's `cardMax`) and the text lengths. */
export interface BoardCardCaps {
  /** Default `layout.cardMax`; never above TOOL_LIST_MAX.boardCards. */
  max?: number;
  /** Default TOOL_TEXT_MAX.short. */
  textMax?: number;
  /** Default TOOL_TEXT_MAX.text. */
  noteMax?: number;
}

/** A shift read against the layout: a whole number in its range, or undefined for none or 0. */
function cleanShift(raw: unknown, layout: BoardLayout): number | undefined {
  const shift = layout.shift;
  if (!shift || typeof raw !== "number" || !Number.isInteger(raw) || raw === 0) return undefined;
  return Math.min(shift.max, Math.max(shift.min, raw));
}

/**
 * Stored or received cards read against a layout, for every read and before
 * every write (the reader the pages, Amr's verbs and the next steps share):
 * - items without a string `id` (1 to 64 characters, the first of each id
 *   wins) or a string `text` are dropped, and the first `max` are kept;
 * - `text` is cut to `textMax`, never splitting a character; `note` is kept
 *   when it has words, cut to `noteMax`; `owner` likewise, cut to
 *   TOOL_TEXT_MAX.short; `ref` when it is 1 to 80 characters; `sentTo`
 *   keeps valid links only, one per route;
 * - a card on a column or row the board doesn't have goes to the tray, or,
 *   on a board without one, to its known column and row, else the first;
 *   `row` is kept only on a board with rows (null in the tray);
 * - `order` is made dense in each cell, in the order the cards had;
 * - `shift` is kept on a board with a shift, clamped to its range (0 is no
 *   shift);
 * - every other field is kept as it is: the tool's own reader checks its
 *   extra fields (Open Space's `interest`, a leaf's `wasRing`).
 * A cell may hold more cards than its `max` after an import: nothing is
 * moved, so the tool can point it out.
 */
export function cleanBoardCards<C extends BoardCard = BoardCard>(
  raw: unknown,
  layout: BoardLayout,
  caps: BoardCardCaps = {}
): C[] {
  if (!Array.isArray(raw)) return [];
  const max = cardCap(layout, caps.max);
  const textMax = wholeAtLeast(caps.textMax, 0) ? caps.textMax : TOOL_TEXT_MAX.short;
  const noteMax = wholeAtLeast(caps.noteMax, 0) ? caps.noteMax : TOOL_TEXT_MAX.text;
  const rows = rowsOf(layout);
  const tray = hasTray(layout);
  const first = firstCell(layout);
  const seen = new Set<string>();
  const out: C[] = [];
  for (const item of raw) {
    if (out.length >= max) break;
    if (!isRecord(item)) continue;
    const { id, text, note, col, row, order, shift, ref, owner, sentTo, ...rest } = item;
    if (typeof id !== "string" || !id || id.length > BOARD_CARD_ID_MAX || seen.has(id)) continue;
    if (typeof text !== "string") continue;
    seen.add(id);
    const knownCol = laneOf(layout.columns, typeof col === "string" ? col : null)?.id ?? null;
    const knownRow = laneOf(rows, typeof row === "string" ? row : null)?.id ?? null;
    let cell: BoardCell;
    if (knownCol !== null && (!rows || knownRow !== null)) cell = { col: knownCol, row: knownRow };
    else if (tray || first.col === null) cell = TRAY_CELL;
    else cell = { col: knownCol ?? first.col, row: rows ? (knownRow ?? first.row) : null };
    const card: Record<string, unknown> = {
      ...rest,
      id,
      text: cutText(text, textMax),
      col: cell.col,
      order: typeof order === "number" && Number.isFinite(order) ? order : Infinity,
    };
    if (rows) card.row = cell.row;
    if (typeof note === "string" && note.trim()) card.note = cutText(note, noteMax);
    const kept = cleanShift(shift, layout);
    if (kept !== undefined) card.shift = kept;
    if (typeof ref === "string" && ref && ref.length <= BOARD_REF_MAX) card.ref = ref;
    if (typeof owner === "string" && owner.trim()) card.owner = cutText(owner, TOOL_TEXT_MAX.short);
    const links = cleanLinks(sentTo);
    if (links) card.sentTo = links;
    out.push(card as unknown as C);
  }
  return dense(out, layout);
}

/** Orders made 0, 1, 2… in every cell, keeping each cell's order; the list keeps its own order. */
function dense<C extends BoardCard>(cards: readonly C[], layout: BoardLayout): C[] {
  const groups = new Map<string, C[]>();
  for (const card of cards) {
    const key = cellKey(cardCell(card, layout));
    const list = groups.get(key);
    if (list) list.push(card);
    else groups.set(key, [card]);
  }
  const next = new Map<C, C>();
  for (const list of Array.from(groups.values())) {
    byOrder(list).forEach((card, i) => next.set(card, withOrder(card, i)));
  }
  return cards.map((c) => next.get(c) ?? c);
}

/* ── What a board holds ───────────────────────────────────────────── */

/** How many cards are placed and in the tray, and how many each cell holds (by `cellKey`, every cell listed). */
export function boardSummary(
  layout: BoardLayout,
  cards: readonly BoardCard[]
): { placed: number; inTray: number; perCell: Record<string, number> } {
  const perCell: Record<string, number> = {};
  for (const cell of boardCells(layout)) perCell[cellKey(cell)] = 0;
  let placed = 0;
  let inTray = 0;
  for (const card of cards) {
    const cell = cardCell(card, layout);
    const key = cellKey(cell);
    if (cell.col === null) inTray += 1;
    else placed += 1;
    if (key in perCell) perCell[key] += 1;
  }
  return { placed, inTray, perCell };
}

/**
 * Each cell's cards in their order, by `cellKey`, read against the layout:
 * every cell of the board is listed, and the tray's key always is (a card
 * on a lane the board doesn't have is in the tray's list).
 */
export function cardsByCell<C extends BoardCard>(
  cards: readonly C[],
  layout: BoardLayout
): Map<string, C[]> {
  const out = new Map<string, C[]>();
  out.set(cellKey(TRAY_CELL), []);
  for (const cell of boardCells(layout)) out.set(cellKey(cell), []);
  for (const card of byOrder(cards)) out.get(cellKey(cardCell(card, layout)))?.push(card);
  return out;
}

/**
 * The placed cards in reading order (each row's columns in turn, then the
 * order in each cell): a ranked board's ranking. The tray's cards are left
 * out.
 */
export function rankOf<C extends BoardCard>(cards: readonly C[], layout: BoardLayout): C[] {
  return boardCells(layout)
    .filter((cell) => cell.col !== null)
    .flatMap((cell) => inCell(cards, cell, layout));
}

/* ── Moving cards ─────────────────────────────────────────────────── */

/**
 * The card moved to a cell (the tray: `col` null), at `index` in it (by
 * default last). It refuses a place the board doesn't have, the tray on a
 * board without one, and a cell already at its `max` ("This cell is full.").
 * Only the cards whose place or order changed are new objects; nothing
 * changing gives back the same array.
 */
export function moveCard<C extends BoardCard>(
  cards: readonly C[],
  id: string,
  to: BoardCell,
  layout: BoardLayout,
  index?: number
): BoardMove<C> {
  const same = cards as C[];
  const card = cards.find((c) => c.id === id);
  if (!card) return { cards: same, refused: BOARD_REFUSALS.gone };
  const cell = target(layout, to);
  if (typeof cell === "string") return { cards: same, refused: cell };
  const from = cardCell(card, layout);
  const stays = cellKey(from) === cellKey(cell);
  if (stays && index === undefined) return { cards: same };
  const before = inCell(cards, cell, layout);
  const others = before.filter((c) => c.id !== id);
  const cap = cellMax(layout, cell);
  if (!stays && cap !== undefined && others.length >= cap) {
    return { cards: same, refused: BOARD_REFUSALS.full };
  }
  const at = Math.min(Math.max(Math.trunc(index ?? others.length) || 0, 0), others.length);
  const after = [...others.slice(0, at), card, ...others.slice(at)];
  if (stays && after.every((c, i) => c === before[i] && c.order === i)) return { cards: same };
  const next = new Map<C, C>();
  after.forEach((c, i) => next.set(c, c === card ? placed(c, cell, i, layout) : withOrder(c, i)));
  if (!stays) {
    inCell(cards, from, layout)
      .filter((c) => c !== card)
      .forEach((c, i) => next.set(c, withOrder(c, i)));
  }
  return { cards: cards.map((c) => next.get(c) ?? c) };
}

/** Where a step takes a card. */
export type BoardStep = "up" | "down" | "prev-col" | "next-col" | "prev-row" | "next-row";

/**
 * The card one step on: up or down in its cell; to the column before or
 * after (the first column's "before" is the tray when the board has one,
 * and from the tray the column after is the first one); or to the row
 * before or after, in the same column. A step off the board's edge is
 * refused in plain words, as `moveCard` refuses a full cell.
 */
export function stepCard<C extends BoardCard>(
  cards: readonly C[],
  id: string,
  dir: BoardStep,
  layout: BoardLayout
): BoardMove<C> {
  const same = cards as C[];
  const card = cards.find((c) => c.id === id);
  if (!card) return { cards: same, refused: BOARD_REFUSALS.gone };
  const cell = cardCell(card, layout);
  if (dir === "up" || dir === "down") {
    const list = inCell(cards, cell, layout);
    const i = list.indexOf(card);
    if (dir === "up" && i <= 0) return { cards: same, refused: BOARD_REFUSALS.top };
    if (dir === "down" && i >= list.length - 1)
      return { cards: same, refused: BOARD_REFUSALS.bottom };
    return moveCard(cards, id, cell, layout, dir === "up" ? i - 1 : i + 1);
  }
  const rows = rowsOf(layout);
  if (dir === "prev-col" || dir === "next-col") {
    if (cell.col === null) {
      if (dir === "prev-col") return { cards: same, refused: BOARD_REFUSALS.notPlaced };
      return moveCard(cards, id, firstCell(layout), layout);
    }
    const ci = layout.columns.findIndex((c) => c.id === cell.col);
    if (dir === "prev-col" && ci === 0) {
      return hasTray(layout)
        ? moveCard(cards, id, TRAY_CELL, layout)
        : { cards: same, refused: BOARD_REFUSALS.firstColumn };
    }
    if (dir === "next-col" && ci === layout.columns.length - 1) {
      return { cards: same, refused: BOARD_REFUSALS.lastColumn };
    }
    const col = layout.columns[dir === "prev-col" ? ci - 1 : ci + 1].id;
    return moveCard(cards, id, { col, row: cell.row }, layout);
  }
  if (!rows) return { cards: same, refused: BOARD_REFUSALS.noRows };
  if (cell.col === null) return { cards: same, refused: BOARD_REFUSALS.notPlaced };
  const ri = rows.findIndex((r) => r.id === cell.row);
  if (dir === "prev-row" && ri === 0) return { cards: same, refused: BOARD_REFUSALS.firstRow };
  if (dir === "next-row" && ri === rows.length - 1) {
    return { cards: same, refused: BOARD_REFUSALS.lastRow };
  }
  const row = rows[dir === "prev-row" ? ri - 1 : ri + 1].id;
  return moveCard(cards, id, { col: cell.col, row }, layout);
}

/** The shift's values, from `min` to `max`. */
export function shiftValues(shift: BoardShift): number[] {
  const out: number[] = [];
  for (let v = shift.min; v <= shift.max; v += 1) out.push(v);
  return out;
}

/**
 * One shift value in words: the `none` word at 0 ("No change" when the
 * layout gives none), `down` or `up` either side, and on a side that runs
 * to 2, "(a little)" and "(a lot)" after the word.
 */
export function shiftLabel(shift: BoardShift, value: number): string {
  if (value === 0) return oneLine(shift.none ?? "") || BOARD_SHIFT_NONE;
  const word = oneLine(value < 0 ? shift.down : shift.up);
  const reach = value < 0 ? -shift.min : shift.max;
  if (reach < 2) return word;
  return Math.abs(value) >= 2 ? `${word} (a lot)` : `${word} (a little)`;
}

/** The card's shift set (clamped to the layout's range; 0 takes it off). The same array when nothing changes. */
export function setShift<C extends BoardCard>(
  cards: readonly C[],
  id: string,
  shift: number,
  layout: BoardLayout
): C[] {
  const same = cards as C[];
  const range = layout.shift;
  if (!range || !Number.isFinite(shift)) return same;
  const value = Math.min(range.max, Math.max(range.min, Math.trunc(shift)));
  const card = cards.find((c) => c.id === id);
  if (!card || (card.shift ?? 0) === value) return same;
  const next: C = { ...card };
  if (value === 0) delete next.shift;
  else next.shift = value;
  return cards.map((c) => (c === card ? next : c));
}

/**
 * New cards from typed or drafted lines, placed last in `to` (by default
 * the tray, or the board's first cell when it has none). Each line becomes
 * one trimmed line of at most TOOL_TEXT_MAX.short; blank lines, lines the
 * board already holds (case and spaces ignored) and repeats are skipped, and
 * so is whatever passes the board's `cardMax` or the cell's `max`. `added`
 * holds the new ids, in order, for Undo; `refused` says why nothing could
 * go to `to`. New cards carry only the board's own fields.
 */
export function addCards<C extends BoardCard>(
  cards: readonly C[],
  texts: readonly string[],
  makeId: () => string,
  layout: BoardLayout,
  to?: BoardCell
): BoardMove<C> & { added: string[]; skipped: number } {
  const same = cards as C[];
  const cell = target(layout, to ?? (hasTray(layout) ? TRAY_CELL : firstCell(layout)));
  if (typeof cell === "string")
    return { cards: same, added: [], skipped: texts.length, refused: cell };
  const ids = new Set(cards.map((c) => c.id));
  const keys = new Set(cards.map((c) => lineKey(c.text)));
  let room = cardCap(layout) - cards.length;
  const cap = cellMax(layout, cell);
  let order = inCell(cards, cell, layout).length;
  let cellRoom = cap === undefined ? Infinity : cap - order;
  const fresh: C[] = [];
  const added: string[] = [];
  let skipped = 0;
  for (const raw of texts) {
    const text = cutText(oneLine(typeof raw === "string" ? raw : ""), TOOL_TEXT_MAX.short);
    const key = lineKey(text);
    if (!text || keys.has(key) || room <= 0 || cellRoom <= 0) {
      skipped += 1;
      continue;
    }
    let id = "";
    for (let tries = 0; tries < 3 && !id; tries += 1) {
      const made = makeId();
      if (typeof made === "string" && made && made.length <= BOARD_CARD_ID_MAX && !ids.has(made)) {
        id = made;
      }
    }
    if (!id) {
      skipped += 1;
      continue;
    }
    const card: BoardCard = { id, text, col: cell.col, order };
    if (rowsOf(layout)) card.row = cell.row;
    fresh.push(card as C);
    added.push(id);
    ids.add(id);
    keys.add(key);
    order += 1;
    room -= 1;
    cellRoom -= 1;
  }
  if (fresh.length > 0) return { cards: [...cards, ...fresh], added, skipped };
  // Nothing went in: say so when it was for want of room, not for blank or repeated lines.
  const refused =
    texts.length === 0
      ? undefined
      : room <= 0
        ? BOARD_REFUSALS.boardFull
        : cellRoom <= 0
          ? BOARD_REFUSALS.full
          : undefined;
  return { cards: same, added, skipped, ...(refused ? { refused } : {}) };
}

/** The cards without those ids, every cell's order made dense again. The same array when none was there. */
export function removeCards<C extends BoardCard>(
  cards: readonly C[],
  ids: readonly string[],
  layout?: BoardLayout
): C[] {
  const gone = new Set(ids);
  if (!cards.some((c) => gone.has(c.id))) return cards as C[];
  const kept = cards.filter((c) => !gone.has(c.id));
  if (layout) return dense(kept, layout);
  // Without a layout, each card's own lanes say where it is.
  const groups = new Map<string, C[]>();
  for (const card of kept) {
    const key = cellKey({
      col: card.col ?? null,
      row: card.col === null ? null : (card.row ?? null),
    });
    const list = groups.get(key);
    if (list) list.push(card);
    else groups.set(key, [card]);
  }
  const next = new Map<C, C>();
  for (const list of Array.from(groups.values())) {
    byOrder(list).forEach((card, i) => next.set(card, withOrder(card, i)));
  }
  return kept.map((c) => next.get(c) ?? c);
}

/* ── Markdown ─────────────────────────────────────────────────────── */

/** The credit's link when it is a valid https address (lib/sectioned's rule, copied). */
function creditUrl(credit: SectionCredit): string | undefined {
  const url = credit.url?.trim();
  if (!url) return undefined;
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

/** A card as one Markdown line: its text, the owner in brackets, the shift, then the note. */
function cardLine(card: BoardCard, layout: BoardLayout, inTray: boolean): string {
  const parts = [oneLine(card.text)];
  if (card.owner && card.owner.trim()) parts.push(`(${oneLine(card.owner)})`);
  let line = parts.filter(Boolean).join(" ");
  if (!inTray && layout.shift && card.shift) line += ` · ${shiftLabel(layout.shift, card.shift)}`;
  if (card.note && card.note.trim()) line += ` — ${oneLine(card.note)}`;
  return line;
}

function cellList(cards: readonly BoardCard[], layout: BoardLayout, inTray: boolean): string {
  const numbered = Boolean(layout.ranked) && !inTray;
  return cards
    .map((c, i) => `${numbered ? `${i + 1}.` : "-"} ${cardLine(c, layout, inTray)}`)
    .join("\n");
}

/**
 * A board as Markdown: the title as `#` when given; then, on a board
 * without rows, a `##` heading per column that holds cards; on a board with
 * rows, a `##` per row and a `###` per column in it; then the tray's cards
 * under its label; then the credit line ("After …", its licence, and the
 * link) when there is one. A ranked board's cells are numbered lists.
 */
export function boardMarkdown(
  layout: BoardLayout,
  cards: readonly BoardCard[],
  opts: { title?: string; credit?: SectionCredit } = {}
): string {
  const blocks: string[] = [];
  const title = oneLine(opts.title ?? "");
  if (title) blocks.push(`# ${title}`);
  const rows = rowsOf(layout);
  for (const row of rows ?? [null]) {
    const filled = layout.columns
      .map((col) => ({ col, list: inCell(cards, { col: col.id, row: row?.id ?? null }, layout) }))
      .filter((x) => x.list.length > 0);
    if (filled.length === 0) continue;
    if (row) blocks.push(`## ${oneLine(row.label)}`);
    for (const { col, list } of filled) {
      blocks.push(`${row ? "###" : "##"} ${oneLine(col.label)}`, cellList(list, layout, false));
    }
  }
  const tray = inCell(cards, TRAY_CELL, layout);
  if (tray.length > 0) {
    blocks.push(`## ${cellName(layout, TRAY_CELL)}`, cellList(tray, layout, true));
  }
  const credit = opts.credit;
  if (credit && !blank(credit.text)) {
    const licence = credit.licence ? oneLine(credit.licence) : "";
    const line = licence ? `${oneLine(credit.text)} (${licence})` : oneLine(credit.text);
    const url = creditUrl(credit);
    blocks.push(url ? `${line} · ${url}` : line);
  }
  return blocks.join("\n\n");
}
