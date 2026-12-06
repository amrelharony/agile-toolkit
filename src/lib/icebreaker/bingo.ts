/**
 * Bingo cards for the Ice Breaker's Agile Jargon Bingo: each card is laid
 * out from the round and the card's own code, so the phone that made a card
 * (from a card link) and the host's page that checks it ("Check a card", or
 * the printed cards) lay out the very same card from the same two strings.
 *
 * - A round id is 8 characters and a card code 6, both from the visitor
 *   codes' alphabet (no 0, O, 1, I or L), made with the browser's crypto.
 * - A card shuffles the round's words with `createRng(hashSeed(r + code))`
 *   and takes the first size² of them (one fewer with a free centre on 5×5).
 * - A line is a row, a column or a diagonal; the free centre counts as
 *   marked. A phone keeps its marks as a bitmask in base 36.
 *
 * Pure and server-safe: no React, no store, no storage.
 */

import { plural } from "@/lib/charts/chart-text";
import { lineKey } from "@/lib/quiz/bank";
import { codeCharacters } from "@/lib/realtime/visitor-code";
import { VISITOR_CODE_ALPHABET } from "@/lib/realtime/visitor-rooms";
import { createRng, hashSeed, shuffle } from "@/lib/utils/random";

export const BINGO_SIZES = [3, 4, 5] as const;
export type BingoSize = (typeof BINGO_SIZES)[number];

/** A round id's length. */
export const ROUND_ID_LENGTH = 8;
/** A card code's length. */
export const CARD_CODE_LENGTH = 6;
/** The most cards Print cards makes at once. */
export const BINGO_PRINT_MAX = 40;

const ALPHABET = VISITOR_CODE_ALPHABET;
const ROUND_ID_RE = new RegExp(`^[${ALPHABET}]{${ROUND_ID_LENGTH}}$`);
const CARD_CODE_RE = new RegExp(`^[${ALPHABET}]{${CARD_CODE_LENGTH}}$`);

export function isBingoSize(v: unknown): v is BingoSize {
  return v === 3 || v === 4 || v === 5;
}

export function isRoundId(v: unknown): v is string {
  return typeof v === "string" && ROUND_ID_RE.test(v);
}

export function isCardCode(v: unknown): v is string {
  return typeof v === "string" && CARD_CODE_RE.test(v);
}

/** Whether a card of this size has a free centre: only 5×5, and only when asked. */
export function hasFreeCentre(size: BingoSize, free: boolean): boolean {
  return free && size === 5;
}

/** How many words a card needs: size², one fewer with a free centre. */
export function wordsNeeded(size: BingoSize, free: boolean): number {
  return size * size - (hasFreeCentre(size, free) ? 1 : 0);
}

/** The free centre's square, or -1 when there is none. */
export function freeSquare(size: BingoSize, free: boolean): number {
  return hasFreeCentre(size, free) ? Math.floor((size * size) / 2) : -1;
}

/** `n` random characters of the codes' alphabet, from crypto when there is one. */
function randomCode(n: number): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  const max = Math.floor(2 ** 32 / ALPHABET.length) * ALPHABET.length;
  let out = "";
  while (out.length < n) {
    const v =
      c && typeof c.getRandomValues === "function"
        ? c.getRandomValues(new Uint32Array(1))[0]
        : Math.floor(Math.random() * 2 ** 32);
    // Values past the last whole run of the alphabet would favour its start.
    if (v >= max) continue;
    out += ALPHABET[v % ALPHABET.length];
  }
  return out;
}

/** A new round id: 8 characters of the codes' alphabet. */
export function newRoundId(): string {
  return randomCode(ROUND_ID_LENGTH);
}

/** A new card code: 6 characters of the codes' alphabet. */
export function newCardCode(): string {
  return randomCode(CARD_CODE_LENGTH);
}

/**
 * The codes of a round's printed cards: `count` (1–40) different codes,
 * the same every time for the same round, so a second print gives the same
 * cards. Each lays out like a phone's card with that code.
 */
export function printCardCodes(roundId: string, count: number): string[] {
  const want = Math.max(1, Math.min(BINGO_PRINT_MAX, Math.floor(count) || 1));
  const rng = createRng(hashSeed(`${roundId}:print`));
  const codes: string[] = [];
  while (codes.length < want) {
    let code = "";
    for (let i = 0; i < CARD_CODE_LENGTH; i++)
      code += ALPHABET[Math.floor(rng() * ALPHABET.length)];
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** A card code as typed or read aloud (spaces, dashes and case forgiven), or null when it isn't one. */
export function readCardCode(raw: string): string | null {
  const code = codeCharacters(String(raw ?? ""));
  return isCardCode(code) ? code : null;
}

/** What a card is laid out from. */
export interface BingoSource {
  /** The round id. */
  r: string;
  words: readonly string[];
  size: BingoSize;
  free: boolean;
}

/**
 * The card for `code`: size² squares, row by row, each a word, or null for
 * the free centre. The same round and code always give the same card.
 */
export function bingoCard(src: BingoSource, code: string): (string | null)[] {
  const rng = createRng(hashSeed(src.r + code));
  const picked = shuffle(src.words, rng).slice(0, wordsNeeded(src.size, src.free));
  const free = freeSquare(src.size, src.free);
  const squares: (string | null)[] = [];
  let next = 0;
  for (let i = 0; i < src.size * src.size; i++) {
    squares.push(i === free ? null : (picked[next++] ?? null));
  }
  return squares;
}

export interface BingoLine {
  /** "row 2", "column 3", "the diagonal from the top left". */
  name: string;
  squares: number[];
}

/** Every line of a card: rows, then columns, then the two diagonals. */
export function bingoLines(size: BingoSize): BingoLine[] {
  const lines: BingoLine[] = [];
  const range = Array.from({ length: size }, (_, i) => i);
  for (const r of range)
    lines.push({ name: `row ${r + 1}`, squares: range.map((c) => r * size + c) });
  for (const c of range) {
    lines.push({ name: `column ${c + 1}`, squares: range.map((r) => r * size + c) });
  }
  lines.push({ name: "the diagonal from the top left", squares: range.map((i) => i * size + i) });
  lines.push({
    name: "the diagonal from the top right",
    squares: range.map((i) => i * size + (size - 1 - i)),
  });
  return lines;
}

/** Where a card stands: the first full line, if any, and the fewest squares left on any line. */
export interface BingoStanding {
  /** The first full line's name, or null. */
  line: string | null;
  /** The fewest unmarked squares on any line (0 with a full line). */
  left: number;
}

/** How a card stands given which squares are marked (the free centre always counts). */
export function bingoStanding(
  size: BingoSize,
  marked: readonly boolean[],
  free: number = -1
): BingoStanding {
  let line: string | null = null;
  let left: number = size;
  for (const l of bingoLines(size)) {
    const open = l.squares.filter((i) => i !== free && !marked[i]).length;
    if (open === 0 && line === null) line = l.name;
    left = Math.min(left, open);
  }
  return { line, left };
}

/** "Bingo on row 2." or "3 squares left on the closest line." */
export function standingText(s: BingoStanding): string {
  return s.line ? `Bingo on ${s.line}.` : `${plural(s.left, "square")} left on the closest line.`;
}

/** The squares of a card whose word has been called (ignoring case and spaces). */
export function calledSquares(
  card: readonly (string | null)[],
  called: readonly string[]
): boolean[] {
  const keys = new Set(called.map(lineKey));
  return card.map((w) => w !== null && keys.has(lineKey(w)));
}

/** A card checked against the words called so far. */
export function checkCard(
  src: BingoSource,
  code: string,
  called: readonly string[]
): BingoStanding & { card: (string | null)[] } {
  const card = bingoCard(src, code);
  const standing = bingoStanding(
    src.size,
    calledSquares(card, called),
    freeSquare(src.size, src.free)
  );
  return { ...standing, card };
}

/* ── A phone's marks ─────────────────────────────────────────────────── */

/** Marks as a bitmask in base 36 ("0" for none); the free centre is never a mark. */
export function marksText(marked: readonly boolean[], free: number = -1): string {
  let bits = 0;
  marked.forEach((m, i) => {
    if (m && i !== free) bits += 2 ** i;
  });
  return bits.toString(36);
}

/**
 * Marks read back from their base-36 text for a card of `squares` squares,
 * or null when the text isn't one (not base 36, or a square past the card).
 */
export function marksFrom(text: string, squares: number, free: number = -1): boolean[] | null {
  if (typeof text !== "string" || !/^[0-9a-z]{1,6}$/.test(text)) return null;
  const bits = parseInt(text, 36);
  if (!Number.isSafeInteger(bits) || bits < 0 || bits >= 2 ** squares) return null;
  return Array.from(
    { length: squares },
    (_, i) => i !== free && Math.floor(bits / 2 ** i) % 2 === 1
  );
}

/* ── Printed cards ───────────────────────────────────────────────────── */

/** A table cell: one line, pipes escaped. */
const cell = (v: string) => v.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();

/**
 * Printed cards as Markdown: one table per card, headed by the round's
 * title and the card's code (which Check a card takes).
 */
export function printedCardsMarkdown(
  src: BingoSource & { title: string },
  codes: readonly string[]
): string {
  const head = Array.from({ length: src.size }, () => " ").join(" | ");
  const rule = Array.from({ length: src.size }, () => "---").join(" | ");
  const title = cell(src.title) || "Bingo";
  const out: string[] = [];
  for (const code of codes) {
    const card = bingoCard(src, code);
    out.push(`## ${title}: card ${code}`, "", `| ${head} |`, `| ${rule} |`);
    for (let r = 0; r < src.size; r++) {
      const row = card
        .slice(r * src.size, (r + 1) * src.size)
        .map((w) => (w === null ? "Free" : cell(w)));
      out.push(`| ${row.join(" | ")} |`);
    }
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}
