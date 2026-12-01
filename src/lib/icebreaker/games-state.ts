/**
 * The Ice Breaker's games store (`agile-toolkit:icebreaker-games`, synced
 * like other tool stores): the team's own lists for the games (line-ups and
 * statements for Team Spectrum, bingo word lists and drawing words) and the
 * escape results, counts only. Kept apart from the settings store
 * (`agile-toolkit:icebreaker`), whose shape stays exactly as it was. The
 * team's Would You Rather pairs are quiz banks (workspace rows), not here.
 *
 * Every read goes through `normalizeIcebreakerGames`, because a synced or
 * hand-edited value can hold anything: rows are cut to the caps, texts are
 * cleaned of hidden characters (`shareableText`, the room's own rule) and
 * a line already in its list, ignoring case and spaces, is dropped.
 *
 * Pure and server-safe: the page's store is ./games-store, and Amr's
 * `add_lines` runs `planAddLines` on the synced copy over MCP.
 */

import { nanoid } from "nanoid";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { lineKey } from "@/lib/quiz/bank";
import { shareableText } from "@/lib/realtime/sanitize";
import { jsonBytes } from "@/lib/utils/json-bytes";

/** The store's name (`createPersistedStore`) and its key. */
export const ICEBREAKER_GAMES_STORE = "icebreaker-games";
export const ICEBREAKER_GAMES_STORE_KEY = `agile-toolkit:${ICEBREAKER_GAMES_STORE}`;

/** The caps on every list and text in the games store. */
export const ICEBREAKER_GAME_LIMITS = {
  lineups: 40,
  lineupEnd: 30,
  statements: 40,
  statement: 120,
  bingoLists: 10,
  bingoName: 40,
  bingoWordsMin: 9,
  bingoWords: 40,
  bingoWord: 32,
  drawWords: 100,
  drawWord: 32,
  escapeResults: 20,
  escapeLocks: 4,
  escapePlayersMin: 2,
  escapePlayersMax: 8,
  escapeHints: 8,
  /** An escape run's longest time, in seconds (a day). */
  escapeSeconds: 86_400,
  /** The most lines one add takes. */
  addLines: 40,
} as const;

export const ESCAPE_MODES = ["one-screen", "live"] as const;
export type EscapeMode = (typeof ESCAPE_MODES)[number];

/** A Team Spectrum line-up: two ends, such as "Early bird" and "Night owl". */
export interface IcebreakerLineup {
  id: string;
  a: string;
  b: string;
}

/** A Team Spectrum statement to agree or disagree with. */
export interface IcebreakerStatement {
  id: string;
  text: string;
}

/** A bingo word list, 9 to 40 words. */
export interface IcebreakerBingoList {
  id: string;
  name: string;
  words: string[];
}

/** A word to draw. */
export interface IcebreakerDrawWord {
  id: string;
  text: string;
}

/** One escape run's result: counts only, no names. */
export interface IcebreakerEscapeResult {
  id: string;
  chainId: string;
  mode: EscapeMode;
  players: number;
  seconds: number;
  hints: number;
  /** Per lock, how many answers were right (one screen: 1 or 0). */
  right: number[];
  /** Per lock, how many answered. */
  answered: number[];
  /** When it finished, ISO. */
  at: string;
}

export interface IcebreakerGamesState {
  lineups: IcebreakerLineup[];
  statements: IcebreakerStatement[];
  bingoLists: IcebreakerBingoList[];
  drawWords: IcebreakerDrawWord[];
  escapeResults: IcebreakerEscapeResult[];
}

export const GAMES_INITIAL: IcebreakerGamesState = {
  lineups: [],
  statements: [],
  bingoLists: [],
  drawWords: [],
  escapeResults: [],
};

/** A row's id: up to 64 letters, digits, '_' or '-' (an example's `example-` id included). */
export const GAME_LINE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const ID_PREFIX = {
  lineup: "lu_",
  statement: "st_",
  bingo: "bl_",
  draw: "dw_",
  escape: "er_",
} as const;

/** A new row's id for a list ("lu_" + nanoid(8) for a line-up). */
export function newGameLineId(kind: keyof typeof ID_PREFIX): string {
  return `${ID_PREFIX[kind]}${nanoid(8).replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/** One line of the host's own text, made safe to show and share: one line, no hidden characters, cut to `max`. */
export function cleanGameLine(text: unknown, max: number): string {
  return typeof text === "string" ? shareableText(text, max) : "";
}

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const validId = (v: unknown): v is string => typeof v === "string" && GAME_LINE_ID_RE.test(v);

const count = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : null;

/** Rows read one by one, with valid ids each once and texts each once (by `key`), up to `max`. */
function readRows<T extends { id: string }>(
  raw: unknown,
  max: number,
  read: (o: Record<string, unknown>) => T | null,
  key: (row: T) => string
): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const r of raw) {
    if (out.length >= max) break;
    const o = obj(r);
    if (!o || !validId(o.id) || ids.has(o.id)) continue;
    const row = read(o);
    if (!row) continue;
    const k = key(row);
    if (keys.has(k)) continue;
    ids.add(row.id);
    keys.add(k);
    out.push(row);
  }
  return out;
}

const L = ICEBREAKER_GAME_LIMITS;

/** A line-up's key: both ends, ignoring case and spaces, in either order. */
export function lineupKey(a: string, b: string): string {
  return [lineKey(a), lineKey(b)].sort().join("\u0000");
}

function readLineup(o: Record<string, unknown>): IcebreakerLineup | null {
  const a = cleanGameLine(o.a, L.lineupEnd);
  const b = cleanGameLine(o.b, L.lineupEnd);
  if (!a || !b || lineKey(a) === lineKey(b)) return null;
  return { id: o.id as string, a, b };
}

function readStatement(o: Record<string, unknown>): IcebreakerStatement | null {
  const text = cleanGameLine(o.text, L.statement);
  return text ? { id: o.id as string, text } : null;
}

/** A list's words, cleaned, each once ignoring case, at most `max`. */
function readWords(raw: unknown, wordMax: number, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const keys = new Set<string>();
  for (const w of raw) {
    if (out.length >= max) break;
    const word = cleanGameLine(w, wordMax);
    const k = lineKey(word);
    if (!word || keys.has(k)) continue;
    keys.add(k);
    out.push(word);
  }
  return out;
}

function readBingoList(o: Record<string, unknown>): IcebreakerBingoList | null {
  const name = cleanGameLine(o.name, L.bingoName);
  const words = readWords(o.words, L.bingoWord, L.bingoWords);
  if (!name || words.length < L.bingoWordsMin) return null;
  return { id: o.id as string, name, words };
}

function readDrawWord(o: Record<string, unknown>): IcebreakerDrawWord | null {
  const text = cleanGameLine(o.text, L.drawWord);
  return text ? { id: o.id as string, text } : null;
}

function readLockCounts(raw: unknown, max: number): number[] | null {
  if (!Array.isArray(raw) || raw.length !== L.escapeLocks) return null;
  const out = raw.map((v) => count(v, max));
  return out.every((v): v is number => v !== null) ? out : null;
}

function readEscapeResult(o: Record<string, unknown>): IcebreakerEscapeResult | null {
  if (typeof o.chainId !== "string" || !GAME_LINE_ID_RE.test(o.chainId)) return null;
  if (o.mode !== "one-screen" && o.mode !== "live") return null;
  const players = count(o.players, L.escapePlayersMax);
  const seconds = count(o.seconds, L.escapeSeconds);
  const hints = count(o.hints, L.escapeHints);
  if (players === null || players < L.escapePlayersMin || seconds === null || hints === null) {
    return null;
  }
  // Live, a lock's counts can reach the room's size; 999 is the counts' cap.
  const answered = readLockCounts(o.answered, 999);
  const right = readLockCounts(o.right, 999);
  if (!answered || !right || right.some((r, i) => r > answered[i])) return null;
  if (typeof o.at !== "string" || Number.isNaN(Date.parse(o.at))) return null;
  return {
    id: o.id as string,
    chainId: o.chainId,
    mode: o.mode,
    players,
    seconds,
    hints,
    right,
    answered,
    at: o.at,
  };
}

/** The games store made safe to read: every list cleaned and cut to its caps. */
export function normalizeIcebreakerGames(raw: unknown): IcebreakerGamesState {
  const r = obj(raw) ?? {};
  const escapeResults = readRows(r.escapeResults, Infinity, readEscapeResult, (x) => x.id)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, L.escapeResults);
  return {
    lineups: readRows(r.lineups, L.lineups, readLineup, (x) => lineupKey(x.a, x.b)),
    statements: readRows(r.statements, L.statements, readStatement, (x) => lineKey(x.text)),
    bingoLists: readRows(r.bingoLists, L.bingoLists, readBingoList, (x) => lineKey(x.name)),
    drawWords: readRows(r.drawWords, L.drawWords, readDrawWord, (x) => lineKey(x.text)),
    escapeResults,
  };
}

/** Whether the store still fits a tool store's size (`USER_STATE_BLOB_MAX_BYTES`). */
export function icebreakerGamesFit(state: IcebreakerGamesState): boolean {
  return jsonBytes(state) <= USER_STATE_BLOB_MAX_BYTES;
}

/* ── Adding and removing lines ───────────────────────────────────────── */

/** The team's lists that take lines. */
export const GAME_LISTS = ["lineup", "statement", "bingo", "draw"] as const;
export type GameList = (typeof GAME_LISTS)[number];

/** A list's name in a sentence. */
export const GAME_LIST_NAME: Readonly<Record<GameList, string>> = Object.freeze({
  lineup: "line-ups",
  statement: "statements",
  bingo: "bingo words",
  draw: "drawing words",
});

/** A line to add: text, or two ends for a line-up. */
export type GameLineInput = string | { a: string; b: string };

export type SkipReason = "empty" | "too long" | "same ends" | "already in the list" | "full";

export interface AddLinesPlan {
  /** How many lines went in. */
  added: number;
  /** The new rows' ids, in order (for Undo). */
  ids: string[];
  /** Lines left out, with why. */
  skipped: { line: string; why: SkipReason }[];
  /** The bingo list the words went into (bingo only). */
  bingoListId?: string;
  next: IcebreakerGamesState;
}

export type AddLinesRefusal = { refused: string };

const lineText = (line: GameLineInput) =>
  typeof line === "string" ? line : `${line.a} / ${line.b}`;

/** Said when a bingo list would hold fewer than 9 words. */
export const TOO_FEW_BINGO_WORDS = `A bingo list needs at least ${L.bingoWordsMin} words. Nothing was added.`;
/** Said when nothing new would go in. */
export const NOTHING_NEW =
  "Every line is already in the list, empty or too long. Nothing was added.";
/** Said when the list is full. */
export const LIST_FULL = "That list is full. Remove some lines first. Nothing was added.";
/** Said when the store would pass its size. */
export const GAMES_TOO_BIG =
  "The game lists are too big to save more. Remove some lines first. Nothing was added.";

/**
 * Add lines to one of the team's lists, in order: each cleaned, a line
 * already in the list (ignoring case and spaces) or repeated in the add
 * left out, and the rest up to the list's cap. A bingo add goes to the list
 * named `listName` (ignoring case), or starts it (it then needs 9 words);
 * without a name, to the only list there is. Refused (nothing changes) when
 * nothing new would go in, the list is full, a new bingo list is too short,
 * or the store would pass its size.
 */
export function planAddLines(
  state: IcebreakerGamesState,
  list: GameList,
  lines: readonly GameLineInput[],
  opts: { listName?: string; makeId?: (kind: keyof typeof ID_PREFIX) => string } = {}
): AddLinesPlan | AddLinesRefusal {
  const makeId = opts.makeId ?? newGameLineId;
  const skipped: AddLinesPlan["skipped"] = [];
  const ids: string[] = [];
  const skip = (line: GameLineInput, why: SkipReason) =>
    skipped.push({ line: cutForReport(lineText(line)), why });

  if (list === "lineup") {
    const keys = new Set(state.lineups.map((x) => lineupKey(x.a, x.b)));
    const rows = [...state.lineups];
    for (const line of lines.slice(0, L.addLines)) {
      if (typeof line === "string") {
        skip(line, "empty");
        continue;
      }
      const a = cleanGameLine(line.a, Infinity);
      const b = cleanGameLine(line.b, Infinity);
      if (!a || !b) skip(line, "empty");
      else if (a.length > L.lineupEnd || b.length > L.lineupEnd) skip(line, "too long");
      else if (lineKey(a) === lineKey(b)) skip(line, "same ends");
      else if (keys.has(lineupKey(a, b))) skip(line, "already in the list");
      else if (rows.length >= L.lineups) skip(line, "full");
      else {
        const id = makeId("lineup");
        keys.add(lineupKey(a, b));
        rows.push({ id, a, b });
        ids.push(id);
      }
    }
    return finish(
      state,
      { ...state, lineups: rows },
      ids,
      skipped,
      state.lineups.length,
      L.lineups
    );
  }

  if (list === "statement" || list === "draw") {
    const max = list === "statement" ? L.statement : L.drawWord;
    const cap = list === "statement" ? L.statements : L.drawWords;
    const current = list === "statement" ? state.statements : state.drawWords;
    const keys = new Set(current.map((x) => lineKey(x.text)));
    const rows = [...current];
    for (const line of lines.slice(0, L.addLines)) {
      const text = typeof line === "string" ? cleanGameLine(line, Infinity) : "";
      if (!text) skip(line, "empty");
      else if (text.length > max) skip(line, "too long");
      else if (keys.has(lineKey(text))) skip(line, "already in the list");
      else if (rows.length >= cap) skip(line, "full");
      else {
        const id = makeId(list);
        keys.add(lineKey(text));
        rows.push({ id, text });
        ids.push(id);
      }
    }
    const next =
      list === "statement" ? { ...state, statements: rows } : { ...state, drawWords: rows };
    return finish(state, next, ids, skipped, current.length, cap);
  }

  // Bingo: one list, named or the only one.
  const name = opts.listName ? cleanGameLine(opts.listName, L.bingoName) : "";
  const target = name
    ? state.bingoLists.find((x) => lineKey(x.name) === lineKey(name))
    : state.bingoLists.length === 1
      ? state.bingoLists[0]
      : undefined;
  if (!target && !name) {
    return {
      refused:
        state.bingoLists.length === 0
          ? "Give the new bingo list a name. Nothing was added."
          : "Say which bingo list the words go in. Nothing was added.",
    };
  }
  if (!target && state.bingoLists.length >= L.bingoLists) {
    return { refused: "There are already 10 bingo lists. Remove one first. Nothing was added." };
  }
  const words = target ? [...target.words] : [];
  const keys = new Set(words.map(lineKey));
  const before = words.length;
  for (const line of lines.slice(0, L.addLines)) {
    const word = typeof line === "string" ? cleanGameLine(line, Infinity) : "";
    if (!word) skip(line, "empty");
    else if (word.length > L.bingoWord) skip(line, "too long");
    else if (keys.has(lineKey(word))) skip(line, "already in the list");
    else if (words.length >= L.bingoWords) skip(line, "full");
    else {
      keys.add(lineKey(word));
      words.push(word);
    }
  }
  const added = words.length - before;
  if (added === 0) return { refused: before >= L.bingoWords ? LIST_FULL : NOTHING_NEW };
  if (words.length < L.bingoWordsMin) return { refused: TOO_FEW_BINGO_WORDS };
  const id = target?.id ?? makeId("bingo");
  const row: IcebreakerBingoList = { id, name: target?.name ?? name, words };
  const next = {
    ...state,
    bingoLists: target
      ? state.bingoLists.map((x) => (x.id === id ? row : x))
      : [...state.bingoLists, row],
  };
  if (!icebreakerGamesFit(next)) return { refused: GAMES_TOO_BIG };
  return { added, ids: [], skipped, bingoListId: id, next };
}

function finish(
  state: IcebreakerGamesState,
  next: IcebreakerGamesState,
  ids: string[],
  skipped: AddLinesPlan["skipped"],
  before: number,
  cap: number
): AddLinesPlan | AddLinesRefusal {
  if (ids.length === 0) return { refused: before >= cap ? LIST_FULL : NOTHING_NEW };
  if (!icebreakerGamesFit(next)) return { refused: GAMES_TOO_BIG };
  return { added: ids.length, ids, skipped, next };
}

/** A skipped line as a verb reports it: short enough to read back. */
function cutForReport(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
}

/** The store without the rows `ids` of a list (line-ups, statements or drawing words). */
export function withoutLines(
  state: IcebreakerGamesState,
  list: Exclude<GameList, "bingo">,
  ids: readonly string[]
): IcebreakerGamesState {
  const drop = new Set(ids);
  if (list === "lineup") return { ...state, lineups: state.lineups.filter((x) => !drop.has(x.id)) };
  if (list === "statement") {
    return { ...state, statements: state.statements.filter((x) => !drop.has(x.id)) };
  }
  return { ...state, drawWords: state.drawWords.filter((x) => !drop.has(x.id)) };
}
