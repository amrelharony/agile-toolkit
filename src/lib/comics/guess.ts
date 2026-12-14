/**
 * A weekly story's stored guess, as the tap totals and Insights still read it,
 * and the anonymous tap totals. Pure, for the routes and the pages alike. The
 * "Try this week" line, its limit and how a stored one reads, live in
 * lib/comics/try-action.
 *
 * Nothing shows or writes a guess any more: the story pages, the portal and the
 * import all dropped it. It was a pick of what happens next, never a test, so
 * there is no "right" or "wrong", only what happened.
 *
 * Everything here lives in the columns migration 0035 adds. The story read
 * (lib/comics/store) carries the Try line with the rest of the story.
 */

import { isWeeklyEp } from "./entry";
import { cleanText } from "./extras";

export interface StoryGuess {
  question: string;
  /** Two to four. */
  options: string[];
  /** The option the last panel shows. */
  happened: number;
  /** A line shown after the reveal. Optional. */
  note?: string;
}

export const GUESS_LIMITS = {
  minOptions: 2,
  maxOptions: 4,
  question: 140,
  option: 120,
  note: 280,
} as const;

/** A stored guess, as a page shows it: null unless it's whole. */
export function readGuess(raw: unknown): StoryGuess | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const g = raw as Record<string, unknown>;
  const question = cleanText(g.question, GUESS_LIMITS.question);
  if (!question || !Array.isArray(g.options)) return null;
  if (g.options.length < GUESS_LIMITS.minOptions || g.options.length > GUESS_LIMITS.maxOptions) {
    return null;
  }
  const options = g.options.map((o) => cleanText(o, GUESS_LIMITS.option));
  if (options.some((o) => o === null)) return null;
  // Two options alike would split one idea's votes in two.
  if (new Set(options.map((o) => o!.toLowerCase())).size !== options.length) return null;
  const happened = g.happened;
  if (typeof happened !== "number" || !Number.isInteger(happened)) return null;
  if (happened < 0 || happened >= options.length) return null;
  const note =
    g.note === undefined || g.note === null || g.note === ""
      ? undefined
      : cleanText(g.note, GUESS_LIMITS.note);
  if (note === null) return null;
  return { question, options: options as string[], happened, ...(note ? { note } : {}) };
}

// ── Taps ───────────────────────────────────────────────────────────────

export type TapKind = "guess" | "seen";

/** "Yes, I've seen this" and "Not yet", in that order. */
export const SEEN_OPTIONS = ["Yes, I've seen this", "Not yet"] as const;

/** Under this many taps a share would say more about one reader than about readers. */
export const SHOW_SHARES_AT = 20;

/** How many choices a kind has for a story with this guess. */
export function choicesFor(kind: TapKind, guess: StoryGuess | null): number {
  if (kind === "seen") return SEEN_OPTIONS.length;
  return guess ? guess.options.length : 0;
}

export interface TapBody {
  ep: number;
  kind: TapKind;
  choice: number;
}

/** What the public route accepts, before it checks the story itself. */
export function parseTap(raw: unknown): TapBody | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { ep, kind, choice } = raw as Record<string, unknown>;
  if (!isWeeklyEp(ep)) return null;
  if (kind !== "guess" && kind !== "seen") return null;
  if (typeof choice !== "number" || !Number.isInteger(choice) || choice < 0 || choice > 3) {
    return null;
  }
  return { ep, kind, choice };
}

/** Rows from comic_story_tap or the table, as one count per choice. */
export function tapCounts(
  rows: readonly { choice: number; count: number | string }[],
  size: number
): number[] {
  const counts = Array.from({ length: size }, () => 0);
  for (const row of rows) {
    const n = Number(row.count);
    if (Number.isInteger(row.choice) && row.choice >= 0 && row.choice < size && n > 0) {
      counts[row.choice] = n;
    }
  }
  return counts;
}

/**
 * Whole percentages that add up to 100 (largest remainder), or null under
 * SHOW_SHARES_AT taps in all.
 */
export function shares(counts: readonly number[]): number[] | null {
  const total = counts.reduce((sum, n) => sum + n, 0);
  if (total < SHOW_SHARES_AT) return null;
  const exact = counts.map((n) => (n * 100) / total);
  const whole = exact.map(Math.floor);
  let left = 100 - whole.reduce((sum, n) => sum + n, 0);
  const order = exact
    .map((value, i) => ({ i, rest: value - whole[i] }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    whole[i] += 1;
    left -= 1;
  }
  return whole;
}
