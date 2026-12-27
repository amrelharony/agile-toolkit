/**
 * Recurring themes across past retros (Retro Actions): what keeps coming
 * up, retro after retro, and what came back after the action for it was
 * done.
 *
 * A theme is a word (stop words dropped, light stemming, as the board's
 * common words: retro/themes) that cards in three or more archived retros
 * use. Each card joins one theme at most, the one spread over the most
 * retros, so no card is counted twice. Amr can name the themes instead
 * (retro-actions.themes); his groups are read through the same rules (three
 * retros or more, cards from the boards only), and these keyword themes
 * are his fallback.
 *
 * A theme "came back after done" when it was raised again after the last
 * action on it was finished: ticked, finished in the tool it was sent to, or
 * done on a carried copy. Raised means a card on a later retro, one archived
 * after both that day and the retro the action was finished on; that retro
 * (often still current when the action is ticked) is where the theme was
 * dealt with, not where it came back. A card in a good-news column (Glad,
 * Liked, Keep, or a team's own such as "Went well") says it is going well, so
 * it raises nothing, unless it is an action. A carried-over copy is the same
 * action, not the theme coming back, so copies are left out.
 *
 * Pure: the caller passes the boards, and how to look up what was sent on.
 */

import type { RetroBoard, RetroCard } from "@/lib/stores/workspace-types";
import { RETRO_ARCHIVE_LIMIT, pastRetros } from "@/app/(tools)/retro/archive";
import { cardWords, stem, withoutLinks } from "@/app/(tools)/retro/themes";
import { isExampleId } from "@/lib/utils/example-id";
import { savedDay } from "@/lib/utils/formatters";
import {
  actionFinisher,
  closedAfter,
  type ActionFinish,
  type FollowThroughOptions,
} from "./actions";
import { isGoodNewsColumn } from "./columns";
import { isOverallRetro } from "./overall-format";

/** Retros a theme has to come up in. */
export const RECURRING_MIN_RETROS = 3;
/** Themes shown at most. */
export const RECURRING_THEMES_MAX = 10;
/** Cards Amr reads at most (the newest ones). */
export const THEME_CARDS_MAX = 400;
/** Characters of each card Amr reads. */
export const THEME_CARD_TEXT_MAX = 100;

/** A card as the theme finder reads it. */
export interface ThemeCard {
  id: string;
  /** Which retro it is on (a board id, or Amr's retro number). */
  retro: string;
  text: string;
}

export interface KeywordGroup {
  /** The word as the cards spell it most often. */
  name: string;
  cardIds: string[];
  /** The retros its cards are on, in the order given. */
  retros: string[];
}

/** The spelling used most; ties go to the shorter, then the alphabetically first. */
function displayForm(forms: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const f of forms) counts.set(f, (counts.get(f) ?? 0) + 1);
  return Array.from(counts.entries()).sort(
    (a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0])
  )[0][0];
}

/**
 * Words that cards in `minRetros` or more retros share, most retros first
 * (then most cards, then alphabetically). Each card joins one theme at
 * most, so a word whose cards were all taken drops out. `retroOrder` gives
 * the retros' order for each theme's list (default: as the cards come).
 */
export function keywordRecurring(
  cards: readonly ThemeCard[],
  {
    minRetros = RECURRING_MIN_RETROS,
    max = RECURRING_THEMES_MAX,
  }: { minRetros?: number; max?: number } = {}
): KeywordGroup[] {
  const order = new Map<string, number>();
  const byStem = new Map<string, { cards: ThemeCard[]; forms: string[] }>();
  for (const card of cards) {
    if (!order.has(card.retro)) order.set(card.retro, order.size);
    const seen = new Set<string>();
    for (const word of cardWords(withoutLinks(card.text))) {
      const s = stem(word);
      const entry = byStem.get(s) ?? { cards: [], forms: [] };
      entry.forms.push(word);
      if (!seen.has(s)) {
        entry.cards.push(card);
        seen.add(s);
      }
      byStem.set(s, entry);
    }
  }
  const taken = new Set<string>();
  const out: KeywordGroup[] = [];
  while (out.length < max) {
    let best: { stem: string; cards: ThemeCard[]; retros: number } | null = null;
    for (const [s, entry] of Array.from(byStem.entries())) {
      const free = entry.cards.filter((c) => !taken.has(c.id));
      const retros = new Set(free.map((c) => c.retro)).size;
      if (retros < minRetros) continue;
      const better =
        !best ||
        retros > best.retros ||
        (retros === best.retros &&
          (free.length > best.cards.length ||
            (free.length === best.cards.length && s < best.stem)));
      if (better) best = { stem: s, cards: free, retros };
    }
    if (!best) break;
    const chosen = best;
    for (const c of chosen.cards) taken.add(c.id);
    const retros = Array.from(new Set(chosen.cards.map((c) => c.retro))).sort(
      (a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)
    );
    out.push({
      name: displayForm(byStem.get(chosen.stem)?.forms ?? [chosen.stem]),
      cardIds: chosen.cards.map((c) => c.id),
      retros,
    });
  }
  return out;
}

/* ── Across the boards ─────────────────────────────────────────────── */

/** A card on an archived retro, with where it sits. */
export interface ArchivedCard {
  card: RetroCard;
  board: RetroBoard;
}

/**
 * The team's own past retros: overall retros are left out, so other teams'
 * cards never read as this team's recurring problems (Retro Actions still
 * lists an overall retro's actions).
 */
function teamRetros(boards: readonly RetroBoard[]): RetroBoard[] {
  return pastRetros(boards).filter((b) => !isOverallRetro(b));
}

/**
 * The past retros' cards a theme can come from, oldest retro first: the
 * team's own cards with text (example cards on a real board left out),
 * without carried-over copies. At most the latest RETRO_ARCHIVE_LIMIT retros,
 * overall retros left out.
 */
export function archivedCards(boards: readonly RetroBoard[]): ArchivedCard[] {
  const past = teamRetros(boards).slice(0, RETRO_ARCHIVE_LIMIT).reverse();
  const out: ArchivedCard[] = [];
  for (const board of past) {
    const example = isExampleId(board.id);
    for (const card of board.cards) {
      if (!card.text.trim() || card.carriedFrom) continue;
      if (!example && isExampleId(card.id)) continue;
      out.push({ card, board });
    }
  }
  return out;
}

export interface CameBack {
  /** The last action on the theme to be finished. */
  actionId: string;
  actionText: string;
  /** The day (YYYY-MM-DD) or time it was finished. */
  doneAt: string;
  /** The first retro the theme came up in after that. */
  boardId: string;
  archivedAt: string;
}

export interface RecurringTheme {
  name: string;
  /** Its cards, oldest retro first. */
  cardIds: string[];
  /** The retros it came up in, oldest first. */
  boardIds: string[];
  /** Came back after its last action was done; null when it didn't. */
  cameBack: CameBack | null;
}

/** Whether a card praises: it sits in a column for good news and isn't an action. */
function isPraise({ card, board }: ArchivedCard): boolean {
  if (card.isActionItem) return false;
  const columns = Array.isArray(board.format?.columns) ? board.format.columns : [];
  const column = columns.find((c) => c?.key === card.columnKey);
  return isGoodNewsColumn(column ?? { key: card.columnKey });
}

/**
 * Whether a theme came back after done: raised again on a retro archived
 * after its last finished action, and after the retro that action was
 * finished on. Cards on that retro never count, even when the action was
 * ticked before it was archived: they are the theme being raised, not
 * coming back. Only the last action counts, so a theme whose latest fix
 * held stops being flagged. An action finished on an unknown day can't be
 * placed before or after a retro, so it flags nothing.
 */
export function cameBackAfterDone(
  items: readonly ArchivedCard[],
  finish: (card: RetroCard, board: RetroBoard) => ActionFinish
): CameBack | null {
  let last: { card: RetroCard; on: string; at: string } | null = null;
  for (const { card, board } of items) {
    if (!card.isActionItem) continue;
    const { on, board: finishedOn = board } = finish(card, board);
    if (!on) continue;
    if (!last || new Date(on).getTime() > new Date(last.on).getTime()) {
      last = { card, on, at: finishedOn.archivedAt ?? "" };
    }
  }
  if (!last || !last.at) return null;
  const { card, on, at } = last;
  const again = items
    .filter((i) => !isPraise(i) && (i.board.archivedAt ?? "") > at && closedAfter(i.board, on))
    .sort((a, b) => (a.board.archivedAt ?? "").localeCompare(b.board.archivedAt ?? ""))[0];
  return again
    ? {
        actionId: card.id,
        actionText: card.text,
        doneAt: on,
        boardId: again.board.id,
        archivedAt: again.board.archivedAt ?? "",
      }
    : null;
}

/**
 * A group of card ids (keywords' or Amr's) read against the boards: only
 * cards the archives hold, each once, and only when they span
 * `minRetros` retros. Null otherwise.
 */
export function themeOf(
  name: string,
  cardIds: readonly string[],
  byId: ReadonlyMap<string, ArchivedCard>,
  finish: (card: RetroCard, board: RetroBoard) => ActionFinish,
  minRetros: number = RECURRING_MIN_RETROS
): RecurringTheme | null {
  const items: ArchivedCard[] = [];
  const seen = new Set<string>();
  for (const id of cardIds) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    items.push(item);
  }
  items.sort((a, b) => (a.board.archivedAt ?? "").localeCompare(b.board.archivedAt ?? ""));
  const boardIds = Array.from(new Set(items.map((i) => i.board.id)));
  if (boardIds.length < minRetros) return null;
  return {
    name: name.trim(),
    cardIds: items.map((i) => i.card.id),
    boardIds,
    cameBack: cameBackAfterDone(items, finish),
  };
}

/**
 * The keyword themes across the archived retros, most retros first. Pass
 * `targetDone` and `targetDoneOn` so an action finished where it was sent
 * counts as finished.
 */
export function recurringThemes(
  boards: readonly RetroBoard[],
  { max = RECURRING_THEMES_MAX, ...opts }: { max?: number } & FollowThroughOptions = {}
): RecurringTheme[] {
  const cards = archivedCards(boards);
  const byId = new Map(cards.map((c) => [c.card.id, c]));
  const finish = actionFinisher(boards, opts);
  return keywordRecurring(
    cards.map(({ card, board }) => ({ id: card.id, retro: board.id, text: card.text })),
    { max }
  ).flatMap((g) => {
    const t = themeOf(g.name, g.cardIds, byId, finish);
    return t ? [t] : [];
  });
}

/** The team's archived retros (overall ones left out), for "not enough retros yet" (below RECURRING_MIN_RETROS). */
export function archivedRetroCount(boards: readonly RetroBoard[]): number {
  return Math.min(teamRetros(boards).length, RETRO_ARCHIVE_LIMIT);
}

/* ── What Amr reads ────────────────────────────────────────────────── */

export interface ThemesInput {
  retros: { n: number; date: string }[];
  cards: { id: string; r: number; text: string }[];
}

/**
 * The archived cards as Amr's task takes them: each retro numbered from 1
 * (oldest) with its date, each card by a short id ("c1"…) with its retro's
 * number and its text cut to THEME_CARD_TEXT_MAX, the newest
 * THEME_CARDS_MAX cards that fit in THEMES_INPUT_BYTES. `ids` maps the
 * short ids back to the cards.
 */
export function themesInput(
  boards: readonly RetroBoard[],
  budget: number = THEMES_INPUT_BYTES
): {
  input: ThemesInput;
  ids: Map<string, string>;
} {
  const all = archivedCards(boards);
  // The newest cards first, while they fit the request: a team writing in a
  // script of two or three bytes a letter gets fewer cards, not a refusal.
  const cards: ArchivedCard[] = [];
  let bytes = 0;
  for (let i = all.length - 1; i >= 0 && cards.length < THEME_CARDS_MAX; i--) {
    const size = utf8Bytes(clip(all[i].card.text)) + CARD_OVERHEAD_BYTES;
    if (bytes + size > budget) break;
    bytes += size;
    cards.unshift(all[i]);
  }
  const numbers = new Map<string, number>();
  const retros: ThemesInput["retros"] = [];
  for (const { board } of cards) {
    if (numbers.has(board.id)) continue;
    numbers.set(board.id, retros.length + 1);
    retros.push({ n: retros.length + 1, date: savedDay(board.archivedAt ?? "") });
  }
  const ids = new Map<string, string>();
  const list = cards.map(({ card, board }, i) => {
    const short = `c${i + 1}`;
    ids.set(short, card.id);
    return { id: short, r: numbers.get(board.id) ?? 1, text: clip(card.text) };
  });
  return { input: { retros, cards: list }, ids };
}

/**
 * The cards' share of Amr's request, in bytes: under the visitor route's
 * 64 KB body cap with room for the retros' dates and the envelope.
 */
export const THEMES_INPUT_BYTES = 56_000;

/** What one card adds besides its text: `{"id":"c400","r":52,"text":""},`. */
const CARD_OVERHEAD_BYTES = 32;

/** One line of a card, cut to THEME_CARD_TEXT_MAX. */
function clip(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > THEME_CARD_TEXT_MAX ? `${t.slice(0, THEME_CARD_TEXT_MAX - 1)}…` : t;
}

/** The text's UTF-8 size (JSON escapes aside, which plain card text rarely needs). */
function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * Amr's themes read against the boards: short ids mapped back, unknown ones
 * dropped, and a theme kept only when its cards span three retros or more.
 */
export function themesFromAi(
  boards: readonly RetroBoard[],
  ids: ReadonlyMap<string, string>,
  themes: readonly { name: string; cardIds: readonly string[] }[],
  opts: FollowThroughOptions = {}
): RecurringTheme[] {
  const byId = new Map(archivedCards(boards).map((c) => [c.card.id, c]));
  const finish = actionFinisher(boards, opts);
  const used = new Set<string>();
  const out: RecurringTheme[] = [];
  for (const t of themes) {
    const real = t.cardIds
      .map((s) => ids.get(s))
      .filter((id): id is string => typeof id === "string" && !used.has(id));
    const theme = themeOf(t.name, real, byId, finish);
    if (!theme || !theme.name) continue;
    for (const id of theme.cardIds) used.add(id);
    out.push(theme);
    if (out.length >= RECURRING_THEMES_MAX) break;
  }
  return out;
}
