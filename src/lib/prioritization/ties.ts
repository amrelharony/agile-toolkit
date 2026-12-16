/**
 * Who comes first in a scored list, a tie named whole. A stable sort keeps
 * tied rows in the order they were stored, so a sentence that names only
 * the first row would crown whichever was entered first (and swapping the
 * entry order would swap the winner). The method tools' chart summaries
 * and Cost of Delay's verdict read their leaders through here. Pure.
 */

import { listAnd } from "@/lib/charts/chart-text";
import type { RankedRow } from "./rank";

/** Two rows tie in a method's order: the registry gave them the same (dense) rank. */
export const sameRank = (a: RankedRow, b: RankedRow): boolean => a.rank === b.rank;

/**
 * The rows at the head of an ordered list that tie with the first (`same`
 * says whether two rows tie: an equal rank, an equal score), and the first
 * row after them, the runner-up; null when the tie takes every row.
 */
export function leaders<T>(
  ordered: readonly T[],
  same: (a: T, b: T) => boolean
): { lead: T[]; next: T | null } {
  if (ordered.length === 0) return { lead: [], next: null };
  let n = 1;
  while (n < ordered.length && same(ordered[0], ordered[n])) n += 1;
  return { lead: ordered.slice(0, n), next: ordered[n] ?? null };
}

/**
 * A ranked chart's opening sentence, a tie at the top named whole:
 * "“A” leads at RICE 9; “B” follows at 7.", or "“A” and “B” tie at RICE 9;
 * “C” follows at 7.", or, when every row ties, "“A” and “B” tie at RICE 9."
 * `phrase` is the words before the score, for one leader and for a tie
 * ("leads at RICE" / "tie at RICE"); `next` the runner-up, when shown.
 */
export function leadSentence(
  lead: readonly string[],
  at: string,
  phrase: { one: string; tie: string },
  next: { name: string; at: string } | null
): string {
  const head = `${listAnd([...lead])} ${lead.length > 1 ? phrase.tie : phrase.one} ${at}`;
  return next ? `${head}; ${next.name} follows at ${next.at}.` : `${head}.`;
}
