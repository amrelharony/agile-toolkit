// @vitest-environment node
/**
 * The Team Structure Game's model: the reader every page, verb and next
 * step shares (labels numbered, ids reminted, one team per person per
 * structure, ratings of gone structures dropped), findPerson's ambiguity,
 * the people's four sources, structures and teams, the board, the deck
 * drawn without repeats, ratings and the compare, the gaps, and going on:
 * the plan from today's structure and the map's new teams.
 */

import { describe, expect, it } from "vitest";
import { layoutProblems } from "@/lib/boards/model";
import { CHALLENGE_DECK, drawChallenge, drawChallenges } from "@/lib/meddlers/deck";
import {
  blankGame,
  boardCards,
  boardLayout,
  compareStructures,
  findPerson,
  labelOnlyCount,
  mapTeamsFromChoice,
  normalizeGame,
  peopleFromSource,
  planFromChoice,
  readMeddlersGames,
  roleLabels,
  structureGaps,
  teamNameProblem,
  unplacedIn,
  validateGame,
  withCardPlaced,
  withChallenge,
  withChosen,
  withCopy,
  withPerson,
  withPlacement,
  withRating,
  withStructure,
  withTeam,
  withTeamChange,
  withToday,
  withoutChallenge,
  withoutPerson,
  withoutStructure,
} from "@/lib/meddlers/model";
import {
  COPE_SCALE,
  challengeFromRoundId,
  ratingQuestionnaire,
  scoresFromResult,
} from "@/lib/meddlers/rating";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { MEDDLERS_MAX, type MeddlersGame, type TeamMember } from "@/lib/stores/workspace-types";
import { createRng } from "@/lib/utils/random";
import { exampleId } from "@/lib/utils/example-id";
import { MEDDLERS_GAME } from "../stores/phase44-fixtures";

const AT = "2026-11-20T09:00:00.000Z";
const P = (n: number) => ({ id: `person-${n}`, label: `Person ${n}` });

const game = (over: Partial<MeddlersGame> = {}): MeddlersGame => ({
  id: "meddlers_1",
  title: "Next year's teams",
  peopleFrom: "placeholders",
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
        { id: "team-1", name: "Browse", type: "stream-aligned", people: ["person-1", "person-3"] },
        { id: "team-2", name: "Buy", people: ["person-2"] },
      ],
    },
  ],
  challenges: [
    { id: "challenge-1", text: "A key person leaves." },
    { id: "challenge-2", text: "A bank changes its API." },
  ],
  ratings: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const member = (id: string, name: string, role?: string): TeamMember => ({
  id,
  name,
  ...(role ? { role } : {}),
});

describe("the deck", () => {
  it("holds 16 cards in our own words, each id once", () => {
    expect(CHALLENGE_DECK).toHaveLength(16);
    expect(new Set(CHALLENGE_DECK.map((c) => c.id)).size).toBe(16);
    for (const c of CHALLENGE_DECK)
      expect(c.text.length).toBeLessThanOrEqual(MEDDLERS_MAX.challenge);
  });

  it("never draws a card already in the game, by id or text, and runs out", () => {
    const g = game({
      challenges: [
        { id: "challenge-1", text: CHALLENGE_DECK[0].text },
        { id: "challenge-2", text: "x", deckId: CHALLENGE_DECK[1].id },
      ],
    });
    for (let i = 0; i < 30; i++) {
      const card = drawChallenge(CHALLENGE_DECK, g, createRng(i))!;
      expect([CHALLENGE_DECK[0].id, CHALLENGE_DECK[1].id]).not.toContain(card.id);
    }
    const all = game({
      challenges: CHALLENGE_DECK.map((c, i) => ({ id: `challenge-${i + 1}`, text: c.text })),
    });
    expect(drawChallenge(CHALLENGE_DECK, all)).toBeUndefined();
  });

  it("draws the same cards from the same seed, each once", () => {
    const a = drawChallenges(game(), 3, "seed");
    expect(a).toHaveLength(3);
    expect(new Set(a.map((c) => c.id)).size).toBe(3);
    expect(drawChallenges(game(), 3, "seed")).toEqual(a);
  });
});

describe("readMeddlersGames", () => {
  it("reads the base's fixture as it is", () => {
    expect(normalizeGame(MEDDLERS_GAME)).toEqual(MEDDLERS_GAME);
  });

  it("numbers repeated labels, remints odd ids, and keeps a person in one team per structure", () => {
    const g = normalizeGame({
      id: "meddlers_x",
      people: [
        { id: "a", label: "Developer" },
        { id: "person-2", label: "developer" },
        { id: "person-2", label: "Tester" },
        { label: " " },
      ],
      structures: [
        {
          id: "s",
          name: "",
          today: true,
          teams: [
            { id: "Team A", name: "A", people: ["a", "person-2", "ghost"] },
            { id: "team-2", name: "B", type: "nope", people: ["a"] },
          ],
        },
        { id: "structure-9", name: "Second", today: true, teams: [] },
      ],
      challenges: [
        { id: "c", text: "One" },
        { id: "challenge-5", text: "" },
      ],
      ratings: [
        { structureId: "s", challengeId: "c", score: 3.14, source: "room", answers: 4 },
        { structureId: "s", challengeId: "c", score: 2, source: "typed" },
        { structureId: "structure-9", challengeId: "c", score: 9, source: "typed" },
        { structureId: "gone", challengeId: "c", score: 2, source: "typed" },
      ],
      chosenId: "gone",
    })!;
    expect(g.title).toBe("Untitled game");
    expect(g.people.map((p) => [p.id, p.label])).toEqual([
      ["person-1", "Developer"],
      ["person-2", "developer 2"],
      ["person-3", "Tester"],
    ]);
    const [first, second] = g.structures;
    expect(first.id).toBe("structure-1");
    expect(first.name).toBe("Structure 1");
    expect(first.teams.map((t) => [t.id, t.people])).toEqual([
      ["team-1", ["person-1", "person-2"]],
      ["team-2", []],
    ]);
    expect(first.teams[1].type).toBeUndefined();
    expect(second.today).toBeUndefined();
    expect(g.challenges).toEqual([{ id: "challenge-1", text: "One" }]);
    expect(g.ratings).toEqual([
      {
        structureId: "structure-1",
        challengeId: "challenge-1",
        score: 3.1,
        source: "room",
        answers: 4,
      },
    ]);
    expect(g.chosenId).toBeUndefined();
  });

  it("drops rows without an id and sorts the newest change first", () => {
    const rows = readMeddlersGames([
      game({ id: "a", updatedAt: "2026-11-01T00:00:00Z" }),
      game({ id: "b", updatedAt: "2026-11-05T00:00:00Z" }),
      { title: "no id" },
    ]);
    expect(rows.map((g) => g.id)).toEqual(["b", "a"]);
  });
});

describe("people", () => {
  it("finds a person by label, and calls the base of numbered labels ambiguous", () => {
    const g = game({
      people: [
        { id: "person-1", label: "Developer 1" },
        { id: "person-2", label: "Developer 2" },
        { id: "person-3", label: "Tester 1" },
      ],
    });
    expect(findPerson(g, "developer 2")).toEqual({ person: g.people[1] });
    expect(findPerson(g, "Developer")).toEqual({ ambiguous: ["Developer 1", "Developer 2"] });
    expect(findPerson(g, "Tester")).toEqual({ person: g.people[2] });
    expect(findPerson(g, "Designer")).toBeNull();
  });

  it("labels the team by role, numbered when shared, and a member with no role as Person N", () => {
    const roster = [
      member("m1", "Ana", "Developer"),
      member("m2", "Sam", "developer"),
      member("m3", "Lea", "Tester"),
      member("m4", "Kim"),
      member(exampleId("m5"), "Example", "Developer"),
    ];
    expect(roleLabels(roster)).toEqual(["Developer 1", "developer 2", "Tester", "Person 1"]);
    expect(peopleFromSource("names", { roster }).map((p) => [p.label, p.memberId])).toEqual([
      ["Ana", "m1"],
      ["Sam", "m2"],
      ["Lea", "m3"],
      ["Kim", "m4"],
    ]);
    expect(peopleFromSource("placeholders", { placeholders: 3 }).map((p) => p.label)).toEqual([
      "Person 1",
      "Person 2",
      "Person 3",
    ]);
    expect(peopleFromSource("typed", { typed: ["Ana", "ana", "Bo"] }).map((p) => p.label)).toEqual([
      "Ana",
      "ana 2",
      "Bo",
    ]);
  });

  it("checks the new game: a title, a source and at least two people", () => {
    const empty = { title: "", context: "", source: "" as const, typed: [], placeholders: "" };
    expect(validateGame(empty, [])).toEqual({
      ok: false,
      errors: {
        title: "Give the game a title, such as “Next year's teams”.",
        source: "Pick where the people come from.",
      },
    });
    expect(
      validateGame({ ...empty, title: "G", source: "names" }, [member("m1", "Ana")])
    ).toMatchObject({ ok: false, errors: { people: expect.stringContaining("at least two") } });
    expect(
      validateGame({ ...empty, title: "G", source: "placeholders", placeholders: "41" }, [])
    ).toMatchObject({
      ok: false,
      errors: { people: "Make 2 to 40 placeholders." },
    });
    const ok = validateGame(
      { ...empty, title: " G ", source: "placeholders", placeholders: "3" },
      []
    );
    expect(ok).toMatchObject({ ok: true, values: { title: "G", source: "placeholders" } });
    if (ok.ok) expect(blankGame({ id: "g", values: ok.values, now: AT }).people).toHaveLength(3);
  });

  it("adds a person (numbered when taken) and takes one out of every team", () => {
    const added = withPerson(game(), "person 1");
    expect("game" in added && added.game.people.at(-1)).toEqual({
      id: "person-5",
      label: "person 1 2",
    });
    const out = withoutPerson(game(), "person-1");
    expect(out.people).toHaveLength(3);
    expect(out.structures.every((s) => s.teams.every((t) => !t.people.includes("person-1")))).toBe(
      true
    );
  });
});

describe("structures and teams", () => {
  it("adds up to four structures, one of them today", () => {
    const g = game();
    expect(withStructure(g, { name: "Third", today: true })).toEqual({
      problem: "Today is already marked as how it is today.",
    });
    const made = withStructure(g, {
      name: "Third",
      teams: [{ name: "A" }, { name: " " }, { name: "B", type: "platform" }],
    });
    expect("game" in made && made.structureId).toBe("structure-3");
    if (!("game" in made)) return;
    expect(made.game.structures[2].teams).toEqual([
      { id: "team-1", name: "A", people: [] },
      { id: "team-2", name: "B", type: "platform", people: [] },
    ]);
    const copy = withCopy(made.game, "structure-1");
    expect("game" in copy && copy.game.structures[3]).toMatchObject({
      id: "structure-4",
      name: "Today (copy)",
      teams: g.structures[0].teams,
    });
    if ("game" in copy) {
      expect(copy.game.structures[3].today).toBeUndefined();
      expect(withStructure(copy.game, { name: "Fifth" })).toEqual({
        problem: "A game holds 4 structures at most.",
      });
    }
  });

  it("marks one structure as today, and removing one drops its ratings and the choice", () => {
    const g = withToday(game(), "structure-2", true);
    expect(g.structures.map((s) => s.today === true)).toEqual([false, true]);
    const rated = withRating(
      { ...game(), chosenId: "structure-2" },
      { structureId: "structure-2", challengeId: "challenge-1", score: 4, source: "typed" }
    );
    const gone = withoutStructure(rated, "structure-2");
    expect(gone.ratings).toEqual([]);
    expect(gone.chosenId).toBeUndefined();
  });

  it("adds teams within the cap and places a person in one team only", () => {
    const g = game();
    expect(withTeam(g, "structure-2", "browse")).toEqual({
      problem: "browse is already a team in By journey.",
    });
    const added = withTeam(g, "structure-2", "After the sale", "enabling");
    expect("teamId" in added && added.teamId).toBe("team-3");
    const moved = withPlacement(g, "structure-2", "person-1", "team-2");
    expect(moved.structures[1].teams.map((t) => t.people)).toEqual([
      ["person-3"],
      ["person-2", "person-1"],
    ]);
    expect(unplacedIn(moved, moved.structures[1]).map((p) => p.id)).toEqual(["person-4"]);
  });

  it("refuses a team name another team in the structure has, renaming or adding a structure", () => {
    const g = game();
    expect(teamNameProblem(g, "structure-2", "team-2", " browse ")).toBe(
      "browse is already a team in By journey."
    );
    // Its own name, in other case, and a name only another structure has, are fine.
    expect(teamNameProblem(g, "structure-2", "team-1", "BROWSE")).toBeNull();
    expect(teamNameProblem(g, "structure-2", "team-2", "Frontend")).toBeNull();
    expect(teamNameProblem(g, "structure-2", "team-2", " ")).toBe("Name the team.");
    // A twin name is left out of the change; the type still changes.
    const changed = withTeamChange(g, "structure-2", "team-2", {
      name: "Browse",
      type: "platform",
    });
    expect(changed.structures[1].teams[1]).toMatchObject({ name: "Buy", type: "platform" });
    expect(
      withTeamChange(g, "structure-2", "team-2", { name: "Checkout" }).structures[1].teams[1].name
    ).toBe("Checkout");
    expect(
      withStructure(g, { name: "Split", teams: [{ name: "Cards" }, { name: " cards" }] })
    ).toEqual({ problem: "cards is already a team in Split." });
  });

  it("draws a structure as a sound board, and a move places the person", () => {
    const s = game().structures[1];
    expect(layoutProblems(boardLayout(s))).toEqual([]);
    const cards = boardCards(game(), s);
    expect(cards.map((c) => [c.id, c.col])).toEqual([
      ["person-1", "team-1"],
      ["person-3", "team-1"],
      ["person-2", "team-2"],
      ["person-4", null],
    ]);
    const next = withCardPlaced(
      game(),
      "structure-2",
      cards.map((c) => (c.id === "person-4" ? { ...c, col: "team-2" } : c)),
      "person-4"
    );
    expect(next.structures[1].teams[1].people).toEqual(["person-2", "person-4"]);
  });
});

describe("challenges, ratings and the compare", () => {
  it("adds a challenge once, within the cap, and removing it drops its ratings", () => {
    expect(withChallenge(game(), "a key person LEAVES.")).toEqual({
      problem: "That challenge is already in the game.",
    });
    const made = withChallenge(game(), "Half the team is off", "deck-5");
    expect("game" in made && made.game.challenges[2]).toEqual({
      id: "challenge-3",
      text: "Half the team is off",
      deckId: "deck-5",
    });
    const rated = withRating(game(), {
      structureId: "structure-1",
      challengeId: "challenge-1",
      score: 2,
      source: "typed",
    });
    expect(withoutChallenge(rated, "challenge-1").ratings).toEqual([]);
  });

  it("keeps one rating per pair and compares each structure's mean and lowest", () => {
    let g = game();
    for (const [s, c, score] of [
      ["structure-1", "challenge-1", 2],
      ["structure-1", "challenge-2", 4],
      ["structure-1", "challenge-2", 3],
      ["structure-2", "challenge-1", 4.25],
    ] as const) {
      g = withRating(g, { structureId: s, challengeId: c, score, source: "typed" });
    }
    expect(g.ratings).toHaveLength(3);
    expect(compareStructures(g)).toEqual([
      { structureId: "structure-1", name: "Today", mean: 2.5, lowest: 2, rated: 2 },
      { structureId: "structure-2", name: "By journey", mean: 4.3, lowest: 4.3, rated: 1 },
    ]);
  });

  it("names what's still open in each structure", () => {
    const big = Array.from({ length: 10 }, (_, i) => P(i + 1));
    const g = game({
      people: big,
      structures: [
        { id: "structure-1", name: "Empty", teams: [] },
        { id: "structure-2", name: "Nobody", teams: [{ id: "team-1", name: "A", people: [] }] },
        {
          id: "structure-3",
          name: "Crowded",
          teams: [
            { id: "team-1", name: "Big", people: big.map((p) => p.id) },
            { id: "team-2", name: "Small", people: [] },
          ],
        },
      ],
    });
    expect(structureGaps(g).map((x) => x.lines)).toEqual([
      ["It has no teams yet."],
      ["Nobody is placed in it yet."],
      ["Big has 10 people. Nine is a common upper limit for one team.", "Small has nobody in it."],
    ]);
  });

  it("asks a room about one challenge, one question per structure, on our own scale", () => {
    const q = ratingQuestionnaire(game(), "challenge-2")!;
    expect(q.id).toBe("meddlers:challenge-2");
    expect(ID_RE.test(q.id)).toBe(true);
    expect(q.questions).toEqual([
      { id: "structure-1", text: "How well does Today cope?" },
      { id: "structure-2", text: "How well does By journey cope?" },
    ]);
    expect(questionnaireProblem(q)).toBeNull();
    expect(challengeFromRoundId(q.id)).toBe("challenge-2");
    expect(ratingQuestionnaire(game(), "nope")).toBeNull();
  });

  it("reads each structure's mean from a round's totals, leaving withheld ones out", () => {
    const result = {
      roundId: "r1",
      tool: "quick-vote",
      questionnaireId: "meddlers:challenge-1",
      title: "A key person leaves.",
      scale: COPE_SCALE,
      closedAt: AT,
      minN: 3,
      ballots: 4,
      source: "live",
      questions: [
        { id: "structure-1", text: "", responses: 4, distribution: [0, 1, 1, 2, 0] },
        { id: "structure-2", text: "", responses: 2, distribution: null },
        { id: "structure-9", text: "", responses: 4, distribution: [4, 0, 0, 0, 0] },
      ],
    } as VoteRoundResult;
    expect(scoresFromResult(result, ["structure-1", "structure-2"])).toEqual([
      { structureId: "structure-1", score: 3.3, answers: 4 },
    ]);
  });
});

describe("going on", () => {
  it("plans the move from today's structure to the chosen one, with its pattern", () => {
    let n = 0;
    const made = planFromChoice(
      { ...game(), chosenId: "structure-2", context: "Two products launch." },
      { id: "reteam_new", now: AT, personId: () => `rp_${++n}` }
    );
    expect("reteaming" in made).toBe(true);
    if (!("reteaming" in made)) return;
    const r = made.reteaming;
    expect(r).toMatchObject({
      id: "reteam_new",
      title: "Move to By journey",
      status: "idea",
      why: "Two products launch.",
      teams: ["Frontend", "Backend", "Browse", "Buy"],
      checklist: [],
    });
    expect(r.people.map((p) => [p.label, p.from, p.to])).toEqual([
      ["Person 1", "Frontend", "Browse"],
      ["Person 2", "Frontend", "Buy"],
      ["Person 3", "Backend", "Browse"],
      ["Person 4", "Backend", undefined],
    ]);
    expect(["switch", "grow-and-split", "merge", "isolation", "one-by-one"]).toContain(r.pattern);
  });

  it("needs a choice and a today structure", () => {
    const opts = { id: "r", now: AT, personId: () => "p" };
    expect(planFromChoice(game(), opts)).toEqual({ problem: "Choose a structure first." });
    expect(
      planFromChoice(withToday({ ...game(), chosenId: "structure-2" }, "structure-1", false), opts)
    ).toEqual({ problem: "Mark the structure that's how it is today first." });
    expect(planFromChoice({ ...game(), chosenId: "structure-1" }, opts)).toEqual({
      problem: "The structure chosen is how it is today, so nobody moves.",
    });
  });

  it("lets go of the plan when another structure is chosen, and keeps it for the same one", () => {
    const planned = { ...game(), chosenId: "structure-2", reteamingId: "reteam_1" };
    expect(withChosen(planned, "structure-2")).toMatchObject({
      chosenId: "structure-2",
      reteamingId: "reteam_1",
    });
    const again = withChosen(planned, "structure-1");
    expect(again.chosenId).toBe("structure-1");
    expect(again.reteamingId).toBeUndefined();
    expect(planned.reteamingId).toBe("reteam_1");
  });

  it("counts labels that aren't names", () => {
    expect(labelOnlyCount(game())).toBe(4);
    expect(labelOnlyCount({ ...game(), peopleFrom: "typed" })).toBe(0);
    expect(labelOnlyCount(MEDDLERS_GAME)).toBe(1);
  });

  it("puts the chosen structure's teams not on the map yet, with roster names only", () => {
    const g = {
      ...game({
        peopleFrom: "names" as const,
        people: [
          { id: "person-1", label: "Ana", memberId: "m1" },
          { id: "person-2", label: "Sam" },
          { id: "person-3", label: "Old name", memberId: "m3" },
          P(4),
        ],
      }),
      chosenId: "structure-2",
    };
    let n = 0;
    const teams = mapTeamsFromChoice(
      g,
      [{ id: "t1", name: "buy", createdAt: AT, updatedAt: AT }],
      [member("m1", "Ana"), member("m3", "Lea")],
      { newId: () => `orgteam_${++n}`, now: AT }
    );
    expect(teams).toEqual([
      {
        id: "orgteam_1",
        name: "Browse",
        type: "stream-aligned",
        members: ["Ana", "Lea"],
        createdAt: AT,
        updatedAt: AT,
      },
    ]);
  });
});
