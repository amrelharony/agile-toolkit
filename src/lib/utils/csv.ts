/**
 * CSV both ways: a cell as the exports write it (`csvCell`), and text to
 * rows, for every import that takes a pasted or uploaded table: Canvas's
 * table import, NPS / CSAT responses, Code Review's pull requests. One
 * parser (no PapaParse dependency for this), so a quoted comma or a line
 * break inside quotes reads the same in each.
 *
 * Handles quoted cells with embedded delimiters, line breaks and doubled
 * quotes (`"He said ""hi"""` is `He said "hi"`), CRLF / LF / CR line
 * endings, a leading byte-order mark, and blank lines (dropped). A quote
 * opens a quoted cell only as the cell's first character (RFC 4180);
 * anywhere else it is kept as written (`27" wide`, `I "love" it`). Cells are
 * kept as written, untrimmed; ragged rows keep their own length (`padRows`
 * evens them out for a table). The apostrophe `csvCell` adds comes off in a
 * file this app wrote (`ownRows`), and in a table that doesn't say whose it
 * is (`parseCsv`). A spreadsheet paste is tab-separated: `sniffDelimiter`
 * tells which. Pure; server-safe.
 */

import { latinDigits } from "./typed-number";

/**
 * Excel and Sheets run a cell that starts with one of these as a formula:
 * =CMD, =HYPERLINK, =WEBSERVICE, "-1+2". Sheets skips spaces in front of
 * one, and some imports drop a leading tab or line break first.
 */
const FORMULA_PREFIX = /^(?:\s*[=+\-@]|[\t\r\n])/;
/** Text that is a minus sign and a number, with nothing a formula could hide in: "-20", "-0.5", "-12%". */
const NEGATIVE_NUMBER = /^-(?:\d+(?:\.\d+)?|\.\d+)%?$/;
/**
 * What `guardFormula` writes for text it guards. Text that already looks like
 * that (`'+' button is too small`) gets one apostrophe more, so the reader of
 * its file can always take one off and never takes one that a person typed.
 */
const GUARDED = /^'+(?:\s*[=+\-@]|[\t\r\n])/;

/**
 * Text as a CSV export writes it: what a spreadsheet would run as a formula
 * gets an apostrophe in front, so it stays text. Without it a story title
 * like `=cmd|'/C calc'!A0` runs when the file opens. Once per cell: a second
 * call guards the apostrophe of the first.
 */
export function guardFormula(text: string): string {
  const guard = !NEGATIVE_NUMBER.test(text) && (FORMULA_PREFIX.test(text) || GUARDED.test(text));
  return guard ? `'${text}` : text;
}

/**
 * One cell as CSV text: guarded, and in quotes when it needs them. A number
 * is a number, though: `-8` leaves as `-8`, or a column of negatives can't be
 * summed. null and undefined leave empty, not as the words.
 */
export function csvCell(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  const safe = Number.isFinite(cell) ? String(cell) : guardFormula(String(cell));
  return /[,"\n\r\t]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** One parsed row and the 1-based line of the input it starts on, for "Row 3: …" errors. */
export interface CsvRow {
  line: number;
  cells: string[];
}

/** The delimiters an import accepts: comma, tab (a spreadsheet paste) and semicolon. */
export type CsvDelimiter = "," | "\t" | ";";

const DELIMITERS: readonly CsvDelimiter[] = [",", "\t", ";"];

/**
 * Rows with the line each starts on. A row whose every cell is blank (an
 * empty line, a trailing newline, ",,") is dropped; its line still counts,
 * so later rows keep their line numbers.
 */
export function parseCsvRows(
  input: string,
  delimiter: CsvDelimiter = ",",
  onUnclosedQuote?: (line: number) => void
): CsvRow[] {
  if (typeof input !== "string" || input.length === 0) return [];
  const s = input.replace(/^﻿/, "");
  const rows: CsvRow[] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  // Nothing of the current cell read yet: only here does a quote open a
  // quoted cell. Anywhere else it is a literal (an inch mark, `I "love" it`),
  // so one stray quote in a verbatim can't swallow the rows after it.
  let atCellStart = true;
  let line = 1;
  let rowLine = 1;
  let quoteLine = 1;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) rows.push({ line: rowLine, cells: row });
    row = [];
    cell = "";
    atCellStart = true;
  };
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        // A doubled quote is a literal one; a single one ends the quoted part.
        if (s[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      if (ch === "\n" || (ch === "\r" && s[i + 1] !== "\n")) line += 1;
      cell += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && atCellStart) {
      quoteLine = line;
      inQuotes = true;
      atCellStart = false;
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      row.push(cell);
      cell = "";
      atCellStart = true;
      i += 1;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      endRow();
      i += ch === "\r" && s[i + 1] === "\n" ? 2 : 1;
      line += 1;
      rowLine = line;
      continue;
    }
    cell += ch;
    atCellStart = false;
    i += 1;
  }
  if (inQuotes) onUnclosedQuote?.(quoteLine);
  if (cell.length > 0 || row.length > 0) endRow();
  return rows;
}

/** A cell as it was before `csvCell` guarded it. */
const unguarded = (cell: string) => (GUARDED.test(cell) ? cell.slice(1) : cell);

/**
 * `rows` with each cell as it was before the export guarded it, when the
 * header row has every one of `headers`, those of the tool's own export.
 * Any other file stays as written: in Jira's or a survey tool's the
 * apostrophe is the person's (`'@mention' in a comment does not notify`).
 */
export function ownRows(rows: CsvRow[], headers: readonly string[]): CsvRow[] {
  const own = headers.every((name) => rows[0]?.cells.includes(name));
  return own ? rows.map((r) => ({ ...r, cells: r.cells.map(unguarded) })) : rows;
}

/** A quote that closes again (`'+ Add' button`), so it is no guard. */
const QUOTED = /^'[^']+'(?=[\s.,;:!?)]|$)/;

/**
 * The rows' cells only, for a table that doesn't say whose it is, such as
 * one pasted on the Canvas: the guard comes off, a quoted term stays.
 */
export function parseCsv(input: string, delimiter: CsvDelimiter = ","): string[][] {
  return parseCsvRows(input, delimiter).map((r) =>
    r.cells.map((cell) => (QUOTED.test(cell) ? cell : unguarded(cell)))
  );
}

/** Rows padded with "" to the widest one, so a table's columns line up. */
export function padRows(rows: readonly (readonly string[])[]): string[][] {
  if (rows.length === 0) return [];
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) =>
    r.length === width ? [...r] : [...r, ...new Array<string>(width - r.length).fill("")]
  );
}

/** "20,5", "٢٠,٥" or "20,5 pts" alone in a cell: the comma there is the decimal point. */
export const isDecimalCell = (cell: string): boolean =>
  /^\s*[-+]?\d+,\d+[^\d,]*$/.test(latinDigits(cell));

/** `line` without its quoted parts; a stray inch mark opens none, as in `parseCsvRows`. */
function outsideQuotes(line: string): string {
  let out = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch !== '"') continue;
      // A doubled quote is a literal one; a single one ends the quoted part.
      if (line[i + 1] === '"') i += 1;
      else inQuotes = false;
    } else if (ch === '"' && (i === 0 || /[,;\t]/.test(line[i - 1]))) {
      inQuotes = true;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * The delimiter of the first non-blank line: the one of comma, tab and
 * semicolon that occurs most outside quotes; a comma when none does (a
 * one-column file). As in `parseCsvRows`, a quote opens a quoted part only
 * at the start of a cell (the line's start, or right after one of the
 * three), so a stray inch mark doesn't hide the delimiters after it.
 *
 * Decimal commas aren't counted: "Sprint 1", a tab and "20,5" was read as a
 * sprint called "Sprint 1 20" with 5 points. One is known by its cell, which
 * holds nothing else, so "Release 3; Sprint 41,30,27" is still parted by commas.
 */
export function sniffDelimiter(input: string): CsvDelimiter {
  const s = typeof input === "string" ? input.replace(/^﻿/, "") : "";
  const line = outsideQuotes(s.split(/\r\n|\n|\r/).find((l) => l.trim().length > 0) ?? "");
  const count = (d: CsvDelimiter) => line.split(d).length - 1;
  for (const d of ["\t", ";"] as const) {
    const decimals = line.split(d).filter(isDecimalCell).length;
    if (count(d) > 0 && decimals > 0 && count(d) >= count(",") - decimals) return d;
  }
  let best: CsvDelimiter = ",";
  for (const d of DELIMITERS) if (count(d) > count(best)) best = d;
  return best;
}

/**
 * A header cell as a key to match columns by: lower-case letters and digits
 * only, so "Opened at", "opened_at" and "openedAt" all read "openedat".
 */
export function headerKey(cell: string): string {
  return cell
    .replace(/^﻿/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
