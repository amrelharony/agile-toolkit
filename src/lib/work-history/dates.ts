/**
 * The dates in a tracker's export, read as local moments.
 *
 * No tracker writes one fixed format. Jira Cloud and Azure DevOps write
 * dates the way the person who exported them has set up their own profile,
 * so "03/04/2026" is 3 April for one colleague and 4 March for another, and
 * nothing in the cell says which. Reading it the wrong way round moves
 * finished work into another month without an error anywhere, and every
 * throughput, velocity and forecast after it is wrong. So the order is
 * settled once for the whole file, from all its date cells together
 * (`detectDateOrder`): a 25 in first place can only be a day; a finish
 * before its own creation, or one in the future, rules an order out. When
 * both orders still fit, the answer is "ambiguous" and the page asks.
 *
 * What is read:
 *
 *   - ISO: 2026-12-13, 2026-12-13 16:21, 2026-12-13T16:21:33.123Z, +02:00;
 *   - a named month: 13/Dec/26 4:21 PM (Jira), Dec 13, 2026, 4:21 PM,
 *     13 déc. 2026, in the languages of `MONTH_LOCALES`;
 *   - the text of a JavaScript date: Tue Nov 01 2022 15:21:06 GMT+0000 (…);
 *   - numbers: 13/12/2026 16:21, 12/13/2026 4:21:33 PM, 13.12.2026 (dots
 *     are always day first), 2026/12/13, 2026-12-13 4:21 PM;
 *   - a spreadsheet's day number: 46369 is 13 December 2026.
 *
 * A time with a zone is that moment. One without is a wall-clock time in
 * this browser's zone, as the exporter's profile showed it. A date alone is
 * noon, so no zone change can push it onto the next day. Pure.
 */

import { latinDigits } from "@/lib/utils/typed-number";

/** How a file writes 3 April: "dmy" is 03/04, "mdy" is 04/03. */
export type DateOrder = "dmy" | "mdy";

/** Languages whose month names are read, besides English. */
export const MONTH_LOCALES = [
  ...["en", "de", "fr", "es", "pt", "it", "nl", "sv", "da", "nb", "pl"],
  ...["tr", "cs", "ro", "hu", "fi", "ru", "uk"],
];

// Built, not literal: the build's target has no `u` flag on a literal.
const NOT_LETTERS = new RegExp("[^\\p{L}]", "gu");

/** A month's name as matched: lower case, no accents, dots or spaces. */
const monthKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(NOT_LETTERS, "");

let months: Map<string, number> | null = null;

/** Month names to 1–12. Built once; an earlier language wins a name two share. */
function monthNames(): Map<string, number> {
  if (months) return months;
  const map = new Map<string, number>();
  const put = (name: string, month: number) => {
    const key = monthKey(name);
    if (key && !map.has(key)) map.set(key, month);
  };
  // English first and by hand: a runtime without full language data still reads it.
  ["January", "February", "March", "April", "May", "June", "July"]
    .concat(["August", "September", "October", "November", "December"])
    .forEach((name, i) => {
      put(name, i + 1);
      put(name.slice(0, 3), i + 1);
    });
  put("Sept", 9);
  for (const locale of MONTH_LOCALES) {
    for (const style of ["short", "long"] as const) {
      let format: Intl.DateTimeFormat;
      try {
        // With a day beside it, a month takes the form it has inside a date.
        format = new Intl.DateTimeFormat(locale, { day: "numeric", month: style, timeZone: "UTC" });
      } catch {
        continue;
      }
      for (let m = 0; m < 12; m++) {
        const part = format
          .formatToParts(new Date(Date.UTC(2026, m, 15)))
          .find((p) => p.type === "month");
        if (part) put(part.value, m + 1);
      }
    }
  }
  months = map;
  return map;
}

interface Clock {
  h: number;
  min: number;
  s: number;
}

/** "4:21 PM", "16:21:33", "16.21"; undefined when there is none, null when it isn't a time. */
function readClock(text: string): Clock | null | undefined {
  const t = text.trim().replace(/^[,T]\s*/i, "");
  if (!t) return undefined;
  const m = /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:[.,]\d+)?)?\s*([ap])\.?\s?m\.?$/i.exec(t);
  const plain = m ? null : /^(\d{1,2})[:.](\d{2})(?:[:.](\d{2})(?:[.,]\d+)?)?$/.exec(t);
  const hit = m ?? plain;
  if (!hit) return null;
  let h = Number(hit[1]);
  const min = Number(hit[2]);
  const s = hit[3] === undefined ? 0 : Number(hit[3]);
  if (m) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[4].toLowerCase() === "p" ? 12 : 0);
  }
  return h <= 23 && min <= 59 && s <= 59 ? { h, min, s } : null;
}

const fullYear = (text: string) => (text.length === 2 ? 2000 + Number(text) : Number(text));

/** The local moment of a calendar day, or null when there is no such day. */
function moment(y: number, month: number, d: number, clock: Clock | undefined): Date | null {
  if (y < 1990 || y > 2100 || month < 1 || month > 12 || d < 1 || d > 31) return null;
  const c = clock ?? { h: 12, min: 0, s: 0 };
  const date = new Date(y, month - 1, d, c.h, c.min, c.s);
  return date.getMonth() === month - 1 && date.getDate() === d ? date : null;
}

const ISO =
  /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:\s*[ap]\.?m\.?)?)\s*(Z|UTC|[+-]\d{2}:?\d{2})?)?$/i;
/** Days since 30 December 1899, as a spreadsheet saves a date it was told is a number: 2009 to 2064. */
const SHEET_DAY = /^([45]\d{4})(?:[.,](\d+))?$/;
const NUMERIC = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?:(?:,\s*|\s+)(.+))?$/;
const DAY_NAME_FIRST = new RegExp(
  String.raw`^(\d{1,2})\.?[-/.\s]+(\p{L}+)\.?[-/.\s,]+(\d{4}|\d{2})(?:(?:,\s*|\s+)(.+))?$`,
  "u"
);
const MONTH_NAME_FIRST = new RegExp(
  String.raw`^(\p{L}+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:(?:,\s*|\s+)(.+))?$`,
  "u"
);
const JS_DATE = new RegExp(
  String.raw`^\p{L}{3} (\p{L}{3}) (\d{1,2}) (\d{4}) (\d{2}:\d{2}:\d{2}) (?:GMT|UTC)([+-]\d{4})?`,
  "u"
);

/** Minutes east of UTC of "Z", "+02:00" or "-0530". */
function zoneMinutes(zone: string): number {
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(zone);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

function zoned(y: number, month: number, d: number, clock: Clock, zone: string): Date | null {
  if (!moment(y, month, d, undefined)) return null;
  const t = Date.UTC(y, month - 1, d, clock.h, clock.min, clock.s) - zoneMinutes(zone) * 60_000;
  return new Date(t);
}

/** The two numbers of a day-or-month date, and its year and time, when a cell is one. */
function numericParts(
  text: string
): { a: number; b: number; year: number; rest: string; dots: boolean } | null {
  const m = NUMERIC.exec(text);
  if (!m) return null;
  return {
    a: Number(m[1]),
    b: Number(m[3]),
    year: fullYear(m[4]),
    rest: m[5] ?? "",
    dots: m[2] === ".",
  };
}

/** Whether a cell is a date whose day and month could be either of its numbers. */
export function dependsOnOrder(raw: string): boolean {
  const parts = numericParts(latinDigits(raw).trim());
  return parts !== null && !parts.dots;
}

/**
 * The moment a cell names, null when it can't be read. `order` settles
 * "03/04/2026"; every other format ignores it.
 */
export function readTrackerDate(raw: string, order: DateOrder): Date | null {
  const text = latinDigits(raw)
    .replace(/[\u00a0\u202f]/g, " ")
    .trim();
  if (!text) return null;

  const iso = ISO.exec(text);
  if (iso) {
    const [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    if (!iso[4]) return moment(y, m, d, undefined);
    const clock = readClock(iso[4]);
    if (!clock) return null;
    return iso[5] ? zoned(y, m, d, clock, iso[5]) : moment(y, m, d, clock);
  }

  const sheet = SHEET_DAY.exec(text);
  if (sheet) {
    const day = new Date(Date.UTC(1899, 11, 30) + Number(sheet[1]) * 86_400_000);
    const minutes = sheet[2] ? Math.round(Number(`0.${sheet[2]}`) * 1440) : undefined;
    const clock =
      minutes === undefined || minutes >= 1440
        ? undefined
        : { h: Math.floor(minutes / 60), min: minutes % 60, s: 0 };
    return moment(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), clock);
  }

  const js = JS_DATE.exec(text);
  if (js) {
    const month = monthNames().get(monthKey(js[1]));
    const clock = readClock(js[4]);
    if (!month || !clock) return null;
    return zoned(Number(js[3]), month, Number(js[2]), clock, js[5] ?? "+0000");
  }

  const numeric = numericParts(text);
  if (numeric) {
    const clock = readClock(numeric.rest);
    if (clock === null) return null;
    const dayFirst = numeric.dots || order === "dmy";
    const [d, m] = dayFirst ? [numeric.a, numeric.b] : [numeric.b, numeric.a];
    return moment(numeric.year, m, d, clock);
  }

  const dayFirst = DAY_NAME_FIRST.exec(text);
  const monthFirst = dayFirst ? null : MONTH_NAME_FIRST.exec(text);
  const hit = dayFirst
    ? { d: dayFirst[1], name: dayFirst[2], y: dayFirst[3], rest: dayFirst[4] }
    : monthFirst
      ? { d: monthFirst[2], name: monthFirst[1], y: monthFirst[3], rest: monthFirst[4] }
      : null;
  if (!hit) return null;
  const month = monthNames().get(monthKey(hit.name));
  const clock = readClock(hit.rest ?? "");
  if (!month || clock === null) return null;
  return moment(fullYear(hit.y), month, Number(hit.d), clock);
}

/** One row's dates, in the order they must have happened: created, started, done. */
export type DateRow = readonly (string | undefined)[];

/**
 * - "none": no cell depends on the order;
 * - "dmy" / "mdy": only that order fits;
 * - "ambiguous": both fit, so the person must say.
 */
export type OrderFound = DateOrder | "none" | "ambiguous";

/** What speaks against an order: cells it can't read, and dates out of sequence or in the future. */
function strikes(rows: readonly DateRow[], order: DateOrder, now: number): number {
  let n = 0;
  for (const row of rows) {
    if (!row.some((cell) => cell && dependsOnOrder(cell))) continue;
    let before = Number.NEGATIVE_INFINITY;
    for (const cell of row) {
      if (!cell?.trim()) continue;
      const t = readTrackerDate(cell, order)?.getTime();
      if (t === undefined) {
        n++;
        continue;
      }
      // A day's grace: the exporter's zone can be ahead of this browser's.
      if (t > now + 86_400_000) n++;
      // The same day either way round, written without a time, is no strike.
      if (t < before - 86_400_000) n++;
      before = Math.max(before, t);
    }
  }
  return n;
}

/**
 * Which way round the file writes its dates, from every row together. A
 * strike rate settles it only when it is clear: one order fits every row
 * and the other doesn't, or one has at most a tenth of the other's strikes
 * (a hand-edited cell shouldn't leave a 900-row file undecided).
 */
export function detectDateOrder(rows: readonly DateRow[], now: Date = new Date()): OrderFound {
  if (!rows.some((row) => row.some((cell) => cell && dependsOnOrder(cell)))) return "none";
  const dmy = strikes(rows, "dmy", now.getTime());
  const mdy = strikes(rows, "mdy", now.getTime());
  if (dmy * 10 <= mdy && mdy > 0) return "dmy";
  if (mdy * 10 <= dmy && dmy > 0) return "mdy";
  return "ambiguous";
}
