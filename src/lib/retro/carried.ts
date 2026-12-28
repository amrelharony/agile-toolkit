/**
 * Following a retro action to where it lives now.
 *
 * "Carry over" puts a copy of an open action on the next retro, with a new
 * id and `carriedFrom` naming the card it came from. From then on the copy
 * is the live one (as Retro Actions reads it), but whatever sent the action
 * still links to the first card. These read that link through the copies.
 * Pure, so the hand-off route in the browser and the agent's server copy
 * share one rule. A synced board can hold anything, so cards are checked.
 *
 * `carryOf` reads the same chain the other way: how often an action was
 * carried, and the retro that first agreed it.
 */

import { localDay } from "@/lib/sprints/series";

interface Card {
  id: string;
  carriedFrom?: string;
}
type Boards<C extends Card> = readonly { cards?: readonly C[] }[] | undefined;

function cardsOf<C extends Card>(boards: Boards<C>): C[] {
  const out: C[] = [];
  for (const b of Array.isArray(boards) ? (boards as { cards?: C[] }[]) : []) {
    for (const c of Array.isArray(b?.cards) ? b.cards : []) {
      if (typeof c?.id === "string") out.push(c);
    }
  }
  return out;
}

/** The card `id`, if a board still has it, and every copy of it carried onto a later board. */
export function carriedLine<C extends Card>(boards: Boards<C>, id: string): C[] {
  const all = cardsOf(boards);
  const line = all.filter((c) => c.id === id);
  const seen = new Set([id]);
  let from = new Set([id]);
  while (from.size > 0) {
    const copies = all.filter(
      (c) => c.carriedFrom !== undefined && from.has(c.carriedFrom) && !seen.has(c.id)
    );
    for (const c of copies) seen.add(c.id);
    line.push(...copies);
    from = new Set(copies.map((c) => c.id));
  }
  return line;
}

/** How often an action was carried from retro to retro, and since when. */
export interface Carry {
  times: number;
  /** An earlier retro is gone, so it may have been carried more often. */
  atLeast: boolean;
  /** The day the retro that first agreed it closed (YYYY-MM-DD); absent when that isn't known. */
  firstAgreed?: string;
}

/** The chain behind a carried card, back to the retro that agreed it; undefined for one that never was. */
export function carryOf(
  boards: readonly { archivedAt?: string; cards: readonly Card[] }[],
  card: Card
): Carry | undefined {
  if (!card.carriedFrom) return undefined;
  const seen = new Set([card.id]);
  let times = 0;
  let from: string | undefined = card.carriedFrom;
  while (from && !seen.has(from)) {
    const id: string = from;
    seen.add(id);
    times++;
    const board = boards.find((b) => b.cards.some((c) => c.id === id));
    if (!board) return { times, atLeast: true };
    from = board.cards.find((c) => c.id === id)?.carriedFrom;
    if (!from) {
      const day = localDay(board.archivedAt);
      return { times, atLeast: false, ...(day ? { firstAgreed: day } : {}) };
    }
  }
  return { times, atLeast: true };
}

/** "Carried over twice, from the retro closed on 13 Nov": the year is said when it isn't `today`'s. */
export function carryText({ times, atLeast, firstAgreed }: Carry, today: string): string {
  const often = times === 2 ? " twice" : times > 2 ? ` ${times} times` : "";
  const head = `Carried over${atLeast && often ? " at least" : ""}${often}`;
  if (!firstAgreed) return head;
  const [year, month, day] = firstAgreed.split("-").map(Number);
  const when = new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(firstAgreed.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });
  return `${head}, from the retro closed on ${when}`;
}

/**
 * Every id a link to a retro card can still be followed by: the cards on
 * the boards, and the cards their copies were carried from (an old retro
 * may be deleted while the copy on a later one is open).
 */
export function linkedCardIds(boards: Boards<Card>): Set<string> {
  const ids = new Set<string>();
  for (const c of cardsOf(boards)) {
    ids.add(c.id);
    if (typeof c.carriedFrom === "string") ids.add(c.carriedFrom);
  }
  return ids;
}
