/**
 * Planning Poker's decks, built from the Estimation Guide's scales
 * (lib/constants/scales) so the two tools share one list of values. Poker
 * adds its "can't estimate" cards: "?" and, on Fibonacci, "∞" for too big.
 *
 * In lib rather than the tool folder so the tool.planning_poker.* agent
 * actions use the same decks as the page. The result is the deck sessions
 * have always used, so a stored or broadcast session (which carries its own
 * `scale`) reads the same.
 */

import { scales } from "@/lib/constants/scales";
import { listAnd } from "@/lib/charts/chart-text";

/** Part of the session payload: guests on any build validate it against these three. */
export type ScaleType = "fibonacci" | "tshirt" | "custom";

/** The Estimation Guide's scale each deck is built from. */
export const GUIDE_SCALE: Record<Exclude<ScaleType, "custom">, string> = {
  fibonacci: "Fibonacci",
  tshirt: "T-Shirt",
};

/** A guide scale's values as cards. */
export function cardsOf(name: string): string[] {
  return (scales.find((s) => s.name === name)?.values ?? []).map(String);
}

export const SCALES: Record<ScaleType, string[]> = {
  fibonacci: [...cardsOf(GUIDE_SCALE.fibonacci), "?", "∞"],
  tshirt: [...cardsOf(GUIDE_SCALE.tshirt), "?"],
  custom: [],
};

export const SCALE_LABELS: Record<ScaleType, string> = {
  fibonacci: GUIDE_SCALE.fibonacci,
  tshirt: GUIDE_SCALE.tshirt,
  custom: "Custom",
};

/** The lobby's starting custom deck: the guide's Powers of 2. */
export const DEFAULT_CUSTOM_DECK = cardsOf("Powers of 2").join(", ");

/**
 * The deck's repeated cards, every one of them, or null when each card is
 * there once. Naming only the first repeat cost an edit per repeat.
 */
export function deckRepeatsProblem(cards: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(c, (counts.get(c) ?? 0) + 1);
  const repeats = Array.from(counts).filter(([, n]) => n > 1);
  if (repeats.length === 0) return null;
  if (repeats.length > 1) {
    return `${listAnd(repeats.map(([c]) => `“${c}”`))} are each on the deck more than once.`;
  }
  const [card, n] = repeats[0];
  return `“${card}” is on the deck ${n === 2 ? "twice" : `${n} times`}.`;
}
