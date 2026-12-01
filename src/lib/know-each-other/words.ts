/**
 * The Johari window's three word sets, 12 words each, all our own words:
 * every word is kind and about working together, and nothing is typed
 * free. None of the 36 comes from the widely used 56-adjective Johari
 * exercise list. Each word has an id (the sectioned kit's id shape), so a
 * saved window keeps its picks if a word's wording changes.
 *
 * Why 12: twelve whole-width checkbox rows fit one phone screen, and 12 is
 * the vote kit's most choice options, which keeps a borrowed Quick Vote
 * room possible later.
 *
 * Also `plural`, for the nouns `unitAfter` doesn't know (answer, branch,
 * fact, word). Pure and server-safe.
 */

import type { KnowWordSetId } from "@/lib/stores/workspace-types";

export interface KnowWord {
  id: string;
  label: string;
}

export interface KnowWordSet {
  id: KnowWordSetId;
  name: string;
  words: readonly KnowWord[];
}

const words = (pairs: readonly (readonly [string, string])[]): KnowWord[] =>
  pairs.map(([id, label]) => ({ id, label }));

/** The three sets, in the order a picker lists them. */
export const KNOW_WORD_SETS: readonly KnowWordSet[] = [
  {
    id: "how-i-work",
    name: "How I work",
    words: words([
      ["steady", "Steady under pressure"],
      ["thorough", "Thorough"],
      ["quick-start", "Quick to start"],
      ["sees-it-through", "Sees it through"],
      ["tidy", "Keeps things tidy"],
      ["big-picture", "Big-picture thinker"],
      ["detail", "Spots the detail"],
      ["inventive", "Inventive"],
      ["practical", "Practical"],
      ["persistent", "Persistent"],
      ["good-questions", "Asks good questions"],
      ["learns-fast", "Learns fast"],
    ]),
  },
  {
    id: "with-people",
    name: "With other people",
    words: words([
      ["listener", "Good listener"],
      ["encouraging", "Encouraging"],
      ["plain-spoken", "Plain-spoken"],
      ["tactful", "Tactful"],
      ["funny", "Funny"],
      ["generous", "Generous with time"],
      ["brings-people-in", "Brings people in"],
      ["approachable", "Easy to approach"],
      ["fair", "Fair"],
      ["says-thanks", "Quick to say thanks"],
      ["settles-the-room", "Settles the room"],
      ["honest", "Honest"],
    ]),
  },
  {
    id: "what-i-bring",
    name: "What I bring",
    words: words([
      ["curious", "Curious"],
      ["hard-topics", "Raises hard topics"],
      ["reliable", "Reliable"],
      ["flexible", "Flexible"],
      ["explains", "Explains things well"],
      ["spots-risks", "Spots risks early"],
      ["keeps-focus", "Keeps us focused"],
      ["lifts-the-mood", "Lifts the mood"],
      ["makes-it-simple", "Makes ideas simple"],
      ["speaks-for-users", "Speaks up for users"],
      ["owns-mistakes", "Owns mistakes"],
      ["decides", "Decides when needed"],
    ]),
  },
];

/** The default set: the one a new window and a fill-in link start on. */
export const DEFAULT_WORD_SET: KnowWordSetId = "with-people";

/** A set by id (the default set for an unknown id). */
export function wordSet(id: string | undefined): KnowWordSet {
  return KNOW_WORD_SETS.find((s) => s.id === id) ?? KNOW_WORD_SETS[1];
}

/** A word's label in its set, or null for an id the set doesn't have. */
export function wordLabel(setId: string, wordId: string): string | null {
  return wordSet(setId).words.find((w) => w.id === wordId)?.label ?? null;
}

/** "1 fact", "3 facts", "1 branch", "2 branches": a count and its noun. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
