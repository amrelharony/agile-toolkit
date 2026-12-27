/**
 * The Management Kit's example, from Load example: a delegation board for a
 * squad and its manager, with six decision areas at different stages (agreed
 * with a check-again day, agreed after a round, agreed once before, and one
 * still open with a wide round to talk about); a person's motivator sort
 * against a coming change and the team's view from a round of five; a
 * values sort with no name and a team value set with its shortlist, points
 * from six people, four agreed values and five lines; and a Merit Money
 * round on one screen (page state only, never saved). Every id is an
 * example id: never sent, counted, linked to a teammate or offered for the
 * team, and Clear example removes it with Undo.
 */

import type {
  DelegationBoard,
  MotivatorSort,
  TeamValueSet,
  ValuesSort,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { localDayFrom } from "@/lib/utils/local-day";

/** Merit Money's example: page state only, never saved. */
export interface MeritExample {
  recipients: string[];
  budget: number;
  unit: string;
  /** Each slip's points per recipient, in the recipients' order (each leaves its writer out). */
  slips: number[][];
  pool: string;
}

export interface ManagementKitExample {
  delegationBoards: DelegationBoard[];
  motivatorSorts: MotivatorSort[];
  valuesSorts: ValuesSort[];
  teamValueSets: TeamValueSet[];
  merit: MeritExample;
}

const DAY_MS = 86_400_000;

/** The example, dated around `now`. */
export function buildExample(now: Date = new Date()): ManagementKitExample {
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS).toISOString();
  const dayIn = (days: number) => localDayFrom(now, days);
  const roundAt = ago(14);
  const board: DelegationBoard = {
    id: exampleId("dlg-checkout"),
    title: "Checkout squad and its manager",
    note: "Who decides what, now the squad owns checkout end to end",
    leader: "Manager",
    team: "Checkout squad",
    areas: [
      {
        id: exampleId("area-tools"),
        text: "Choosing the tools we use",
        level: 6,
        agreedAt: ago(13),
        reviewBy: dayIn(77),
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 0, 0, 0, 1, 3, 1],
        },
      },
      {
        id: exampleId("area-joins"),
        text: "Who joins the team",
        level: 4,
        agreedAt: ago(13),
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 0, 1, 3, 1, 0, 0],
        },
      },
      {
        id: exampleId("area-hours"),
        text: "Working hours and home days",
        level: 7,
        agreedAt: ago(13),
      },
      {
        id: exampleId("area-sprints"),
        text: "How long our sprints are",
        level: 5,
        agreedAt: ago(13),
      },
      {
        id: exampleId("area-release"),
        text: "The release date",
        level: 3,
        agreedAt: ago(13),
        history: [{ at: ago(120), level: 2 }],
        note: "Marketing books the launch slot, so dates still go through the manager.",
      },
      {
        id: exampleId("area-training"),
        text: "How we spend the training budget",
        situation: "Two people want the same conference, and the budget covers one.",
        lastRound: {
          at: roundAt,
          source: "room",
          responses: 5,
          counts: [0, 1, 1, 0, 2, 1, 0],
        },
      },
    ],
    createdAt: ago(20),
    updatedAt: ago(13),
  };
  const day = (days: number) => ago(days).slice(0, 10);
  const personal: MotivatorSort = {
    id: exampleId("mot-rania"),
    kind: "personal",
    person: "Rania (example)",
    date: day(6),
    order: [
      "mastery",
      "curiosity",
      "goal",
      "relatedness",
      "freedom",
      "acceptance",
      "honour",
      "order",
      "status",
      "power",
    ],
    change: "Moving to the payments team",
    moves: { mastery: 1, relatedness: -1, order: -1 },
    createdAt: ago(6),
    updatedAt: ago(6),
  };
  const team: MotivatorSort = {
    id: exampleId("mot-team"),
    kind: "team",
    date: day(5),
    order: [
      "mastery",
      "curiosity",
      "relatedness",
      "goal",
      "freedom",
      "acceptance",
      "honour",
      "order",
      "power",
      "status",
    ],
    // Borda points in MOTIVATOR_IDS order, from five people (225 in all).
    points: [35, 18, 22, 38, 9, 25, 30, 13, 28, 7],
    ballots: 5,
    source: "room",
    change: "Joining the payments team next quarter",
    changeCounts: {
      curiosity: [0, 1, 4],
      honour: [0, 5, 0],
      acceptance: [2, 3, 0],
      mastery: [0, 2, 3],
      power: [0, 4, 1],
      freedom: [1, 4, 0],
      relatedness: [3, 2, 0],
      order: [4, 1, 0],
      goal: [1, 3, 1],
      status: [0, 5, 0],
    },
    changeBallots: 5,
    createdAt: ago(5),
    updatedAt: ago(5),
  };
  const values: ValuesSort = {
    id: exampleId("vals-1"),
    date: day(8),
    piles: {
      openness: "most",
      focus: "most",
      fun: "most",
      transparency: "most",
      learning: "most",
      trust: "most",
      courage: "some",
      quality: "some",
      kindness: "some",
      speed: "less",
      calm: "less",
    },
    top: ["openness", "transparency", "focus", "fun", "trust"],
    createdAt: ago(8),
    updatedAt: ago(8),
  };
  const set: TeamValueSet = {
    id: exampleId("tvs-team"),
    title: "What we work by",
    note: "Picked together at our team day, to guide how we treat each other.",
    date: day(4),
    shortlist: [
      "openness",
      "focus",
      "courage",
      "fun",
      "transparency",
      "trust",
      "quality",
      "learning",
    ],
    // Borda points from six people (168 in all: each order of eight hands out 28).
    points: {
      openness: 36,
      focus: 33,
      courage: 30,
      fun: 25,
      transparency: 18,
      trust: 14,
      quality: 8,
      learning: 4,
    },
    ballots: 6,
    source: "room",
    agreed: ["openness", "focus", "courage", "fun"],
    agreedAt: ago(4),
    lines: [
      {
        id: exampleId("line-1"),
        valueId: "openness",
        text: "We share bad news the day we learn it.",
      },
      {
        id: exampleId("line-2"),
        valueId: "openness",
        text: "We show unfinished work to get feedback early.",
      },
      {
        id: exampleId("line-3"),
        valueId: "focus",
        text: "We keep only a few items in progress at once.",
      },
      {
        id: exampleId("line-4"),
        valueId: "courage",
        text: "We raise a risk in the meeting, not only afterwards in private.",
      },
      { id: exampleId("line-5"), valueId: "fun", text: "We make time to celebrate small wins." },
    ],
    createdAt: ago(4),
    updatedAt: ago(4),
  };
  return {
    delegationBoards: [board],
    motivatorSorts: [personal, team],
    valuesSorts: [values],
    teamValueSets: [set],
    merit: {
      recipients: ["Ada (example)", "Bilal (example)", "Chen (example)", "Dana (example)"],
      budget: 100,
      unit: "pts",
      // Four slips of 100 each, every writer leaving themselves out: 400 in all.
      slips: [
        [0, 40, 35, 25],
        [50, 0, 30, 20],
        [30, 30, 0, 40],
        [45, 25, 30, 0],
      ],
      pool: "2000",
    },
  };
}
