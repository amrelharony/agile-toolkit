/**
 * Retro cards as the Retro page draws them, shared by the page (its header
 * count, its columns, its "Group with…") and tool.retro.list_state, so the
 * number Amr reads out is the number the reader sees.
 *
 * A plain module (no "use client"): list_state also runs on the server,
 * over MCP, and the generic workspace.retro_board writes tidy their cards
 * through it on both transports.
 *
 * How the page draws a board: each of the format's columns lists its
 * top-level cards (not grouped under another card), each followed by the
 * cards grouped under it, drawn indented. Grouping is one level deep. A
 * card is stored but never drawn when its column isn't one of the
 * format's, or when it is grouped under a card that is missing, is itself
 * grouped, or sits in another column. A card whose `groupedWith` is
 * missing (undefined) counts as not grouped, as the page draws it.
 */

import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
// Pure like this module (no store, no React), so the server can still run it.
import { isCardDay } from "./seismograph-format";

/** What the counts read of a card. `groupedWith` and `votes` may be missing on a card written without them. */
export interface CountedCard {
  id: string;
  columnKey: string;
  groupedWith?: string | null;
  votes?: unknown;
}

/** What the counts read of a board: its format's columns, in order, and its cards. */
export interface CountedBoard<C extends CountedCard = CountedCard> {
  format?: { columns?: readonly { key: string; label: string }[] } | null;
  cards?: readonly C[] | null;
}

/** One column as list_state reports it: the column's badge number and the cards drawn indented in it. */
export interface RetroColumnCount {
  columnKey: string;
  /** The column's name on the page; null for a key the format doesn't have. */
  label: string | null;
  /**
   * Every card stored in the column, grouped ones too: the number on the
   * column's badge. On an overall retro, while the page's Show cards from
   * filter picks a team, the columns and their badges show only the groups
   * (a card and the cards under it) that hold one of that team's cards
   * (cardsForTeam); this count still takes every card, and list_state's
   * overall.byTeam counts each team's own cards across the board.
   */
  count: number;
  /** Of those, the cards drawn indented under a top-level card of the column. */
  grouped: number;
  /** A column the format doesn't have: none of its cards are drawn. */
  orphan?: true;
}

export interface RetroCardCounts<C extends CountedCard = CountedCard> {
  /** Every stored card. */
  total: number;
  /** Cards drawn at the top of a column: the page header's "N cards". */
  topLevel: number;
  /** Cards drawn indented under a top-level card of the same column. */
  grouped: number;
  /** Cards stored but never drawn (`undrawnCards` lists them). */
  undrawn: number;
  undrawnCards: C[];
  /** Cards from the page's Load an example. */
  example: number;
  /** The format's columns in order, empty ones included, then any other keys the cards use. */
  byColumn: RetroColumnCount[];
}

/** Whether a card sits under another card. A missing or empty `groupedWith` is not grouped, as the page draws it. */
export function isGrouped(card: { groupedWith?: unknown }): boolean {
  return Boolean(card.groupedWith);
}

/**
 * A card's votes as the page and list_state count them: a number of 0 or
 * more, or a text that is one ("3"); anything else (missing, "lots", a
 * negative count) is 0. The page's vote buttons add to and take from this,
 * so a card written without votes never stores NaN.
 */
export function voteCount(votes: unknown): number {
  return Math.max(0, asNumber(votes) ?? 0);
}

/**
 * How many votes each of `cards` brings to the talk: a top-level card's own
 * and those of the cards grouped under it, since the team discusses them as
 * one topic; a grouped card's own. Every card keeps its own count in
 * storage, so taking a group apart gives each its votes back.
 */
export function votesWithGroup(
  cards: readonly Pick<CountedCard, "id" | "groupedWith" | "votes">[]
): (card: Pick<CountedCard, "id" | "groupedWith" | "votes">) => number {
  const under = new Map<string, number>();
  for (const c of cards) {
    if (!c.groupedWith) continue;
    under.set(c.groupedWith, (under.get(c.groupedWith) ?? 0) + voteCount(c.votes));
  }
  return (card) => voteCount(card.votes) + (isGrouped(card) ? 0 : (under.get(card.id) ?? 0));
}

/**
 * `cards` with the fields the page's card parts read filled in: a missing
 * or empty `groupedWith` as null and `votes` as its count (voteCount);
 * the same array when no card needs it. The page's card parts test
 * `=== null` for a top-level card, so a card counted at the top would
 * otherwise be drawn indented, with no Discuss click, action toggle or
 * Group with place; and a card written without votes would show no count.
 */
export function withDrawnFields<C extends CountedCard>(cards: readonly C[]): C[] {
  const looseGroup = (c: C) => c.groupedWith !== null && !isGrouped(c);
  const looseVotes = (c: C) => c.votes !== voteCount(c.votes);
  if (!cards.some((c) => looseGroup(c) || looseVotes(c))) return cards as C[];
  return cards.map((c) => {
    if (!looseGroup(c) && !looseVotes(c)) return c;
    return {
      ...c,
      ...(looseGroup(c) ? { groupedWith: null } : {}),
      ...(looseVotes(c) ? { votes: voteCount(c.votes) } : {}),
    };
  });
}

/**
 * The cards the page draws, as every number on it counts them (the verdict
 * above the columns, the header's actions) and as tool.retro.list_state's
 * totalVotes and actionItems do: each column's top-level cards and the cards
 * drawn under them, with their fields read as the page reads them
 * (withDrawnFields: a missing groupedWith as null, votes as a count). A card stored
 * but never drawn (retroCardCounts' undrawnCards) is left out, so no number
 * counts or names a card the reader can't see, and the verdict's "N cards"
 * in Write is the header's number.
 */
export function drawnCards<C extends CountedCard>(board: CountedBoard<C>): C[] {
  const cards = board.cards ?? [];
  const { undrawnCards } = retroCardCounts(board);
  if (undrawnCards.length === 0) return withDrawnFields(cards);
  const hidden = new Set<C>(undrawnCards);
  return withDrawnFields(cards.filter((c) => !hidden.has(c)));
}

/**
 * A board's cards counted the way the page draws them (see the top of this
 * file). A format that lists no columns can't say a key is wrong, so then
 * every key counts as one of the board's columns, as tool.retro.add_card
 * accepts any key on such a board.
 */
export function retroCardCounts<C extends CountedCard>(board: CountedBoard<C>): RetroCardCounts<C> {
  const cards = board.cards ?? [];
  const columns = board.format?.columns ?? [];
  const keys = new Set(columns.map((c) => c.key));
  const onBoard = (key: string) => keys.size === 0 || keys.has(key);

  // The ids of the cards each column draws at the top, which the page draws
  // its grouped cards under. Kept as written and matched as the page matches
  // them (groupedWith === id), so an id stored as a number counts as it draws.
  const tops = new Map<string, Set<unknown>>();
  for (const c of cards) {
    if (isGrouped(c) || !onBoard(c.columnKey)) continue;
    const ids = tops.get(c.columnKey) ?? new Set<unknown>();
    ids.add(c.id);
    tops.set(c.columnKey, ids);
  }

  const perColumn = new Map<string, { count: number; grouped: number }>();
  const undrawnCards: C[] = [];
  let topLevel = 0;
  let grouped = 0;
  let example = 0;
  for (const c of cards) {
    if (isExampleId(c.id)) example++;
    const column = perColumn.get(c.columnKey) ?? { count: 0, grouped: 0 };
    perColumn.set(c.columnKey, column);
    column.count++;
    if (!onBoard(c.columnKey)) {
      undrawnCards.push(c);
    } else if (!isGrouped(c)) {
      topLevel++;
    } else if (tops.get(c.columnKey)?.has(c.groupedWith)) {
      grouped++;
      column.grouped++;
    } else {
      undrawnCards.push(c);
    }
  }

  const byColumn: RetroColumnCount[] = columns.map((col) => ({
    columnKey: col.key,
    label: col.label,
    count: perColumn.get(col.key)?.count ?? 0,
    grouped: perColumn.get(col.key)?.grouped ?? 0,
  }));
  for (const [columnKey, column] of Array.from(perColumn.entries())) {
    if (keys.has(columnKey)) continue;
    byColumn.push({
      columnKey,
      label: null,
      ...column,
      ...(keys.size > 0 ? { orphan: true as const } : {}),
    });
  }

  return {
    total: cards.length,
    topLevel,
    grouped,
    undrawn: undrawnCards.length,
    undrawnCards,
    example,
    byColumn,
  };
}

/** A string, or a number written as one (an id or a text a model sent as a number); "" for anything else. */
function asText(v: unknown): string {
  if (typeof v === "string") return v;
  return typeof v === "number" && Number.isFinite(v) ? String(v) : "";
}

/** A finite number, or a string that is one ("3"); null for anything else. */
function asNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** true, or the text "true" in any case; false for anything else. */
function asFlag(v: unknown): boolean {
  return v === true || (typeof v === "string" && v.trim().toLowerCase() === "true");
}

/**
 * A card with every field the page reads filled in: `votes` 0 (never below),
 * `groupedWith` null, `isActionItem` false, `assignee` "", `discussing`
 * false, `text` and `columnKey` "" and, when it has none, a new `id`. A
 * value of the wrong kind is converted where it can be (an id, a text or a
 * parent id sent as a number, votes or a seismograph `day` sent as "3", a
 * flag sent as "true"), so nothing a model wrote is lost and a card grouped
 * under another keeps pointing at it; only what can't be read becomes the
 * default. A `day` that isn't a card's day (isCardDay) is dropped: the
 * seismograph reads only a whole number in range, and shows "No day" for
 * anything else. The generic workspace.retro_board writes take any card
 * shape, and a card missing `groupedWith` is drawn nowhere on the page while
 * every count still holds it, so these writes pass through here
 * (withRetroCardDefaults).
 */
export function withCardDefaults(card: RetroCard): RetroCard {
  const c = card as Partial<Record<keyof RetroCard, unknown>>;
  const { day: _written, ...rest } = card;
  void _written;
  const day = asNumber(c.day);
  return {
    ...rest,
    id: asText(c.id) || crypto.randomUUID(),
    columnKey: asText(c.columnKey),
    text: asText(c.text),
    votes: voteCount(c.votes),
    groupedWith: asText(c.groupedWith) || null,
    isActionItem: asFlag(c.isActionItem),
    assignee: asText(c.assignee),
    discussing: asFlag(c.discussing),
    ...(isCardDay(day) ? { day } : {}),
  };
}

/**
 * A column key as the board's format has it: the key itself, or the key of
 * the column a model named by its label or its key in another case ("Stop",
 * "STOP" → "stop"). Anything else stays as written, and the counts report
 * the card as never drawn. A format with no columns calls no key wrong. A
 * column that isn't one (no object, or a key that isn't text) names no key,
 * and nothing here throws: the writes that call it never refuse.
 */
function columnKeyReader(columns: readonly unknown[]): (key: string) => string {
  const named = columns.filter(
    (c): c is { key: string; label?: unknown } =>
      typeof c === "object" && c !== null && typeof (c as { key?: unknown }).key === "string"
  );
  if (named.length === 0) return (key) => key;
  const keys = new Set(named.map((c) => c.key));
  const byName = new Map<string, string>();
  const nameOf = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  for (const c of named) {
    const label = nameOf(c.label);
    if (label && !byName.has(label)) byName.set(label, c.key);
  }
  // A key in another case wins over a label, as the key is what the column is.
  for (const c of named) byName.set(nameOf(c.key), c.key);
  return (key) => (keys.has(key) ? key : (byName.get(nameOf(key)) ?? key));
}

/**
 * A retro board as a generic workspace.retro_board write should store it,
 * so the page draws every card it can. Never refuses.
 *
 *  - Each card gets the page's defaults (withCardDefaults).
 *  - A card whose column is named by its label goes to that column's key.
 *    A key the format itself holds stays as written, even one that isn't
 *    text, as the page matches `columnKey === key`.
 *  - A card grouped under no top-level card of its own column stands on its
 *    own again (its parent is missing, is itself grouped or sits in another
 *    column), as the page's Undo does for a card whose parent it takes back
 *    (withoutCards): the page draws grouping one level deep and within a
 *    column, so it would draw that card nowhere. Parents are matched within
 *    the column, as the page and retroCardCounts match them.
 */
export function withRetroCardDefaults(board: RetroBoard): RetroBoard {
  if (!Array.isArray(board.cards)) return board;
  const columns: readonly unknown[] = Array.isArray(board.format?.columns)
    ? board.format.columns
    : [];
  const keyOf = columnKeyReader(columns);
  const formatKeys = new Set<unknown>();
  for (const col of columns) {
    const key = typeof col === "object" && col !== null ? (col as { key?: unknown }).key : null;
    if (typeof key === "string" || typeof key === "number") formatKeys.add(key);
  }
  const cards = board.cards.map((card) => {
    const c = withCardDefaults(card);
    const written = (card as { columnKey?: unknown }).columnKey;
    const key = formatKeys.has(written) ? (written as string) : keyOf(c.columnKey);
    return key === c.columnKey ? c : { ...c, columnKey: key };
  });
  // Each column's top-level card ids: the cards the page draws grouped ones under.
  const tops = new Map<string, Set<string>>();
  for (const c of cards) {
    if (c.groupedWith) continue;
    const ids = tops.get(c.columnKey) ?? new Set<string>();
    ids.add(c.id);
    tops.set(c.columnKey, ids);
  }
  return {
    ...board,
    cards: cards.map((c) =>
      !c.groupedWith || tops.get(c.columnKey)?.has(c.groupedWith) ? c : { ...c, groupedWith: null }
    ),
  };
}

/**
 * `cards` with card `id` grouped under `parentId`, as the page's "Group
 * with…" does, or null when it can't be: the card or the parent is missing,
 * they are the same card, they sit in different columns, or the parent's
 * own chain leads back to the card (a loop, which an imported board can
 * hold). Cards already grouped under `id` move under `parentId` with it, as
 * a Lean Coffee merge moves them: grouping stays one level deep, so none of
 * them ends up under a grouped card, where the page never draws it.
 */
export function groupCardUnder<C extends CountedCard>(
  cards: readonly C[],
  id: string,
  parentId: string
): C[] | null {
  const child = cards.find((c) => c.id === id);
  const parent = cards.find((c) => c.id === parentId);
  if (!child || !parent || parent.id === id) return null;
  if (parent.columnKey !== child.columnKey) return null;
  let cursor: string | null = parent.groupedWith ?? null;
  const seen = new Set<string>([parent.id]);
  while (cursor) {
    if (cursor === id || seen.has(cursor)) return null;
    seen.add(cursor);
    cursor = cards.find((c) => c.id === cursor)?.groupedWith ?? null;
  }
  return cards.map((c) =>
    c.id === id || c.groupedWith === id ? { ...c, groupedWith: parentId } : c
  );
}
