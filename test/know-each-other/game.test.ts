// @vitest-environment node
/**
 * Guess the teammate's deck (lib/know-each-other/game): at least 3 people
 * with facts; real or example, never mixed; one fact each or every fact,
 * facts not in a game yet first; at most 6 options, always holding the
 * owner, every name once; the seeded spread; every question playable; at
 * most 50; a title with no one's words. And the writes after a game.
 */

import { describe, expect, it } from "vitest";
import {
  KNOW_DECK_CHANGED,
  KNOW_FACT_BRACKETS,
  KNOW_FACTS_FULL,
  KNOW_GAME_FEW,
  cardsReached,
  cardsUpTo,
  deckFor,
  deckHolds,
  deckLine,
  deckProblem,
  factCounts,
  factsByPerson,
  hiddenFactsLine,
  withFacts,
  withFactsBack,
  withFactsPlayed,
  withoutFacts,
  type KnowDeck,
} from "@/lib/know-each-other/game";
import { KNOW_GAME_NAME } from "@/lib/know-each-other/credit";
import { readKnowProfile } from "@/lib/know-each-other/model";
import { isPlayable } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import type { KnowFact, KnowProfile } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T10:00:00.000Z";
const fact = (id: string, text: string, playedAt?: string): KnowFact => ({
  id,
  text,
  ...(playedAt ? { playedAt } : {}),
});
const person = (id: string, name: string, facts: KnowFact[] = []): KnowProfile => ({
  id,
  name,
  ...(facts.length ? { facts } : {}),
  createdAt: AT,
  updatedAt: AT,
});
/** n people, each with `per` facts. */
const team = (n: number, per = 1, prefix = "know_", name = "Person"): KnowProfile[] =>
  Array.from({ length: n }, (_, i) =>
    person(
      `${prefix}${i}`,
      `${name} ${i}`,
      Array.from({ length: per }, (_, j) => fact(`f${i}-${j}`, `Fact ${j} of person ${i}`))
    )
  );
const deckOf = (profiles: KnowProfile[], way: "one" | "every" = "one", seed = 7): KnowDeck => {
  const r = deckFor(profiles, { way, seed });
  if (!r.ok) throw new Error(r.reason);
  return r.deck;
};

describe("who the deck uses", () => {
  it("needs facts from at least 3 people", () => {
    expect(deckFor(team(2), { way: "one" })).toEqual({ ok: false, reason: KNOW_GAME_FEW });
    expect(KNOW_GAME_FEW).toBe("Add facts for at least 3 people first.");
    expect(deckProblem(team(2))).toBe(KNOW_GAME_FEW);
    expect(deckProblem(team(3))).toBeNull();
    // People without facts don't count, but are offered as names.
    const r = deckFor([...team(3), person("know_x", "Zed")], { way: "one", seed: 1 });
    expect(r.ok).toBe(true);
  });

  it("names everyone its options offer, people without facts included, as held", () => {
    const people = [...team(3), person("know_x", "Zed")];
    const deck = deckOf(people);
    // Zed has no facts, so he owns no card, yet every question offers his name.
    expect(deck.profileIds).not.toContain("know_x");
    expect(deck.game.questions.every((q) => q.options.includes("Zed"))).toBe(true);
    expect(deck.optionIds.sort()).toEqual(["know_0", "know_1", "know_2", "know_x"]);
    // Every owner is held too, and nobody the options never name.
    const big = team(9, 1);
    const wide = deckOf(big);
    const shown = new Set(wide.game.questions.flatMap((q) => q.options));
    expect(wide.optionIds.sort()).toEqual(
      big
        .filter((p) => shown.has(p.name))
        .map((p) => p.id)
        .sort()
    );
    for (const id of wide.profileIds) expect(wide.optionIds).toContain(id);
  });

  it("says when a fact still has brackets", () => {
    const people = [...team(2), person("know_b", "Bea", [fact("fb", "I once [what]")])];
    expect(deckProblem(people)).toBe(`${KNOW_GAME_FEW} 1 fact still has [brackets] to fill in.`);
  });

  it("uses the example only when fewer than 3 real people have facts, never a mix", () => {
    const examples = team(4, 1, exampleId("p"), "Example");
    const exampleDeck = deckOf([...team(2), ...examples]);
    expect(exampleDeck.example).toBe(true);
    expect(exampleDeck.profileIds.every((id) => id.startsWith("example-"))).toBe(true);
    for (const q of exampleDeck.game.questions) {
      expect(q.options.every((o) => o.startsWith("Example"))).toBe(true);
    }
    const realDeck = deckOf([...team(3), ...examples]);
    expect(realDeck.example).toBe(false);
    expect(realDeck.profileIds.every((id) => !id.startsWith("example-"))).toBe(true);
    for (const q of realDeck.game.questions) {
      expect(q.options.every((o) => o.startsWith("Person"))).toBe(true);
    }
  });
});

describe("the questions", () => {
  it("offers at most 6 names, always the owner's, each once", () => {
    const people = team(9, 2);
    const deck = deckOf(people, "every");
    deck.game.questions.forEach((q, i) => {
      const card = deck.cards[i];
      expect(card.questionId).toBe(q.id);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(QUIZ_CAPS.maxOptions);
      const owner = people.find((p) => p.id === card.profileId)!;
      expect(q.options[q.answer[0]]).toBe(owner.name);
      expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(q.options.length);
      // The game's question, its play-only fields dropped, is a playable quiz question.
      const { order: _order, seconds: _seconds, ...item } = q;
      void _order;
      void _seconds;
      expect(isPlayable(item)).toBe(true);
      expect(q.kind).toBe("single");
    });
  });

  it("tells two people of the same name apart", () => {
    const people = [
      person("know_a", "Sam", [fact("a", "Fact A")]),
      person("know_b", "sam", [fact("b", "Fact B")]),
      person("know_c", "Kim", [fact("c", "Fact C")]),
    ];
    const deck = deckOf(people, "every");
    const names = new Set(deck.game.questions.flatMap((q) => q.options));
    expect(names).toEqual(new Set(["Sam", "sam (2)", "Kim"]));
  });

  it("plays one fact each, those not in a game yet first, or every fact", () => {
    const people = [
      person("know_a", "Ann", [fact("a1", "Old one", AT), fact("a2", "New one")]),
      person("know_b", "Ben", [fact("b1", "Only one", AT)]),
      person("know_c", "Cat", [fact("c1", "Cat's")]),
    ];
    const one = deckOf(people, "one");
    expect(one.cards.map((c) => c.factId).sort()).toEqual(["a2", "b1", "c1"]);
    const every = deckOf(people, "every");
    expect(every.cards.map((c) => c.factId).sort()).toEqual(["a1", "a2", "b1", "c1"]);
    expect(factCounts(people)).toEqual({ fresh: 2, played: 2 });
  });

  it("keeps a game to 50 facts, those not in a game yet first", () => {
    const people = team(20, 3).map((p, i) =>
      i < 10 ? { ...p, facts: p.facts!.map((f) => ({ ...f, playedAt: AT })) } : p
    );
    const deck = deckOf(people, "every");
    expect(deck.game.questions).toHaveLength(QUIZ_CAPS.gameItems);
    const fresh = new Set(people.slice(10).flatMap((p) => p.facts!.map((f) => f.id)));
    expect(deck.cards.filter((c) => fresh.has(c.factId))).toHaveLength(30);
  });

  it("never puts two facts by one person in a row when it can avoid it", () => {
    const people = [
      person("know_a", "Ann", [fact("a1", "A one"), fact("a2", "A two"), fact("a3", "A three")]),
      person("know_b", "Ben", [fact("b1", "B one"), fact("b2", "B two")]),
      person("know_c", "Cat", [fact("c1", "C one")]),
    ];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const owners = deckOf(people, "every", seed).cards.map((c) => c.profileId);
      for (let i = 1; i < owners.length; i++) expect(owners[i]).not.toBe(owners[i - 1]);
    }
  });

  it("gives the same deck for the same seed", () => {
    const people = team(5, 2);
    const a = deckOf(people, "every", 42);
    const b = deckOf(people, "every", 42);
    expect(a.cards.map((c) => c.factId)).toEqual(b.cards.map((c) => c.factId));
    expect(a.game.questions.map((q) => q.options)).toEqual(b.game.questions.map((q) => q.options));
  });

  it("has a fixed title and leaves out facts with brackets", () => {
    const people = [...team(3), person("know_x", "Xan", [fact("x", "My [secret] talent")])];
    const deck = deckOf(people, "every");
    expect(deck.game.title).toBe(KNOW_GAME_NAME);
    expect(deck.game.title).toBe("Guess the teammate");
    expect(deck.leftOut).toBe(1);
    expect(deck.cards.map((c) => c.factId)).not.toContain("x");
    expect(deckLine(deck)).toBe("3 facts from 3 people");
  });
});

describe("a deck set up earlier", () => {
  const people = [...team(3, 2), person("know_x", "Zed")];
  const deck = deckOf(people, "every");
  const without = (id: string) => people.filter((p) => p.id !== id);
  const withFact = (id: string, factId: string, text: string | null) =>
    people.map((p) =>
      p.id !== id
        ? p
        : {
            ...p,
            facts: (p.facts ?? []).flatMap((f) =>
              f.id !== factId ? [f] : text === null ? [] : [{ ...f, text }]
            ),
          }
    );

  it("holds while everyone it names and every fact it deals are as they were", () => {
    expect(deckHolds(deck, people)).toBe(true);
    // A person added, or a fact marked as played, changes nothing it shows.
    expect(deckHolds(deck, [...people, person("know_new", "New", [fact("n", "New")])])).toBe(true);
    const played = people.map((p) => withFactsPlayed(p, ["f0-0"], LATER) ?? p);
    expect(deckHolds(deck, played)).toBe(true);
  });

  it("goes stale once a person it names is removed, or one of its facts changes", () => {
    // A fact owner, and someone named only as an option.
    expect(deckHolds(deck, without("know_0"))).toBe(false);
    expect(deckHolds(deck, without("know_x"))).toBe(false);
    expect(deckHolds(deck, [])).toBe(false);
    expect(deckHolds(deck, withFact("know_1", "f1-0", null))).toBe(false);
    expect(deckHolds(deck, withFact("know_1", "f1-0", "Fact 0 of person 1, reworded"))).toBe(false);
    // A rename: the old name is no longer theirs to show.
    const renamed = people.map((p) => (p.id === "know_x" ? { ...p, name: "Zed K." } : p));
    expect(deckHolds(deck, renamed)).toBe(false);
    expect(deck.names).toMatchObject({ know_x: "Zed", know_0: "Person 0" });
    expect(KNOW_DECK_CHANGED).toBe("The people or their facts changed. Set up the game again.");
  });

  it("goes stale when the example it was dealt from is cleared", () => {
    const examples = team(3, 1, exampleId("p"), "Example");
    const exampleDeck = deckOf(examples);
    expect(deckHolds(exampleDeck, examples)).toBe(true);
    expect(deckHolds(exampleDeck, team(2))).toBe(false);
  });
});

describe("after a game", () => {
  const deck = deckOf(team(4, 2), "every", 3);

  it("finds the facts a game reached", () => {
    const ids = deck.game.questions.slice(0, 2).map((q) => q.id);
    expect(cardsReached(deck, ids)).toEqual(deck.cards.slice(0, 2));
    expect(cardsUpTo(deck, 3)).toEqual(deck.cards.slice(0, 3));
    expect(cardsUpTo(deck, 0)).toEqual([]);
    const grouped = factsByPerson(deck.cards);
    expect(Array.from(grouped.values()).flat().sort()).toEqual(
      deck.cards.map((c) => c.factId).sort()
    );
  });

  it("marks facts as played, and skips a person without them", () => {
    const p = person("know_a", "Ann", [fact("a1", "One"), fact("a2", "Two")]);
    const next = withFactsPlayed(p, ["a2"], LATER)!;
    expect(next.facts).toEqual([fact("a1", "One"), fact("a2", "Two", LATER)]);
    expect(readKnowProfile(next)).toEqual(next);
    expect(withFactsPlayed(p, ["gone"], LATER)).toBeNull();
  });

  it("deletes the facts played, and brings them back on Undo while there's room", () => {
    const p = person("know_a", "Ann", [fact("a1", "One", AT), fact("a2", "Two")]);
    const out = withoutFacts(p, ["a1"], LATER)!;
    expect(out.profile.facts).toEqual([fact("a2", "Two")]);
    expect(out.removed).toEqual([fact("a1", "One", AT)]);
    const back = withFactsBack(out.profile, out.removed, LATER)!;
    expect(back.facts?.map((f) => f.id).sort()).toEqual(["a1", "a2"]);
    expect(withoutFacts(p, ["nope"], LATER)).toBeNull();
    const all = withoutFacts(p, ["a1", "a2"], LATER)!;
    expect(all.profile.facts).toBeUndefined();
    const full = person("know_f", "Full", [fact("1", "a"), fact("2", "b"), fact("3", "c")]);
    expect(withFactsBack(full, [fact("4", "d")], LATER)).toBeNull();
  });
});

describe("typing facts", () => {
  const p = person("know_a", "Ann", [fact("a1", "Played one", AT)]);

  it("keeps up to 3, and a fact's played mark only while its words stay", () => {
    const same = withFacts(p, [fact("a1", "Played one", AT), fact("n", "New")], LATER);
    expect(same.ok && same.profile.facts).toEqual([fact("a1", "Played one", AT), fact("n", "New")]);
    const reworded = withFacts(p, [{ ...fact("a1", "Played one, reworded"), playedAt: AT }], LATER);
    expect(reworded.ok && reworded.profile.facts).toEqual([fact("a1", "Played one, reworded")]);
    const tooMany = withFacts(
      p,
      [fact("1", "a"), fact("2", "b"), fact("3", "c"), fact("4", "d")],
      LATER
    );
    expect(tooMany).toEqual({ ok: false, problem: KNOW_FACTS_FULL });
  });

  it("refuses a fact with brackets left in it", () => {
    expect(withFacts(p, [fact("n", "I can [skill]")], LATER)).toEqual({
      ok: false,
      problem: KNOW_FACT_BRACKETS,
    });
    expect(KNOW_FACT_BRACKETS).toBe("Take out the [brackets].");
  });

  it("says how many facts are hidden", () => {
    expect(hiddenFactsLine(p)).toBe("1 fact, hidden until you play");
    expect(hiddenFactsLine(team(1, 3)[0])).toBe("3 facts, hidden until you play");
    expect(hiddenFactsLine(person("know_z", "Zed"))).toBe("No facts yet.");
  });
});
