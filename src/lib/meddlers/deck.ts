/**
 * The Team Structure Game's challenge deck: 16 things that happen to teams,
 * each a card to try every structure against. All in our own words.
 *
 * Pure and server-safe, with no zod: the page, Amr's verbs and the
 * challenges task's no-AI answer (`meddlers.lite.ts`) draw from it.
 */

import { createRng, pick, type Rng } from "@/lib/utils/random";

export interface ChallengeCard {
  /** "deck-<n>": a game's challenge keeps it as `deckId`. */
  id: string;
  text: string;
}

export const CHALLENGE_DECK: readonly ChallengeCard[] = [
  { id: "deck-1", text: "Your biggest customer needs a fix by tomorrow morning." },
  { id: "deck-2", text: "A key specialist leaves the company." },
  { id: "deck-3", text: "Two teams keep changing the same code at the same time." },
  { id: "deck-4", text: "A new law means every screen must change within three months." },
  { id: "deck-5", text: "Half the people are off sick in the same week." },
  { id: "deck-6", text: "The company buys a smaller rival, and its developers join you." },
  { id: "deck-7", text: "A new product line needs people from next quarter." },
  { id: "deck-8", text: "Customers report the same bug in three different places." },
  { id: "deck-9", text: "The budget is cut and one team has to get smaller." },
  { id: "deck-10", text: "A security hole turns up in a part nobody has touched for a year." },
  { id: "deck-11", text: "Sales promises a feature that cuts across every team's work." },
  { id: "deck-12", text: "The platform everyone builds on needs a big upgrade." },
  { id: "deck-13", text: "People in another time zone join the work." },
  { id: "deck-14", text: "New starters take months before they can ship anything." },
  { id: "deck-15", text: "Two teams wait on each other every sprint." },
  { id: "deck-16", text: "Leaders want one person who answers for each part of the product." },
];

/** A card's text for comparing: one line, lower case. */
export const cardKey = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A card not already in the game (by its deck id or its text), picked with
 * `rng`; undefined when every card is in.
 */
export function drawChallenge(
  deck: readonly ChallengeCard[],
  game: { challenges: readonly { text: string; deckId?: string }[] },
  rng?: Rng
): ChallengeCard | undefined {
  const ids = new Set(game.challenges.map((c) => c.deckId).filter(Boolean));
  const texts = new Set(game.challenges.map((c) => cardKey(c.text)));
  return pick(
    deck.filter((card) => !ids.has(card.id) && !texts.has(cardKey(card.text))),
    rng ? { rng } : {}
  );
}

/**
 * Up to `n` cards not in the game, drawn without repeats from a seed (the
 * same seed and game draw the same cards).
 */
export function drawChallenges(
  game: { challenges: readonly { text: string; deckId?: string }[] },
  n: number,
  seed: string
): ChallengeCard[] {
  const rng = createRng(seed);
  const drawn: ChallengeCard[] = [];
  for (let i = 0; i < n; i++) {
    const taken = [...game.challenges, ...drawn.map((c) => ({ text: c.text, deckId: c.id }))];
    const card = drawChallenge(CHALLENGE_DECK, { challenges: taken }, rng);
    if (!card) break;
    drawn.push(card);
  }
  return drawn;
}
