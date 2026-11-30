/**
 * A score and a change as words, shared by the Markdown export and the
 * engine's views (components/assessments), so both say "3.25 of 5" and
 * "up 0.4" the same way. No imports: a results view loads only this, never
 * the export's table helpers.
 */

/** A score for display: at most 2 decimal places, no trailing zeros. */
export function scoreText(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** "up 0.4", "down 0.6", "no change". */
export function changeText(delta: number): string {
  const r = Math.round(delta * 100) / 100;
  if (r === 0) return "no change";
  return `${r > 0 ? "up" : "down"} ${scoreText(Math.abs(r))}`;
}

/** "4 people answered" / "1 person answered". */
export function answeredText(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"} answered`;
}
