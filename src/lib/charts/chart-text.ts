/**
 * Text alternatives for charts: the shape of the "View as table" data and the
 * small wording helpers the per-tool summary builders share.
 *
 * Pure (no React, no Recharts), so a tool can build its chart's summary and
 * table on first render without loading the chart chunk.
 */

/** The rows behind a chart, shown as a real table by ChartCard / ChartFigure. */
export interface ChartTable {
  /** Column headers; the first column names each row (e.g. "Day", "Sprint"). */
  columns: string[];
  /** One array per row, in column order. Use NO_VALUE for a gap. */
  rows: (string | number)[][];
  /** Shown above the table; defaults to the chart's title. */
  caption?: string;
}

/** A chart's one-sentence summary plus its data as a table. */
export interface ChartText {
  summary: string;
  table: ChartTable;
}

/** A gap in a series (a day not logged, a sprint not rated). */
export const NO_VALUE = "—";

/** A number rounded to `digits` decimals, without trailing zeros: 6.60 → "6.6". */
export function fmt(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return NO_VALUE;
  const f = 10 ** digits;
  const r = Math.round(n * f) / f;
  // -0 reads as "0".
  return String(Object.is(r, -0) ? 0 : r);
}

/** A table cell: the rounded number, or NO_VALUE for null / undefined / NaN. */
export function cell(n: number | null | undefined, digits = 1): string | number {
  if (n === null || n === undefined || !Number.isFinite(n)) return NO_VALUE;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** "1 day", "3 days" (1.04 prints as "1", so "1 day" too); pass the plural for irregular words. */
export function plural(n: number, one: string, many = `${one}s`): string {
  const shown = fmt(n);
  return `${shown} ${shown === "1" ? one : many}`;
}

/** "last 3 sprints", and "last sprint" for one: nobody says "the last 1 sprint". */
export function lastOf(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? `last ${one}` : `last ${plural(n, one, many)}`;
}

/**
 * How a value moved: "rose from 2 to 5", "fell from 40 to 27", "stayed at 8".
 * `show` formats each number (e.g. `(v) => `${fmt(v)}%``).
 */
export function move(from: number, to: number, show: (v: number) => string = fmt): string {
  const a = show(from);
  const b = show(to);
  if (a === b) return `stayed at ${a}`;
  return `${to > from ? "rose" : "fell"} from ${a} to ${b}`;
}

/** A generous width at 12 px semibold: a capital is a third wider than a small letter. */
function glyphWidth(ch: string): number {
  if (/[iljtfrI.,:;'’|!()[\] ]/.test(ch)) return 4.5;
  if (/[MWmw@%&…]/.test(ch)) return 11.5;
  const code = ch.codePointAt(0) ?? 0;
  // Emoji, then Chinese, Japanese and Korean.
  if (code >= 0x1f000) return 16;
  if (code >= 0x2e80) return 13;
  return ch === ch.toLowerCase() ? 7 : 8.8;
}

/** How wide a name stands at 12 px, a little more rather than less. */
export function textWidth(name: string): number {
  return Array.from(name).reduce((sum, ch) => sum + glyphWidth(ch), 0);
}

/**
 * A name at 12 px, or as much of it as `room` pixels hold, ending in "…".
 * By width, not letter count: a name in capitals ran past a cut that fits
 * small letters. Never through an emoji.
 */
export function cutToWidth(name: string, room: number): string {
  let used = 0;
  let kept = "";
  for (const ch of Array.from(name)) {
    used += glyphWidth(ch);
    // The "…" needs its own room, unless the name ends here.
    if (used > room) return `${kept.trimEnd()}…`;
    if (used <= room - glyphWidth("…")) kept += ch;
  }
  return name;
}

/**
 * A name for a chart's axis `room` pixels wide (12 px type), over at most
 * `lines` lines, the rest as "…". The axis wraps at spaces only: a word longer
 * than its line lost its start at the chart's edge, and a name of many lines
 * ran over the rows beside it.
 */
export function axisName(name: string, room: number, lines = 2): string {
  const out: string[] = [];
  for (const raw of name.trim().split(/\s+/)) {
    const word = cutToWidth(raw, room);
    const last = out[out.length - 1];
    const joined = `${last} ${word}`;
    if (last !== undefined && cutToWidth(joined, room) === joined) {
      out[out.length - 1] = joined;
    } else if (out.length < lines) {
      out.push(word);
    } else {
      if (!last.endsWith("…")) out[out.length - 1] = cutToWidth(joined, room);
      break;
    }
  }
  return out.join(" ");
}

/** "a, b and c". */
export function listAnd(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** Mean of the finite numbers, or null when there are none. */
export function mean(values: readonly (number | null | undefined)[]): number | null {
  const xs = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
