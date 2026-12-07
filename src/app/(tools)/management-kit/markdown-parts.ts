/**
 * The Management Kit's Markdown parts that every tab's export shares: one
 * line, a table cell, a practice's credit line and a file name's slug. A
 * module of its own, importing only the credit lines, so the Delegation and
 * Merit Money tabs' chunks carry none of the sort rules (lib/management-kit/
 * sorts) that only the Motivators and Values tabs use.
 */

import { practiceCredit } from "@/lib/management-kit/credit";

/** One line: line breaks and the spaces around them become one space. */
export const oneLine = (s: string) => s.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A table cell: one line, with pipes escaped so they don't split the cell. */
export const cell = (v: string | number) => oneLine(String(v)).replace(/\|/g, "\\|");

/** A practice's credit as one Markdown line: its words, then its link (as the Celebration Grid's). */
export function creditLine(name: string): string {
  const c = practiceCredit(name);
  const url = c.url?.trim();
  return url ? `${oneLine(c.text)} · ${url}` : oneLine(c.text);
}

/** A file name's slug: "delegation-checkout-squad". */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "board"
  );
}
