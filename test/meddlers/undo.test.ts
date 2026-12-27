// @vitest-environment node
/**
 * The Team Structure Game's Undo helpers (lib/meddlers/model): each puts
 * back what one change took, into the game as it is when Undo is pressed,
 * so an edit made in between stays. A removed person, structure, team or
 * challenge goes back at its old place with what it had (teams, ratings,
 * the choice) where that's still there; an id or label taken since is
 * renumbered; a full list says why; added challenges and a spread's
 * placements go only while they're still there.
 */

import { describe, expect, it } from "vitest";
import {
  normalizeGame,
  removedChallenge,
  removedPerson,
  removedStructure,
  removedTeam,
  withChallenge,
  withChallengeBack,
  withPerson,
  withPersonBack,
  withPlacement,
  withRating,
  withRatingsUndone,
  withStructure,
  withStructureBack,
  withTeam,
  withTeamBack,
  withoutAddedChallenges,
  withoutChallenge,
  withoutPerson,
  withoutPlacements,
  withoutStructure,
  withoutTeam,
} from "@/lib/meddlers/model";
import { MEDDLERS_MAX, type MeddlersGame } from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";
const P = (n: number) => ({ id: `person-${n}`, label: `Person ${n}` });

const game = (over: Partial<MeddlersGame> = {}): MeddlersGame => ({
  id: "meddlers_1",
  title: "Next year's teams",
  people: [P(1), P(2), P(3), P(4)],
  structures: [
    {
      id: "structure-1",
      name: "Today",
      today: true,
      teams: [
        { id: "team-1", name: "Frontend", people: ["person-1", "person-2"] },
        { id: "team-2", name: "Backend", people: ["person-3", "person-4"] },
      ],
    },
    {
      id: "structure-2",
      name: "By journey",
      teams: [
        { id: "team-1", name: "Browse", people: ["person-2"] },
        { id: "team-2", name: "Buy", people: [] },
      ],
    },
  ],
  challenges: [
    { id: "challenge-1", text: "A key person leaves." },
    { id: "challenge-2", text: "A bank changes its API." },
  ],
  ratings: [
    { structureId: "structure-1", challengeId: "challenge-1", score: 3, source: "typed" },
    { structureId: "structure-2", challengeId: "challenge-2", score: 4, source: "typed" },
  ],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

/** The helper's answer as a game (it says why, as a string, when it can't). */
const asGame = (out: MeddlersGame | string | null): MeddlersGame => {
  if (out === null || typeof out === "string") throw new Error(`not a game: ${String(out)}`);
  return out;
};

describe("a removed person back", () => {
  it("goes back at their place and into each team they were in, keeping edits made since", () => {
    const g = game();
    const removed = removedPerson(g, "person-2")!;
    let now = withoutPerson(g, "person-2");
    now = withPlacement(now, "structure-2", "person-3", "team-2");
    const back = asGame(withPersonBack(now, removed));
    expect(back.people.map((p) => p.id)).toEqual(["person-1", "person-2", "person-3", "person-4"]);
    expect(back.structures[0].teams[0].people).toEqual(["person-1", "person-2"]);
    expect(back.structures[1].teams.map((t) => t.people)).toEqual([["person-2"], ["person-3"]]);
    expect(normalizeGame(back)).toEqual(back);
  });

  it("is renumbered when another person has taken their id or label since", () => {
    const g = game();
    const removed = removedPerson(g, "person-4")!;
    // Person 4 goes, then a new "Person 4" takes the next id, which is person-4 again.
    const made = withPerson(withoutPerson(g, "person-4"), "Person 4");
    if (!("game" in made)) throw new Error(made.problem);
    expect(made.personId).toBe("person-4");
    const back = asGame(withPersonBack(made.game, removed));
    const returned = back.people.find((p) => p.id !== "person-4" && p.label.startsWith("Person 4"));
    expect(returned).toEqual({ id: "person-5", label: "Person 4 2" });
    // Their old team gets them, under the new id; the new person stays unplaced.
    expect(back.structures[0].teams[1].people).toEqual(["person-3", "person-5"]);
    expect(normalizeGame(back)).toEqual(back);
  });

  it("says why when the game is full since, and a missing person is nothing to take", () => {
    const g = game();
    const removed = removedPerson(g, "person-1")!;
    const full = {
      ...withoutPerson(g, "person-1"),
      people: Array.from({ length: MEDDLERS_MAX.people }, (_, i) => P(i + 10)),
    };
    expect(withPersonBack(full, removed)).toBe(
      `A game holds ${MEDDLERS_MAX.people} people at most, so Person 1 can't come back.`
    );
    expect(removedPerson(g, "person-99")).toBeNull();
  });
});

describe("a removed structure back", () => {
  it("comes back with its ratings and as the one chosen, keeping a rating given since", () => {
    const g = { ...game(), chosenId: "structure-2" };
    const removed = removedStructure(g, "structure-2")!;
    let now = withoutStructure(g, "structure-2");
    now = withRating(now, {
      structureId: "structure-1",
      challengeId: "challenge-2",
      score: 2,
      source: "typed",
    });
    const back = asGame(withStructureBack(now, removed));
    expect(back.structures.map((s) => s.id)).toEqual(["structure-1", "structure-2"]);
    expect(back.chosenId).toBe("structure-2");
    expect(back.ratings).toHaveLength(3);
    expect(back.ratings).toContainEqual(g.ratings[1]);
    expect(normalizeGame(back)).toEqual(back);
  });

  it("drops its today mark when another structure has it, and gets a new id when its own is taken", () => {
    const g = game();
    const removed = removedStructure(g, "structure-1")!;
    let now = withoutStructure(g, "structure-1");
    const made = withStructure(now, { name: "Platform", today: true });
    if (!("game" in made)) throw new Error(made.problem);
    now = withoutPerson(made.game, "person-1");
    expect(made.structureId).toBe("structure-3");
    const back = asGame(withStructureBack(now, removed));
    const today = back.structures.find((s) => s.name === "Today")!;
    expect(today.today).toBeUndefined();
    expect(back.structures.filter((s) => s.today).map((s) => s.name)).toEqual(["Platform"]);
    // Its rating follows it, and a person gone since isn't put back in its teams.
    expect(back.ratings.filter((r) => r.structureId === today.id)).toHaveLength(1);
    expect(today.teams[0].people).toEqual(["person-2"]);
    expect(normalizeGame(back)).toEqual(back);
  });
});

describe("a removed team back", () => {
  it("comes back with its people not placed elsewhere since, or says why not", () => {
    const g = game();
    const removed = removedTeam(g, "structure-1", "team-1")!;
    let now = withoutTeam(g, "structure-1", "team-1");
    now = withPlacement(now, "structure-1", "person-2", "team-2");
    const back = asGame(withTeamBack(now, removed));
    expect(back.structures[0].teams.map((t) => [t.id, t.name, t.people])).toEqual([
      ["team-1", "Frontend", ["person-1"]],
      ["team-2", "Backend", ["person-3", "person-4", "person-2"]],
    ]);
    const named = withTeam(withoutTeam(g, "structure-1", "team-1"), "structure-1", "frontend");
    if (!("game" in named)) throw new Error(named.problem);
    expect(withTeamBack(named.game, removed)).toBe("Frontend is already a team in Today.");
    expect(withTeamBack(withoutStructure(g, "structure-1"), removed)).toBe(
      "That structure isn't here any more, so Frontend can't come back."
    );
  });
});

describe("a removed challenge back", () => {
  it("comes back at its place with its ratings, under a new id when its own is taken", () => {
    const g = game();
    const removed = removedChallenge(g, "challenge-2")!;
    const made = withChallenge(withoutChallenge(g, "challenge-2"), "A new rule arrives.");
    if (!("game" in made)) throw new Error(made.problem);
    expect(made.challengeId).toBe("challenge-2");
    const back = asGame(withChallengeBack(made.game, removed));
    expect(back.challenges.map((c) => [c.id, c.text])).toEqual([
      ["challenge-1", "A key person leaves."],
      ["challenge-3", "A bank changes its API."],
      ["challenge-2", "A new rule arrives."],
    ]);
    expect(back.ratings).toContainEqual({ ...g.ratings[1], challengeId: "challenge-3" });
    expect(normalizeGame(back)).toEqual(back);
  });

  it("says why when it's in the game again or the game is full", () => {
    const g = game();
    const removed = removedChallenge(g, "challenge-1")!;
    expect(withChallengeBack(g, removed)).toBe("That challenge is already in the game.");
    const full = {
      ...withoutChallenge(g, "challenge-1"),
      challenges: Array.from({ length: MEDDLERS_MAX.challenges }, (_, i) => ({
        id: `challenge-${i + 5}`,
        text: `Challenge ${i + 5}.`,
      })),
    };
    expect(withChallengeBack(full, removed)).toBe(
      `A game holds ${MEDDLERS_MAX.challenges} challenges at most, so this one can't come back.`
    );
  });
});

describe("added challenges and a spread taken back", () => {
  it("removes only the challenges an accept added, and only while they're there", () => {
    const g = game();
    const made = withChallenge(g, "A new rule arrives.");
    if (!("game" in made)) throw new Error(made.problem);
    const added = made.game.challenges.filter((c) => c.id === made.challengeId);
    const rated = withRating(made.game, {
      structureId: "structure-1",
      challengeId: made.challengeId,
      score: 2,
      source: "typed",
    });
    const back = withoutAddedChallenges(rated, added)!;
    expect(back.challenges).toEqual(g.challenges);
    expect(back.ratings).toEqual(g.ratings);
    // Gone, or another challenge under its id since: nothing to take back.
    expect(withoutAddedChallenges(g, added)).toBeNull();
    const other = withChallenge(g, "Something else.");
    if (!("game" in other)) throw new Error(other.problem);
    expect(withoutAddedChallenges(other.game, added)).toBeNull();
  });

  it("unplaces only the people a spread placed who are still where it put them", () => {
    const g = withPlacement(
      withPlacement(game(), "structure-2", "person-1", "team-2"),
      "structure-2",
      "person-3",
      "team-2"
    );
    const placed = [
      { personId: "person-1", teamId: "team-2" },
      { personId: "person-3", teamId: "team-2" },
    ];
    // Person 3 was moved since: they stay where they were moved to.
    const moved = withPlacement(g, "structure-2", "person-3", "team-1");
    const back = withoutPlacements(moved, "structure-2", placed)!;
    expect(back.structures[1].teams.map((t) => t.people)).toEqual([["person-2", "person-3"], []]);
    expect(withoutPlacements(game(), "structure-2", placed)).toBeNull();
  });
});

describe("a saved round taken back", () => {
  it("takes out only the round's own ratings, putting back the ones it replaced", () => {
    const before = game();
    const saved = [
      { structureId: "structure-1", challengeId: "challenge-1", score: 3.2, answers: 5 },
      { structureId: "structure-2", challengeId: "challenge-1", score: 4.2, answers: 5 },
    ].map((r) => ({ ...r, source: "room" as const }));
    const typed = {
      structureId: "structure-1",
      challengeId: "challenge-2",
      score: 2,
      source: "typed" as const,
    };
    const now = [...saved, typed].reduce(withRating, before);
    const back = withRatingsUndone(now, saved, before)!;
    expect(back.ratings).toHaveLength(3);
    expect(back.ratings).toEqual(expect.arrayContaining([...before.ratings, typed]));
    // One of the round's scores rated again by hand stays as it is now.
    const again = withRating(now, { ...saved[1], score: 1, source: "typed" });
    const kept = withRatingsUndone(again, saved, before)!;
    expect(kept.ratings.find((r) => r.score === 1)).toMatchObject({ structureId: "structure-2" });
    expect(withRatingsUndone(before, saved, before)).toBeNull();
  });
});
