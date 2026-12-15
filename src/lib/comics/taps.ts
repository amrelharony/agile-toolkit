/**
 * The anonymous "Seen this at work?" taps: what the public route takes and how
 * totals read. Pure, for the routes and the pages alike. Lives in
 * comic_story_taps (migration 0035), whose check still allows the retired kind
 * "guess"; nothing sends it.
 */

import { isWeeklyEp } from "./entry";

export type TapKind = "seen";

/** "Yes, I've seen this" and "Not yet", in that order. */
export const SEEN_OPTIONS = ["Yes, I've seen this", "Not yet"] as const;

/** Under this many taps a share would say more about one reader than about readers. */
export const SHOW_SHARES_AT = 20;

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
  if (kind !== "seen") return null;
  if (
    typeof choice !== "number" ||
    !Number.isInteger(choice) ||
    choice < 0 ||
    choice >= SEEN_OPTIONS.length
  ) {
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
