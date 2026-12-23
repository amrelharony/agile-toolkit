/**
 * lib/management-kit/rows.ts — the Management Kit's readers and the rules
 * its two CRUDs refuse a write for (a contract module the chain extends,
 * keeping these exports). An imported bad row must come back usable.
 */

import { describe, expect, it } from "vitest";
import {
  delegationBoardProblems,
  readDelegationBoards,
  readMotivatorSorts,
  readTeamValueSets,
  readValuesSorts,
  teamValueSetProblems,
} from "@/lib/management-kit/rows";
import {
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_IDS,
  type DelegationBoard,
  type TeamValueSet,
} from "@/lib/stores/workspace-types";
import {
  AT,
  DELEGATION_BOARD,
  LATER,
  MOTIVATOR_SORT,
  TEAM_VALUE_SET,
  VALUES_SORT,
} from "../stores/phase44-fixtures";

const area = DELEGATION_BOARD.areas[0];
const board = (areas: unknown[]) => ({ ...DELEGATION_BOARD, areas });

describe("the readers keep full rows as they are", () => {
  it("for every collection", () => {
    expect(readDelegationBoards([DELEGATION_BOARD])).toEqual([DELEGATION_BOARD]);
    expect(readMotivatorSorts([MOTIVATOR_SORT])).toEqual([MOTIVATOR_SORT]);
    expect(readValuesSorts([VALUES_SORT])).toEqual([VALUES_SORT]);
    expect(readTeamValueSets([TEAM_VALUE_SET])).toEqual([TEAM_VALUE_SET]);
  });

  it("and read nothing from what isn't a list", () => {
    for (const read of [
      readDelegationBoards,
      readMotivatorSorts,
      readValuesSorts,
      readTeamValueSets,
    ]) {
      expect(read(undefined)).toEqual([]);
      expect(read({})).toEqual([]);
      expect(read([null, { id: "" }])).toEqual([]);
    }
  });
});

describe("readDelegationBoards", () => {
  it("drops levels outside 1–7 and rounds without seven whole counts", () => {
    const [read] = readDelegationBoards([
      board([
        {
          ...area,
          level: 8,
          lastRound: { ...area.lastRound, counts: [0, 0, 1, 1, 3, 1] },
          history: [
            { at: AT, level: 0 },
            { at: AT, level: 2 },
          ],
        },
      ]),
    ]);
    expect(read.areas[0]).not.toHaveProperty("level");
    expect(read.areas[0]).not.toHaveProperty("lastRound");
    expect(read.areas[0].history).toEqual([{ at: AT, level: 2 }]);
  });

  it("keeps the round before beside a last round, and drops it without one (T160)", () => {
    const before = {
      at: AT,
      source: "facilitator" as const,
      responses: 4,
      counts: [2, 0, 0, 0, 0, 0, 2],
    };
    const [read] = readDelegationBoards([board([{ ...area, previousRound: before }])]);
    expect(read.areas[0].previousRound).toEqual(before);
    const { lastRound: _drop, ...noRound } = area;
    void _drop;
    const [alone] = readDelegationBoards([board([{ ...noRound, previousRound: before }])]);
    expect(alone.areas[0]).not.toHaveProperty("previousRound");
    const [bad] = readDelegationBoards([
      board([{ ...area, previousRound: { ...before, counts: [1, 2] } }]),
    ]);
    expect(bad.areas[0]).not.toHaveProperty("previousRound");
  });

  it("keeps the newest past levels, drops areas it can't use and caps the list", () => {
    const history = Array.from({ length: MANAGEMENT_KIT_MAX.areaHistory + 3 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
      level: ((i % 7) + 1) as 1,
    }));
    const areas = [
      { ...area, history },
      { id: "a2", text: "" },
      { text: "No id" },
      ...Array.from({ length: MANAGEMENT_KIT_MAX.areas + 2 }, (_, i) => ({
        id: `x${i}`,
        text: `A${i}`,
      })),
    ];
    const [read] = readDelegationBoards([board(areas)]);
    expect(read.areas).toHaveLength(MANAGEMENT_KIT_MAX.areas);
    expect(read.areas[0].history).toEqual(history.slice(-MANAGEMENT_KIT_MAX.areaHistory));
  });

  it("drops a check-again day that isn't on the calendar, and links on unknown routes", () => {
    const [read] = readDelegationBoards([
      board([
        {
          ...area,
          reviewBy: "2027-02-30",
          sentTo: [{ route: "nowhere", targetId: "x", at: LATER }],
        },
      ]),
    ]);
    expect(read.areas[0]).not.toHaveProperty("reviewBy");
    expect(read.areas[0]).not.toHaveProperty("sentTo");
  });
});

describe("readMotivatorSorts", () => {
  it("holds all ten motivators once: unknown ids dropped, missing ones refilled", () => {
    const [read] = readMotivatorSorts([
      { ...MOTIVATOR_SORT, order: ["power", "fame", "power", "curiosity"] },
    ]);
    expect(read.order).toHaveLength(10);
    expect(read.order.slice(0, 2)).toEqual(["power", "curiosity"]);
    expect([...read.order].sort()).toEqual([...MOTIVATOR_IDS].sort());
  });

  it("drops bad points, moves and change counts, and repairs the kind", () => {
    const [read] = readMotivatorSorts([
      {
        ...MOTIVATOR_SORT,
        kind: "group",
        points: [1, 2, 3],
        moves: { curiosity: 2, order: -1, fame: 1 },
        changeCounts: { curiosity: [0, 1], order: [1, 1, 1] },
      },
    ]);
    expect(read.kind).toBe("personal");
    expect(read).not.toHaveProperty("points");
    expect(read.moves).toEqual({ order: -1 });
    expect(read.changeCounts).toEqual({ order: [1, 1, 1] });
  });
});

describe("readValuesSorts", () => {
  it("keeps only the deck's values and the person's own, and a top five from the most pile", () => {
    const [read] = readValuesSorts([
      {
        ...VALUES_SORT,
        piles: { openness: "most", trust: "some", bravery: "most", "own-1": "most", focus: "top" },
        top: ["trust", "bravery", "own-1", "openness", "openness"],
      },
    ]);
    expect(read.piles).toEqual({ openness: "most", trust: "some", "own-1": "most" });
    expect(read.top).toEqual(["own-1", "openness"]);
  });

  it("keeps own values only as own-1 to own-10, each once and named", () => {
    const [read] = readValuesSorts([
      {
        ...VALUES_SORT,
        custom: [
          { id: "own-1", name: "One" },
          { id: "own-1", name: "Again" },
          { id: "own-11", name: "Eleven" },
          { id: "own-2", name: "" },
        ],
      },
    ]);
    expect(read.custom).toEqual([{ id: "own-1", name: "One" }]);
  });
});

describe("readTeamValueSets", () => {
  it("keeps agreed values only on the shortlist, and three lines a value at most", () => {
    const line = (i: number) => ({ id: `l${i}`, valueId: "openness", text: `Line ${i}` });
    const [read] = readTeamValueSets([
      {
        ...TEAM_VALUE_SET,
        shortlist: ["openness", "trust", "bravery"],
        agreed: ["openness", "learning"],
        points: { openness: 3, bravery: 2, trust: -1 },
        lines: [line(1), line(2), line(3), line(4), { id: "l5", valueId: "bravery", text: "No" }],
      },
    ]);
    expect(read.shortlist).toEqual(["openness", "trust"]);
    expect(read.agreed).toEqual(["openness"]);
    expect(read.points).toEqual({ openness: 3 });
    expect(read.lines!.map((l) => l.id)).toEqual(["l1", "l2", "l3"]);
  });
});

describe("delegationBoardProblems", () => {
  const ok = (b: DelegationBoard) => expect(delegationBoardProblems(b, undefined)).toEqual([]);

  it("has none for a good board, created or updated", () => {
    ok(DELEGATION_BOARD);
    expect(delegationBoardProblems(DELEGATION_BOARD, DELEGATION_BOARD)).toEqual([]);
  });

  it("names areas whose ids or words repeat", () => {
    const twice = board([
      area,
      { ...area, id: "area_2", text: " which TOOLS we use " },
    ]) as DelegationBoard;
    expect(delegationBoardProblems(twice, undefined)).toEqual([
      "“Which tools we use” is on the board twice. Keep one, or say how they differ.",
    ]);
    const sameId = board([area, { ...area, text: "Our release date" }]) as DelegationBoard;
    expect(delegationBoardProblems(sameId, undefined)).toEqual([
      "Decision area ids repeat (area_1). Give each area its own id.",
    ]);
  });

  it("names a level, a round, a history or a day it can't keep", () => {
    const bad = board([
      {
        ...area,
        level: 9,
        lastRound: { ...area.lastRound!, counts: [1, 2] },
        history: Array.from({ length: MANAGEMENT_KIT_MAX.areaHistory + 1 }, () => ({
          at: AT,
          level: 3,
        })),
        reviewBy: "2027-02-30",
      },
    ]) as unknown as DelegationBoard;
    expect(delegationBoardProblems(bad, undefined)).toHaveLength(4);
  });

  // T160 review: the reader drops a round before with no last round, so it's refused, not lost.
  it("refuses a round before without a last round", () => {
    const { lastRound: _drop, ...noRound } = area;
    void _drop;
    const lone = board([{ ...noRound, previousRound: area.lastRound }]) as DelegationBoard;
    expect(delegationBoardProblems(lone, undefined)).toEqual([
      "“Which tools we use” has a round before but no last round. Add the last round, or leave the round before out.",
    ]);
  });
});

describe("teamValueSetProblems", () => {
  const set = (over: Partial<TeamValueSet>) => ({ ...TEAM_VALUE_SET, ...over });

  it("has none for a good set", () => {
    expect(teamValueSetProblems(TEAM_VALUE_SET, undefined)).toEqual([]);
    expect(teamValueSetProblems(TEAM_VALUE_SET, TEAM_VALUE_SET)).toEqual([]);
  });

  it("names own values whose ids repeat, and values that are neither the deck's nor the team's own", () => {
    expect(
      teamValueSetProblems(
        set({
          custom: [
            { id: "own-1", name: "One" },
            { id: "own-1", name: "Two" },
          ],
        }),
        undefined
      )
    ).toEqual(["The team's own values repeat ids (own-1). Give each its own."]);
    expect(teamValueSetProblems(set({ points: { bravery: 1 } }), undefined)).toEqual([
      "bravery isn't a value of the deck or the team's own.",
    ]);
  });

  it("names agreed values off the shortlist, a shortlist of the wrong size, and a value with too many lines", () => {
    expect(teamValueSetProblems(set({ agreed: ["focus"] }), undefined)).toEqual([
      "Agreed values focus aren't on the shortlist. Agree values from it.",
    ]);
    expect(teamValueSetProblems(set({ shortlist: ["openness"], agreed: [] }), undefined)).toEqual([
      "A shortlist holds 2 to 10 values; this one has 1.",
    ]);
    const lines = Array.from({ length: 4 }, (_, i) => ({
      id: `l${i}`,
      valueId: "trust",
      text: "T",
    }));
    expect(teamValueSetProblems(set({ lines }), undefined)).toEqual([
      "trust has 4 lines; a value keeps 3 at most.",
    ]);
  });
});
