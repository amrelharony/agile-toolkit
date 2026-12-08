/**
 * The Ice Breaker's play links (`/icebreaker/play#…`): a bingo round each
 * phone makes its own card from, and an escape chain's clues each player
 * reads their own seat's from. Built on the base's `hash-pack` (base64url
 * UTF-8 JSON after the `#`, so browsers never send it to the server), at
 * most 6,000 characters. They are not a room: nothing a phone does goes
 * anywhere, and they work with live rooms off.
 *
 * - **Bingo** `#bingo=` + `{v: 1, r, t?, w | b, s, f?}`: `r` the round id
 *   (8 characters of the codes' alphabet), `t` the title, `w` the words
 *   (9–40, each up to 32 characters) or `b` a built-in list's id (so a
 *   link to a built-in list is short enough for a QR code), `s` the size
 *   (3, 4 or 5) and `f` a free centre (5×5 only). A phone adds its card's
 *   code (`&c=`) and its marks (`&m=`, base 36) after the pack.
 * - **Clues** `#clues=` + `{v: 1, c, p}`: the chain and how many players.
 * - **Every read is hostile**: size first, then a strict shape (no unknown
 *   keys), every text through `cleanText`, words unique ignoring case and
 *   spaces, and enough words for the size.
 *
 * Pure and server-safe: no store, no React, no storage.
 */

import { cleanText } from "@/lib/realtime/sanitize";
import { packJson, unpackJson } from "@/lib/utils/hash-pack";
import {
  isBingoSize,
  isCardCode,
  isRoundId,
  marksFrom,
  freeSquare,
  wordsNeeded,
  type BingoSize,
} from "./bingo";
import { BINGO_WORD_MAX, bingoListById, type BingoListId } from "./bingo-lists";
import { isEscapeChainId, isEscapePlayers, type EscapeChainId } from "./escape-clues";

/** The longest pack, in base64url characters. */
export const PLAY_PACK_MAX_CHARS = 6000;
/** The play page's path. */
export const PLAY_PATH = "/icebreaker/play";
/** A bingo round's title, at most. */
export const BINGO_TITLE_MAX = 60;
/** A bingo round's words: at least, and at most. */
export const BINGO_PACK_WORDS = { min: 9, max: 40 } as const;

/** A bingo round as a phone reads it. */
export interface BingoPlay {
  r: string;
  title: string;
  words: string[];
  size: BingoSize;
  free: boolean;
  /** The built-in list the words are, when the link named one. */
  list?: BingoListId;
}

/** An escape chain's clues as a phone reads them. */
export interface CluesPlay {
  chain: EscapeChainId;
  players: number;
}

export type PlayHash =
  | {
      kind: "bingo";
      play: BingoPlay;
      /** The pack's own text, to write back with the card. */
      packed: string;
      /** The card's code, once this phone made one. */
      code: string | null;
      /** The marks' text, when it is the card's. */
      marks: string | null;
    }
  | { kind: "clues"; play: CluesPlay };

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const onlyKeys = (o: Record<string, unknown>, allowed: readonly string[]) =>
  Object.keys(o).every((k) => allowed.includes(k));

const wordKey = (w: string) => w.replace(/\s+/g, " ").trim().toLowerCase();

/* ── Bingo ───────────────────────────────────────────────────────────── */

/** What a bingo pack is made from: a round frozen on the host's page. */
export interface BingoPackSource {
  roundId: string;
  title: string;
  words: readonly string[];
  size: BingoSize;
  free: boolean;
  /** The built-in list the words came from, if they did. */
  list?: BingoListId;
}

/** Whether `words` are a built-in list's words exactly, in its order. */
function isBuiltInList(list: BingoListId | undefined, words: readonly string[]): boolean {
  const built = list ? bingoListById(list) : undefined;
  return (
    built !== undefined &&
    built.words.length === words.length &&
    built.words.every((w, i) => w === words[i])
  );
}

/**
 * A round packed for its card link, or null when it doesn't fit 6,000
 * characters. A round of a built-in list names the list; any other carries
 * its words.
 */
export function packBingo(src: BingoPackSource): string | null {
  const free = src.free && src.size === 5;
  const value: Record<string, unknown> = { v: 1, r: src.roundId };
  if (src.title) value.t = src.title;
  if (isBuiltInList(src.list, src.words)) value.b = src.list;
  else value.w = [...src.words];
  value.s = src.size;
  if (free) value.f = true;
  return packJson(value, PLAY_PACK_MAX_CHARS);
}

/** A bingo pack read back, or null for anything that isn't a whole, playable round. */
export function readBingoPack(text: string): BingoPlay | null {
  const o = obj(unpackJson(text, PLAY_PACK_MAX_CHARS));
  if (!o || !onlyKeys(o, ["v", "r", "t", "w", "b", "s", "f"]) || o.v !== 1) return null;
  if (!isRoundId(o.r) || !isBingoSize(o.s)) return null;
  if (o.f !== undefined && (o.f !== true || o.s !== 5)) return null;
  let title = "";
  if (o.t !== undefined) {
    const t = cleanText(o.t, BINGO_TITLE_MAX);
    if (t === null || (typeof o.t === "string" && o.t.trim().length > BINGO_TITLE_MAX)) return null;
    title = t;
  }
  const free = o.f === true;
  let words: string[];
  let list: BingoListId | undefined;
  if (o.b !== undefined) {
    if (o.w !== undefined) return null;
    const built = bingoListById(o.b);
    if (!built) return null;
    words = [...built.words];
    list = built.id;
  } else {
    if (!Array.isArray(o.w) || o.w.length < BINGO_PACK_WORDS.min) return null;
    if (o.w.length > BINGO_PACK_WORDS.max) return null;
    words = [];
    const keys = new Set<string>();
    for (const raw of o.w) {
      const w = cleanText(raw, BINGO_WORD_MAX);
      if (w === null || (raw as string).trim().replace(/\s+/g, " ").length > BINGO_WORD_MAX) {
        return null;
      }
      const k = wordKey(w);
      if (keys.has(k)) return null;
      keys.add(k);
      words.push(w);
    }
  }
  if (words.length < wordsNeeded(o.s, free)) return null;
  return { r: o.r, title, words, size: o.s, free, ...(list ? { list } : {}) };
}

/** A round's card link, or null when it can't be packed. */
export function bingoLink(origin: string, src: BingoPackSource): string | null {
  const packed = packBingo(src);
  return packed ? `${origin}${PLAY_PATH}#bingo=${packed}` : null;
}

/** The fragment that holds a phone's card: the pack, then its code and marks. */
export function cardHash(packed: string, code: string, marks: string): string {
  return `#bingo=${packed}&c=${code}&m=${marks}`;
}

/* ── Clues ───────────────────────────────────────────────────────────── */

/** An escape chain's clues packed for its link. */
export function packClues(chain: EscapeChainId, players: number): string | null {
  if (!isEscapePlayers(players)) return null;
  return packJson({ v: 1, c: chain, p: players }, PLAY_PACK_MAX_CHARS);
}

/** A clues pack read back, or null. */
export function readCluesPack(text: string): CluesPlay | null {
  const o = obj(unpackJson(text, PLAY_PACK_MAX_CHARS));
  if (!o || !onlyKeys(o, ["v", "c", "p"]) || o.v !== 1) return null;
  if (!isEscapeChainId(o.c) || !isEscapePlayers(o.p)) return null;
  return { chain: o.c, players: o.p };
}

/** The clue link for a chain and a number of players, or null. */
export function cluesLink(origin: string, chain: EscapeChainId, players: number): string | null {
  const packed = packClues(chain, players);
  return packed ? `${origin}${PLAY_PATH}#clues=${packed}` : null;
}

/* ── Reading a fragment ──────────────────────────────────────────────── */

/**
 * The play link in a fragment (`#bingo=…&c=…&m=…` or `#clues=…`), or null
 * when it holds no whole one. A card code or marks that don't fit the card
 * are dropped, so the phone makes a new card or starts unmarked.
 */
export function readPlayHash(hash: string): PlayHash | null {
  if (typeof hash !== "string" || hash.length > PLAY_PACK_MAX_CHARS + 64) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const bingo = params.get("bingo");
  const clues = params.get("clues");
  if (bingo !== null && clues === null) {
    const play = readBingoPack(bingo);
    if (!play) return null;
    const c = params.get("c");
    const code = c !== null && isCardCode(c) ? c : null;
    const m = params.get("m");
    const free = freeSquare(play.size, play.free);
    const marks =
      code !== null && m !== null && marksFrom(m, play.size * play.size, free) !== null ? m : null;
    return { kind: "bingo", play, packed: bingo, code, marks };
  }
  if (clues !== null && bingo === null) {
    const play = readCluesPack(clues);
    return play ? { kind: "clues", play } : null;
  }
  return null;
}

/**
 * A player's card from a pasted card link (anything with `#bingo=` in it),
 * or null when it holds no round or no card code yet.
 */
export function readCardLink(text: string): { play: BingoPlay; code: string } | null {
  if (typeof text !== "string") return null;
  const at = text.indexOf("#");
  if (at === -1) return null;
  const read = readPlayHash(text.slice(at).trim());
  return read?.kind === "bingo" && read.code ? { play: read.play, code: read.code } : null;
}
