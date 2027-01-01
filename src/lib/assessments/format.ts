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

/**
 * A round's or view's label inside a sentence ("against spring check"): a
 * plain capitalised first word goes lower case ("The team", "Round 2"), and
 * the rest stays as written, so a date keeps its month's capital ("28 Oct
 * 2026") and a name its own ("Maya's view", "Q3 check").
 */
export function labelInSentence(label: string): string {
  return /^[A-Z][a-z]+(?=\s|$)/.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}

/** "4 people answered" / "1 person answered". */
export function answeredText(n: number, minimumOnly = false): string {
  return `${minimumOnly ? "At least " : ""}${n} ${n === 1 ? "person" : "people"} answered`;
}
