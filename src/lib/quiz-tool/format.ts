/**
 * Quiz's small wording helpers: a count with its noun, a British date and
 * a share as a percentage. Pure, with no imports, so the page, the
 * Markdown, the next steps and Amr's verbs word things the same way.
 */

/** "1 question", "3 questions". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "30 Nov 2026" for a YYYY-MM-DD day, read as that calendar day; "" when it isn't one. */
export function dayText(day: string): string {
  const m = DAY_RE.exec(day);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A share of `of` as a whole percentage ("64%"); "–" when there is nothing to divide by. */
export function percentText(part: number, of: number): string {
  if (!(of > 0)) return "–";
  return `${Math.round((part / of) * 100)}%`;
}
