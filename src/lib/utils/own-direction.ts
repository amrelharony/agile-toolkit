/** Hebrew, Arabic and the scripts beside them, with their presentation forms. */
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/**
 * A name for the middle of an English sentence that is plain text (a verdict,
 * a Markdown line). One with Arabic in it is set apart by two marks that show
 * nothing, so "سبرنت 12 – Payments" keeps its own order: without them its two
 * halves change places. On the page, where the name has an element of its own,
 * use <bdi>.
 */
export function ownDirection(name: string): string {
  return RIGHT_TO_LEFT.test(name) ? `\u2068${name}\u2069` : name;
}
