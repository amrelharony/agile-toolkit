/**
 * Plain text pasted on the board (not a copy of the board's own objects,
 * lib/whiteboard/clipboard), read as what it most likely is:
 *
 *   - a link on its own: one object for it (the canvas makes an embed of
 *     a YouTube, Loom or Figma link, a card holding any other);
 *   - a block of tab- or comma-separated rows (a spreadsheet's copy, a
 *     CSV file's text): a table. At least 2 rows and 2 columns with
 *     something in them, every row as wide as the first, so one line with
 *     a tab or a comma in it stays a note. Commas that are each followed
 *     by a space or inside a number read as sentences ("Closed 1,024
 *     tickets, mostly bugs"), not cells, and a list whose labels have a
 *     tab after them (Word's, Outlook's, TextEdit's) is a list;
 *   - anything else: a sticky per line, bullets and numbering taken off
 *     and blank lines dropped, PASTE_LINES_MAX of them at most.
 *
 * Pure. The canvas builds the objects (its lib/paste-objects) and lays
 * them out where the paste goes.
 */

import { parseCsv } from "@/lib/utils/csv";
import { tableDelimiter } from "./csv-to-table";
import { MAX_TEXT_LEN } from "./object-validator";

/** The most stickies one paste makes. */
export const PASTE_LINES_MAX = 100;
/** A pasted table's limits, the validator's: peers drop a larger one. */
export const PASTE_TABLE_MAX_ROWS = 500;
export const PASTE_TABLE_MAX_COLS = 50;
/** Longer than this, a link is read as text. */
const URL_MAX_LEN = 2048;

export type PastedText =
  | { kind: "none" }
  | { kind: "url"; url: string }
  /** `dropped`: rows past PASTE_TABLE_MAX_ROWS, left out. */
  | { kind: "table"; rows: string[][]; dropped: number }
  /** `dropped`: lines past PASTE_LINES_MAX, left out. */
  | { kind: "lines"; lines: string[]; dropped: number };

/** The embeddable kinds a link's host gives (WhiteboardEmbed's). */
export type EmbedKind = "youtube" | "loom" | "figma";

// A list item's marker: a bullet, a number ("1." "2)" "(3)"), a markdown
// heading or checkbox. Only with a space after it, so "3.5 points" and
// "*really*" keep theirs.
const LIST_MARKER = /^(?:[-*+•◦▪‣·–—]|\(?\d{1,3}[.)]|#{1,6}|\[[ xX]\])\s+/;
// Word's and Outlook's other labels, as their plain text has them: a
// library bullet as its font's code ("o", and Wingdings' "ü" check mark,
// "Ø" arrow and "v" diamond), any other one-symbol bullet ("§", "➢"),
// multilevel numbering ("1.1."), a letter or a roman numeral, in
// parentheses or not. Only with the tab those apps put after a label, so
// "o boy", "A. Smith" and a column of decimals ("3.5\tLogin") keep theirs.
const TAB_LIST_MARKER = new RegExp(
  "^(?:[oüØv]|[^\\p{L}\\p{N}\\s]|\\d{1,3}(?:\\.\\d{1,3})+\\.|\\(?(?:[a-zA-Z]|[ivx]{2,5}|[IVX]{2,5})[.)])\\t\\s*",
  "u"
);

function markerOf(line: string): RegExp | null {
  if (LIST_MARKER.test(line)) return LIST_MARKER;
  return TAB_LIST_MARKER.test(line) ? TAB_LIST_MARKER : null;
}

/** `line` without its list marker(s) ("- [ ] Ship it" is "Ship it") and outer spaces. */
export function stripListMarker(line: string): string {
  let out = line.trim();
  for (let i = 0; i < 2; i++) {
    const marker = markerOf(out);
    if (!marker) break;
    out = out.replace(marker, "").trim();
  }
  return out;
}

/**
 * Whether every line of `text` is a list item. Word, Outlook and TextEdit
 * put a tab after each label ("1.\tFix CI", "\t•\tFix CI"), which would
 * otherwise read as a table with a column of bullets.
 */
function isList(text: string): boolean {
  const lines = text.split(/\r\n|\n|\r/).filter((line) => line.trim().length > 0);
  return lines.length > 0 && lines.every((line) => markerOf(line.trim()) !== null);
}

/** The lines a paste makes stickies of, and how many past the cap were left out. */
export function pastedLines(text: string): { lines: string[]; dropped: number } {
  const all = text
    .replace(/^﻿/, "")
    .split(/\r\n|\n|\r/)
    .map(stripListMarker)
    .filter((line) => line.length > 0);
  return {
    lines: all.slice(0, PASTE_LINES_MAX),
    dropped: Math.max(0, all.length - PASTE_LINES_MAX),
  };
}

/** `text` when it's one http(s) link and nothing else, else null. */
export function pastedUrl(text: string): string | null {
  const t = text.trim();
  if (t.length > URL_MAX_LEN || !/^https?:\/\/\S+$/i.test(t)) return null;
  try {
    const u = new URL(t);
    return u.protocol === "http:" || u.protocol === "https:" ? t : null;
  } catch {
    return null;
  }
}

/** The embed a link's host makes, or null (a link card instead). */
export function embedKindOf(url: string): EmbedKind | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") return "youtube";
  if (host === "loom.com") return "loom";
  if (host === "figma.com") return "figma";
  return null;
}

const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;
const LETTER = new RegExp("\\p{L}", "u");

/**
 * Whether every comma in `text` is a sentence's or a number's rather than
 * a cell's end, each on its own terms, so one line can have both ("Closed
 * 1,024 tickets, mostly bugs"): followed by a space or the end ("Standups
 * ran long, again"), a thousands separator ("1,200", "1,250,000"), or, on
 * a line with words in it, a decimal comma ("Velocity 32,5"). A CSV of bare
 * numbers ("10,20") or quoted cells ('"1,200","3,400"') keeps its cells,
 * and so do a header's words ("Sprint, Points") over rows of bare numbers.
 */
function commasInProse(text: string): boolean {
  const commas = count(text, /,/g);
  const spaced = count(text, /,(?=\s|$)/g);
  // Each matches a digit and the comma after it, so no comma counts twice.
  // Line by line, so a header's letters never make its data rows' commas decimal.
  const inNumbers = text
    .split(/\r\n|\n|\r/)
    .reduce(
      (n, line) => n + count(line, LETTER.test(line) ? /\d,(?=\d)/g : /\d,(?=\d{3}(?!\d))/g),
      0
    );
  return commas > 0 && spaced + inNumbers === commas;
}

/**
 * The rows of a table in `text`, or null when it isn't one: not a list
 * (every line with a bullet or a number), at least 2 rows and 2 columns
 * that have something in them (an outline indented by a tab has one),
 * every row as wide as the first, and, for commas, not every one of them
 * followed by a space or inside a number.
 */
export function pastedTable(text: string): string[][] | null {
  if (isList(text)) return null;
  const delimiter = tableDelimiter(text);
  const rows = parseCsv(text, delimiter);
  if (rows.length < 2) return null;
  const width = rows[0].length;
  if (width < 2 || rows.some((r) => r.length !== width)) return null;
  let filled = 0;
  for (let c = 0; c < width; c++) if (rows.some((r) => r[c].trim().length > 0)) filled++;
  if (filled < 2) return null;
  if (delimiter === "," && commasInProse(text)) return null;
  return rows;
}

/** `table` as a board holds it, cut to the limits above, and how much of it that leaves out. */
export function fitTable(table: readonly string[][]): {
  rows: string[][];
  droppedRows: number;
  droppedCols: number;
} {
  const cols = table[0]?.length ?? 0;
  return {
    rows: table
      .slice(0, PASTE_TABLE_MAX_ROWS)
      .map((r) => r.slice(0, PASTE_TABLE_MAX_COLS).map((cell) => cell.slice(0, MAX_TEXT_LEN))),
    droppedRows: Math.max(0, table.length - PASTE_TABLE_MAX_ROWS),
    droppedCols: Math.max(0, cols - PASTE_TABLE_MAX_COLS),
  };
}

/** What a paste of `text` makes (see the top of this file). */
export function readPastedText(text: string): PastedText {
  if (typeof text !== "string" || text.trim().length === 0) return { kind: "none" };
  const url = pastedUrl(text);
  if (url) return { kind: "url", url };
  const table = pastedTable(text);
  if (table) {
    const { rows, droppedRows } = fitTable(table);
    return { kind: "table", rows, dropped: droppedRows };
  }
  const { lines, dropped } = pastedLines(text);
  return lines.length > 0 ? { kind: "lines", lines, dropped } : { kind: "none" };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plain text as rich text that reads the same: each line a paragraph, each character itself. */
export function plainToRich(text: string): string {
  return text
    .split(/\r\n|\n|\r/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

/**
 * Plain text (a pasted line, a title from another tool) as a sticky's
 * content: the text as it is, or, when it has a "<" or an "&" in it,
 * escaped, a paragraph to a line, as a typed sticky keeps its text. Text
 * that starts like a tag ("<div> breaks on Safari") the
 * sticky would render as markup, and its editor reads any content as HTML,
 * so a tag or an entity mid-line ("Swap <div> for <main>") would be lost
 * on the first edit. Never longer than the validator takes.
 */
export function stickyContent(text: string): string {
  if (!/[<&]/.test(text)) return text.slice(0, MAX_TEXT_LEN);
  const rich = plainToRich(text);
  if (rich.length <= MAX_TEXT_LEN) return rich;
  // An escaped character is at most 6 long (&quot;), a line's <p></p> 7.
  return plainToRich(text.slice(0, Math.floor((MAX_TEXT_LEN - 7) / 7)));
}
