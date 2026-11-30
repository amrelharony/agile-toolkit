/**
 * Guess the teammate: the deck, built in memory from the facts people gave
 * for the game, and the writes after a game. No quiz bank is stored: the
 * facts stay in each person's row, so Remove takes them out and no agent
 * reads them.
 *
 * The deck (`deckFor`):
 *  - real people's facts once at least 3 people have facts that can be
 *    played; otherwise, with the example loaded, the example's only; never
 *    a mix. With neither: "Add facts for at least 3 people first.";
 *  - "One fact each" (each person's first fact not in a game yet, else
 *    their first) or "Every fact", at most `QUIZ_CAPS.gameItems`, facts not
 *    in a game yet first;
 *  - in a seeded spread that never puts two facts by one person in a row
 *    when it can avoid it;
 *  - each fact a one-answer question: the fact as written, and as options
 *    its owner plus up to 5 others from the same people (real or example),
 *    seeded, each name made unique (" (2)") so no two options read alike.
 *
 * The game's title is fixed text, so the room and Amr's room status never
 * carry anyone's words. A fact with a "[…]" left in it is refused where it
 * is typed, and the deck still filters with `isPlayable` and counts what
 * it left out.
 *
 * Pure: no React, no store, no realtime code, no AI.
 */

import { hasPlaceholder, isPlayable, newQuizItemId } from "@/lib/quiz/bank";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import { QUIZ_CAPS, QUIZ_DEFAULT_BOARD, QUIZ_DEFAULT_SECONDS } from "@/lib/quiz/limits";
import { boardName } from "@/lib/quiz/score";
import {
  KNOW_MAX,
  type KnowFact,
  type KnowProfile,
  type QuizItem,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { createRng, shuffle, type Rng } from "@/lib/utils/random";
import { KNOW_GAME_NAME } from "./credit";
import type { KnowWrite } from "./model";
import { plural } from "./words";

/** People with facts a game needs. */
export const KNOW_GAME_MIN_PEOPLE = 3;

/** The most options a question offers: its owner and 5 others. */
export const KNOW_GAME_OPTIONS = QUIZ_CAPS.maxOptions;

/** Why there's no deck yet. */
export const KNOW_GAME_FEW = `Add facts for at least ${KNOW_GAME_MIN_PEOPLE} people first.`;

/** Why a typed fact is refused: a "[…]" is left in it. */
export const KNOW_FACT_BRACKETS = "Take out the [brackets].";

/** Why a fact can't be added: the person has 3 already. */
export const KNOW_FACTS_FULL = `Each person gives up to ${KNOW_MAX.facts} facts. Delete one first.`;

/** How many facts go in: one a person, or all of them. */
export type DeckWay = "one" | "every";

/** One question of the deck: whose fact it is. */
export interface DeckCard {
  questionId: string;
  profileId: string;
  factId: string;
}

export interface KnowDeck {
  game: QuizGame;
  /** In play order, one per question. */
  cards: DeckCard[];
  /** Whose facts the deck holds, in play order of their first fact (the played marks, the counts). */
  profileIds: string[];
  /**
   * Everyone whose name the deck's questions offer as an option, each
   * card's owner included: the people a live game holds from Remove.
   */
  optionIds: string[];
  /** Each of them by profile id: their name as it was dealt. */
  names: Record<string, string>;
  /** The example's facts (never played on phones, and nothing is saved). */
  example: boolean;
  /** Facts left out because they can't be played (a "[…]" left in them). */
  leftOut: number;
}

export type DeckResult = { ok: true; deck: KnowDeck } | { ok: false; reason: string };

const playableFact = (f: KnowFact) => f.text.trim() !== "" && !hasPlaceholder(f.text);

/** People with at least one fact that can be played. */
const factHolders = (people: readonly KnowProfile[]) =>
  people.filter((p) => (p.facts ?? []).some(playableFact));

/** Facts that can't be played, among these people's. */
const unplayable = (people: readonly KnowProfile[]) =>
  people.reduce((n, p) => n + (p.facts ?? []).filter((f) => !playableFact(f)).length, 0);

/**
 * Which people a game would use: the real ones once 3 of them have facts,
 * else the example's, else none.
 */
export function deckPeople(profiles: readonly KnowProfile[]): {
  people: KnowProfile[];
  example: boolean;
} | null {
  const real = profiles.filter((p) => !isExampleId(p.id));
  if (factHolders(real).length >= KNOW_GAME_MIN_PEOPLE) return { people: real, example: false };
  const examples = profiles.filter((p) => isExampleId(p.id));
  if (factHolders(examples).length >= KNOW_GAME_MIN_PEOPLE) {
    return { people: examples, example: true };
  }
  return null;
}

/** Why no game can be set up yet, or null when one can. */
export function deckProblem(profiles: readonly KnowProfile[]): string | null {
  if (deckPeople(profiles)) return null;
  const left = unplayable(profiles);
  return left > 0
    ? `${KNOW_GAME_FEW} ${plural(left, "fact")} still ${left === 1 ? "has" : "have"} [brackets] to fill in.`
    : KNOW_GAME_FEW;
}

/** How many facts the people here have that aren't in a game yet, and how many were. */
export function factCounts(people: readonly KnowProfile[]): { fresh: number; played: number } {
  let fresh = 0;
  let played = 0;
  for (const p of people) {
    for (const f of p.facts ?? []) {
      if (!playableFact(f)) continue;
      if (f.playedAt) played++;
      else fresh++;
    }
  }
  return { fresh, played };
}

/** Each person's name as an option shows it: one line, unique by case and spaces (" (2)"). */
function optionNames(people: readonly KnowProfile[]): Map<string, string> {
  const taken: string[] = [];
  const out = new Map<string, string>();
  for (const p of people) {
    const name = boardName(p.name.replace(/\s+/g, " ").trim(), taken);
    taken.push(name.toLowerCase());
    out.set(p.id, name);
  }
  return out;
}

interface Pick {
  profileId: string;
  fact: KnowFact;
}

/**
 * A seeded spread: the owner with the most cards left goes next, never the
 * one just played while another remains (ties in a seeded order), so two
 * facts by one person sit apart wherever they can.
 */
function spread(picks: readonly Pick[], rng: Rng): Pick[] {
  const owners = shuffle(Array.from(new Set(picks.map((p) => p.profileId))), rng);
  const queues = new Map(
    owners.map((id) => [
      id,
      shuffle(
        picks.filter((p) => p.profileId === id),
        rng
      ),
    ])
  );
  const out: Pick[] = [];
  let last: string | null = null;
  while (out.length < picks.length) {
    let best: string | null = null;
    for (const id of owners) {
      const left = queues.get(id)!.length;
      if (left === 0 || id === last) continue;
      if (best === null || left > queues.get(best)!.length) best = id;
    }
    // Only the last owner has cards left: they go again.
    const next: string = best ?? last!;
    out.push(queues.get(next)!.shift()!);
    last = next;
  }
  return out;
}

/**
 * The deck for a game: see the module's comment. `seed` makes it
 * repeatable (a test); without one each set-up is a fresh shuffle.
 */
export function deckFor(
  profiles: readonly KnowProfile[],
  opts: { way: DeckWay; seed?: number | string; gameId?: string }
): DeckResult {
  const chosen = deckPeople(profiles);
  if (!chosen) return { ok: false, reason: deckProblem(profiles) ?? KNOW_GAME_FEW };
  const { people, example } = chosen;
  const rng = createRng(opts.seed);

  // Each person's playable facts, those not in a game yet first.
  const facts = new Map(
    people.map((p) => {
      const playable = (p.facts ?? []).filter(playableFact);
      return [
        p.id,
        [...playable.filter((f) => !f.playedAt), ...playable.filter((f) => f.playedAt)],
      ];
    })
  );
  let picks: Pick[] = [];
  for (const p of people) {
    const mine = facts.get(p.id) ?? [];
    const take = opts.way === "one" ? mine.slice(0, 1) : mine;
    for (const fact of take) picks.push({ profileId: p.id, fact });
  }
  // Over the cap, facts not in a game yet stay first (seeded within each).
  if (picks.length > QUIZ_CAPS.gameItems) {
    const fresh = shuffle(
      picks.filter((x) => !x.fact.playedAt),
      rng
    );
    const played = shuffle(
      picks.filter((x) => x.fact.playedAt),
      rng
    );
    picks = [...fresh, ...played].slice(0, QUIZ_CAPS.gameItems);
  }
  const order = spread(picks, rng);

  const names = optionNames(people);
  const cards: DeckCard[] = [];
  const items: QuizItem[] = [];
  /** Question id → the people its options name, the owner first. */
  const named = new Map<string, string[]>();
  for (const pick of order) {
    const others = shuffle(
      people.filter((p) => p.id !== pick.profileId),
      rng
    ).slice(0, KNOW_GAME_OPTIONS - 1);
    const item: QuizItem = {
      id: newQuizItemId(),
      kind: "single",
      prompt: pick.fact.text,
      options: [names.get(pick.profileId)!, ...others.map((p) => names.get(p.id)!)],
      answer: [0],
      source: "typed",
    };
    if (!isPlayable(item)) continue;
    items.push(item);
    cards.push({ questionId: item.id, profileId: pick.profileId, factId: pick.fact.id });
    named.set(item.id, [pick.profileId, ...others.map((p) => p.id)]);
  }
  const game = gameFromQuestions(items, {
    id: opts.gameId ?? `know_game_${newQuizItemId()}`,
    title: KNOW_GAME_NAME,
    seed: opts.seed,
    shuffleQuestions: false,
    shuffleOptions: true,
    defaultSeconds: QUIZ_DEFAULT_SECONDS,
    speed: false,
    board: QUIZ_DEFAULT_BOARD,
    max: QUIZ_CAPS.gameItems,
  });
  if (!game) return { ok: false, reason: KNOW_GAME_FEW };
  const inGame = new Set(game.questions.map((q) => q.id));
  const played = cards.filter((c) => inGame.has(c.questionId));
  const optionIds = Array.from(new Set(played.flatMap((c) => named.get(c.questionId) ?? [])));
  return {
    ok: true,
    deck: {
      game,
      cards: played,
      profileIds: Array.from(new Set(played.map((c) => c.profileId))),
      optionIds,
      names: Object.fromEntries(
        optionIds.map((id) => [id, people.find((p) => p.id === id)?.name ?? ""])
      ),
      example,
      leftOut: unplayable(people) + (items.length - played.length),
    },
  };
}

/** Why a deck set up earlier was dropped: what it would show has changed. */
export const KNOW_DECK_CHANGED = "The people or their facts changed. Set up the game again.";

/** Why an open room's game can't start: what its deck would show has changed (a sync). */
export const KNOW_DECK_CHANGED_LIVE =
  "The people or their facts changed. End room, then set up the game again.";

/**
 * Whether a deck set up earlier still matches the people here: everyone
 * its options name is still here under the same name, and each card's
 * fact is still theirs, worded as it was dealt. A person removed (their
 * facts and name with them) or renamed, or a fact deleted or reworded
 * since, makes it stale, so a game never shows what was taken out.
 */
export function deckHolds(deck: KnowDeck, profiles: readonly KnowProfile[]): boolean {
  const byId = new Map(profiles.map((p) => [p.id, p]));
  if (deck.optionIds.some((id) => byId.get(id)?.name !== deck.names[id])) return false;
  const prompts = new Map(deck.game.questions.map((q) => [q.id, q.prompt]));
  return deck.cards.every((c) => {
    const fact = (byId.get(c.profileId)?.facts ?? []).find((f) => f.id === c.factId);
    return fact !== undefined && fact.text === prompts.get(c.questionId);
  });
}

/** "4 facts from 4 people", for the set-up line. */
export function deckLine(deck: KnowDeck): string {
  const people = deck.profileIds.length;
  return `${plural(deck.cards.length, "fact")} from ${people} ${people === 1 ? "person" : "people"}`;
}

/** The cards of the questions a game reached, in play order. */
export function cardsReached(deck: KnowDeck, questionIds: Iterable<string>): DeckCard[] {
  const ids = new Set(questionIds);
  return deck.cards.filter((c) => ids.has(c.questionId));
}

/** The first `n` cards: the questions a live game opened, in play order. */
export function cardsUpTo(deck: KnowDeck, n: number): DeckCard[] {
  return deck.cards.slice(0, Math.max(0, Math.floor(n)));
}

/** Cards grouped by person: profile id → fact ids. */
export function factsByPerson(cards: readonly DeckCard[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const c of cards) out.set(c.profileId, [...(out.get(c.profileId) ?? []), c.factId]);
  return out;
}

/* ── Writes ───────────────────────────────────────────────────────── */

/**
 * The person's facts after an edit in the Game tab: at most 3, none with a
 * "[…]" left in it (refused, never cut). A fact keeps when it was played
 * only while its words stay the same: reworded, it's a new fact.
 */
export function withFacts(p: KnowProfile, next: readonly KnowFact[], now: string): KnowWrite {
  if (next.length > KNOW_MAX.facts) return { ok: false, problem: KNOW_FACTS_FULL };
  if (next.some((f) => hasPlaceholder(f.text))) return { ok: false, problem: KNOW_FACT_BRACKETS };
  const before = new Map((p.facts ?? []).map((f) => [f.id, f]));
  const facts: KnowFact[] = next.map((f) => {
    const was = before.get(f.id);
    const kept: KnowFact = { id: f.id, text: f.text };
    if (f.owner) kept.owner = f.owner;
    if (was?.playedAt && was.text === f.text) kept.playedAt = was.playedAt;
    return kept;
  });
  const out: KnowProfile = { ...p, updatedAt: now };
  if (facts.length > 0) out.facts = facts;
  else delete out.facts;
  return { ok: true, profile: out };
}

/** The person with these facts marked as in a game at `at`; null when none of them is there. */
export function withFactsPlayed(
  p: KnowProfile,
  factIds: readonly string[],
  at: string
): KnowProfile | null {
  const ids = new Set(factIds);
  if (!(p.facts ?? []).some((f) => ids.has(f.id))) return null;
  return {
    ...p,
    facts: (p.facts ?? []).map((f) => (ids.has(f.id) ? { ...f, playedAt: at } : f)),
    updatedAt: at,
  };
}

/** The person without these facts, and the facts taken out; null when none of them is there. */
export function withoutFacts(
  p: KnowProfile,
  factIds: readonly string[],
  now: string
): { profile: KnowProfile; removed: KnowFact[] } | null {
  const ids = new Set(factIds);
  const removed = (p.facts ?? []).filter((f) => ids.has(f.id));
  if (removed.length === 0) return null;
  const facts = (p.facts ?? []).filter((f) => !ids.has(f.id));
  const out: KnowProfile = { ...p, updatedAt: now };
  if (facts.length > 0) out.facts = facts;
  else delete out.facts;
  return { profile: out, removed };
}

/**
 * The person with deleted facts back (an Undo), ahead of any typed since,
 * while there's room under the cap; one already there again is skipped.
 * Null when nothing can go back.
 */
export function withFactsBack(
  p: KnowProfile,
  facts: readonly KnowFact[],
  now: string
): KnowProfile | null {
  const have = new Set((p.facts ?? []).map((f) => f.id));
  const back = facts.filter((f) => !have.has(f.id));
  if (back.length === 0) return null;
  const room = Math.max(0, KNOW_MAX.facts - have.size);
  if (room === 0) return null;
  return { ...p, facts: [...back.slice(0, room), ...(p.facts ?? [])], updatedAt: now };
}

/** "3 facts, hidden until you play", or "No facts yet." */
export function hiddenFactsLine(p: KnowProfile): string {
  const n = (p.facts ?? []).length;
  return n === 0 ? "No facts yet." : `${plural(n, "fact")}, hidden until you play`;
}
