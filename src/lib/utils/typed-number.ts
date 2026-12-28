/**
 * A number as people type or paste it, in English or Arabic. In free text a
 * comma means two things: "1,200" marks the thousands and "2,5" is two and a
 * half, so taking every comma out saves 25 for 2.5. Pure; server-safe.
 */

import { latinCommas } from "./typed-list";

/** ٠-٩ and the Persian ۰-۹ as 0-9. */
export function latinDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}

/**
 * Commas that group thousands: "1,200", "1,250,000.50" and, as in India,
 * "12,50,000". Never after a leading 0: "0,125" is an eighth.
 */
const GROUPED = /^[-+]?[1-9]\d{0,2}(?:,\d{2,3})*,\d{3}(?:\.\d+)?$/;
/** One comma that can only be the decimal point: "2,5", "1250,75", "0,125", "1.250,75". */
const DECIMAL = /^[-+]?(?:(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+),\d*|,\d+)$/;

/**
 * The digits, commas, decimal point (٫) and thousands mark (٬) in Latin, and
 * the spaces that group thousands out: "1 200" is 1200, "1 2" is no number.
 */
const latin = (raw: string) =>
  latinCommas(latinDigits(raw))
    .trim()
    .replace(/(\d)\s+(?=\d{3}(?!\d))/g, "$1")
    .replace(/\u066C/g, "")
    .replace(/\u066B/g, ".");

/**
 * `raw` with its commas settled, as `parseNumber` (./form) and Number read
 * it: "2,5" is "2.5" and "1,200" is "1200". A comma before exactly three
 * digits marks thousands, as it does across the site, so a box that takes
 * one shows the number it read. Text whose commas fit neither ("1,5,5")
 * stays as typed, and reads as not a number.
 */
export function numberText(raw: string): string {
  const s = latin(raw);
  if (GROUPED.test(s)) return s.replace(/,/g, "");
  if (DECIMAL.test(s)) return s.replace(/\./g, "").replace(",", ".").replace(/\.$/, "");
  return s;
}

/** `raw` as a number: NaN when it isn't one, and 0 when blank, as Number has it. */
export const typedNumber = (raw: string): number => Number(numberText(raw));

/**
 * Whether a typed number has a comma that isn't a thousands separator
 * ("2,5", "14,5", "0,125"): a decimal comma, never to be read as 25, 145 or
 * 125. "1,500" and "12,000.5" are thousands, and fine.
 */
export function hasDecimalComma(raw: string): boolean {
  const s = latin(raw);
  return s.includes(",") && !GROUPED.test(s);
}

/** Whether the one comma in `raw` could mark thousands or decimals: "1,234". */
export const commaCouldBeEither = (raw: string): boolean =>
  /^[-+]?[1-9]\d{0,2},\d{3}$/.test(latin(raw));

/**
 * `numberText` for a cell of a file. In one parted by semicolons the comma is
 * always the point, or it would have parted the cells: "1,125" there is a
 * little over one.
 */
export const cellNumberText = (raw: string, delimiter: string): string =>
  delimiter === ";" && commaCouldBeEither(raw) ? latin(raw).replace(",", ".") : numberText(raw);

/**
 * `raw` as a number of at most `most`: a comma that would read as thousands
 * above it is the point, "1,200" with a most of 10.
 */
export function typedUpTo(raw: string, most: number): number {
  const n = typedNumber(raw);
  return commaCouldBeEither(raw) && Math.abs(n) > most ? Number(latin(raw).replace(",", ".")) : n;
}
