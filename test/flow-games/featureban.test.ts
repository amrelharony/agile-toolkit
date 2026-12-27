// @vitest-environment node
/**
 * The coin-flip kanban game's rules: each heads move in order (unblock,
 * finish, move on, help, start), tails (block the newest, then start),
 * limits respected, the first player turning each day, the 80-card cap,
 * the seeded replay, a card changed by hand, a new round carried on or
 * fresh; then the results: the metrics with no lead time when nothing
 * finished, Little's Law equal to Cumulative Flow's for the same points,
 * limits lowering the lead time over 50 seeds, and what changed.
 */

import { describe, expect, it } from "vitest";
import { littlesLaw } from "@/lib/flow";
import { sameDayLeadTime } from "@/app/(tools)/cumulative-flow/view";
import {
  BOARD_FULL,
  CHECKING,
  DOING,
  DONE,
  FB_NO_CARD,
  NO_LEAD,
  byAge,
  changeCard,
  countsOf,
  dayFlips,
  defaultLimits,
  fbRoundLabel,
  fbTakeaway,
  firstPlayer,
  fullColumn,
  lawPoints,
  limitsText,
  newRound,
  paceLine,
  playDay,
  playRound,
  playerLetter,
  roundMetrics,
  settle,
  type Flip,
} from "@/lib/flow-games/featureban";
import { FLOW_GAMES_LIMITS, type FbCard, type FbRound } from "@/lib/flow-games/state";

const NAMES = ["Ana", "Ben"];
const FOUR = ["Ana", "Ben", "Chloe", "Dev"];
const NONE = { doing: 0, checking: 0 };

const card = (
  id: string,
  owner: number,
  stage: number,
  startDay: number,
  extra: Partial<FbCard> = {}
): FbCard => ({ id, owner, stage, blocked: false, startDay, blockedDays: 0, ...extra });

const board = (cards: FbCard[], limits = NONE, day = 0, days = 7): FbRound =>
  settle({
    n: 1,
    days,
    limits,
    day,
    fresh: true,
    counts: [],
    cycles: [],
    unfinished: 0,
    unfinishedAge: 0,
    cards,
  });

const find = (r: FbRound, id: string) => r.cards?.find((c) => c.id === id);
/** Ana's move with Ben flipping tails (Ana goes first on day 1). */
const anaDay = (r: FbRound, flip: Flip) => playDay(r, [flip, "tails"], NAMES);

describe("heads: the first move that applies", () => {
  it("1. unblocks your oldest blocked card first", () => {
    const r = board([card("A1", 0, DOING, 0, { blocked: true }), card("A2", 0, CHECKING, 0)]);
    const { round, lines } = anaDay(r, "heads");
    expect(lines[0]).toBe("Ana: heads, unblocked A1.");
    expect(find(round, "A1")).toMatchObject({ stage: DOING, blocked: false });
    expect(find(round, "A2")?.stage).toBe(CHECKING);
  });

  it("2. moves your oldest unblocked card in Checking to Done, with its done day", () => {
    const r = board([card("A1", 0, CHECKING, 0), card("A2", 0, DOING, 0)], NONE, 2);
    const { round, lines } = anaDay(r, "heads");
    expect(lines[0]).toBe("Ana: heads, moved A1 to Done.");
    expect(find(round, "A1")).toMatchObject({ stage: DONE, doneDay: 3 });
    // A card's cycle days count its start and its finish: 3 − 0 + 1.
    expect(round.cycles).toEqual([4]);
  });

  it("3. moves your oldest unblocked card in Doing on, if Checking has room", () => {
    const r = board([card("A2", 0, DOING, 0), card("A1", 0, DOING, 0)]);
    expect(anaDay(r, "heads").lines[0]).toBe("Ana: heads, moved A1 to Checking.");
    // Checking full (limit 1, Ben's card in it): Ana helps Ben finish instead.
    const full = board([card("A1", 0, DOING, 0), card("B1", 1, CHECKING, 0)], {
      doing: 0,
      checking: 1,
    });
    const { round, lines } = anaDay(full, "heads");
    expect(lines[0]).toBe("Ana: heads, helped Ben: moved B1 to Done.");
    expect(find(round, "A1")?.stage).toBe(DOING);
  });

  it("4. helps the player whose oldest card is the oldest", () => {
    const players = ["Ana", "Ben", "Chloe"];
    const r = board([card("B1", 1, DOING, 2), card("C1", 2, DOING, 1)]);
    const { lines } = playDay(r, ["heads", "tails", "tails"], players);
    expect(lines[0]).toBe("Ana: heads, helped Chloe: moved C1 to Checking.");
  });

  it("5. starts a new card in Doing when nothing else applies, named by the player's letter", () => {
    const { round, lines } = anaDay(board([]), "heads");
    expect(lines[0]).toBe("Ana: heads, started A1.");
    expect(find(round, "A1")).toMatchObject({ owner: 0, stage: DOING, startDay: 1 });
    expect(playerLetter(1)).toBe("B");
  });

  it("stops starting at the 80-card cap", () => {
    const done = Array.from({ length: FLOW_GAMES_LIMITS.cards }, (_, i) =>
      card(`B${i + 1}`, 1, DONE, 0, { doneDay: 0 })
    );
    const { round, lines } = anaDay(board(done), "heads");
    expect(lines[0]).toBe(`Ana: heads. ${BOARD_FULL}`);
    expect(lines[1]).toBe(`Ben: tails, nothing to block. ${BOARD_FULL}`);
    expect(round.cards).toHaveLength(FLOW_GAMES_LIMITS.cards);
  });
});

describe("tails", () => {
  it("blocks your newest unblocked card, then starts a new one", () => {
    const r = board([card("A1", 0, DOING, 0), card("A2", 0, CHECKING, 1)], NONE, 1);
    const { round, lines } = anaDay(r, "tails");
    // Day 2: Ben goes first.
    expect(lines).toEqual(["Ben: tails, started B1.", "Ana: tails, blocked A2 and started A3."]);
    expect(find(round, "A2")).toMatchObject({ blocked: true, blockedDays: 1 });
    expect(find(round, "A3")).toMatchObject({ stage: DOING, startDay: 2 });
  });

  it("starts nothing when Doing is at its limit, and only starts with nothing to block", () => {
    const r = board([card("A1", 0, DOING, 0)], { doing: 1, checking: 0 });
    expect(anaDay(r, "tails").lines[0]).toBe("Ana: tails, blocked A1; Doing is full.");
    expect(anaDay(board([]), "tails").lines[0]).toBe("Ana: tails, started A1.");
  });
});

describe("a day", () => {
  it("turns the first player each day: player (day − 1) mod players", () => {
    expect([1, 2, 3, 4].map((d) => firstPlayer(d, 3))).toEqual([0, 1, 2, 0]);
    const day1 = playDay(board([]), ["heads", "heads"], NAMES);
    expect(day1.lines.map((l) => l.split(":")[0])).toEqual(["Ana", "Ben"]);
    const day2 = playDay(day1.round, ["heads", "heads"], NAMES);
    expect(day2.lines.map((l) => l.split(":")[0])).toEqual(["Ben", "Ana"]);
  });

  it("keeps the counts at day 0 and the end of each day, and counts blocked days", () => {
    let r = board([]);
    r = playDay(r, ["heads", "tails"], NAMES).round;
    r = playDay(r, ["tails", "tails"], NAMES).round;
    expect(r.day).toBe(2);
    expect(r.counts).toHaveLength(3);
    expect(r.counts[0]).toEqual({ doing: 0, checking: 0, done: 0, blocked: 0 });
    expect(r.counts[2]).toEqual(countsOf(r.cards ?? []));
    expect((r.cards ?? []).some((c) => c.blockedDays > 0)).toBe(true);
  });

  it("leaves a round with all its days, or flips that don't match the players, as it was", () => {
    const done = board([], NONE, 3, 3);
    expect(playDay(done, ["heads", "heads"], NAMES)).toEqual({ round: done, lines: [] });
    const r = board([]);
    expect(playDay(r, ["heads"], NAMES).round).toBe(r);
  });

  it("never passes a limit, in any of 50 seeded rounds", () => {
    const limits = { doing: 3, checking: 2 };
    for (let seed = 1; seed <= 50; seed++) {
      const r = playRound(newRound(1, { days: 10, limits }), seed, FOUR);
      for (const c of r.counts) {
        expect(c.doing).toBeLessThanOrEqual(3);
        expect(c.checking).toBeLessThanOrEqual(2);
      }
    }
  });

  it("never passes the 80-card cap with 8 players over 15 days with no limits", () => {
    const eight = ["a", "b", "c", "d", "e", "f", "g", "h"];
    for (let seed = 1; seed <= 40; seed++) {
      const r = playRound(newRound(1, { days: 15, limits: NONE }), seed, eight);
      expect(r.cards?.length ?? 0).toBeLessThanOrEqual(FLOW_GAMES_LIMITS.cards);
    }
  });

  it("replays from the seed: the same seed, round and day give the same flips", () => {
    expect(dayFlips(7, 1, 3, 4)).toEqual(dayFlips(7, 1, 3, 4));
    const days = Array.from({ length: 6 }, (_, d) => dayFlips(7, 1, d + 1, 4).join());
    expect(new Set(days).size).toBeGreaterThan(1);
    const a = playRound(newRound(1, { days: 7, limits: NONE }), 42, FOUR);
    const b = playRound(newRound(1, { days: 7, limits: NONE }), 42, FOUR);
    expect(a).toEqual(b);
    expect(a.day).toBe(7);
  });

  it("orders cards by start day, then by id (A2 before A10)", () => {
    const cards = [card("A10", 0, DOING, 1), card("A2", 0, DOING, 1), card("B1", 1, DOING, 0)];
    expect(cards.sort(byAge).map((c) => c.id)).toEqual(["B1", "A2", "A10"]);
  });
});

describe("a new round and a card changed by hand", () => {
  it("carries the cards still in progress on at day 0, or starts fresh", () => {
    const last = [
      card("A1", 0, DOING, 2, { blocked: true, blockedDays: 2 }),
      card("A2", 0, CHECKING, 1),
      card("B1", 1, DONE, 1, { doneDay: 4 }),
    ];
    const carried = newRound(2, { days: 7, limits: NONE, carry: last });
    expect(carried.fresh).toBe(false);
    expect(carried.cards).toEqual([
      card("A1", 0, DOING, 0, { blocked: true }),
      card("A2", 0, CHECKING, 0),
    ]);
    expect(carried.counts).toEqual([{ doing: 1, checking: 1, done: 0, blocked: 1 }]);
    expect(carried.unfinished).toBe(2);
    const fresh = newRound(2, { days: 7, limits: NONE, carry: null });
    expect(fresh).toMatchObject({ fresh: true, cards: [], unfinished: 0 });
  });

  it("moves, blocks and unblocks a card, refusing a column at its limit", () => {
    const r = board(
      [card("A1", 0, DOING, 1), card("A2", 0, CHECKING, 1)],
      { doing: 0, checking: 1 },
      2
    );
    expect(changeCard(r, "A1", { kind: "move", to: CHECKING })).toEqual({
      ok: false,
      reason: "Checking is at its limit.",
    });
    const done = changeCard(r, "A2", { kind: "move", to: DONE });
    expect(done.ok && find(done.round, "A2")).toMatchObject({ stage: DONE, doneDay: 2 });
    expect(done.ok && done.round.cycles).toEqual([2]);
    expect(done.ok && done.round.counts[2]).toEqual({ doing: 1, checking: 0, done: 1, blocked: 0 });
    const back = done.ok ? changeCard(done.round, "A2", { kind: "move", to: DOING }) : done;
    expect(back.ok && find(back.round, "A2")?.doneDay).toBeUndefined();
    expect(back.ok && back.round.cycles).toEqual([]);
    const blocked = changeCard(r, "A1", { kind: "block" });
    expect(blocked.ok && find(blocked.round, "A1")?.blocked).toBe(true);
    expect(blocked.ok && changeCard(blocked.round, "A1", { kind: "block" })).toEqual({
      ok: false,
      reason: "A1 is already blocked.",
    });
    expect(done.ok && changeCard(done.round, "A2", { kind: "block" })).toEqual({
      ok: false,
      reason: "Only a card in Doing or Checking can be blocked.",
    });
    expect(changeCard(r, "Z9", { kind: "unblock" })).toEqual({ ok: false, reason: FB_NO_CARD });
    // The Change menu greys the same moves, with the same words.
    expect(fullColumn(r, CHECKING)).toBe("Checking is at its limit.");
    expect(fullColumn(r, DOING)).toBeNull();
    expect(fullColumn(r, DONE)).toBeNull();
    expect(done.ok && fullColumn(done.round, CHECKING)).toBeNull();
  });

  it("starts with Doing at players − 1 and Checking at half the players", () => {
    expect(defaultLimits(4)).toEqual({ doing: 3, checking: 2 });
    expect(defaultLimits(2)).toEqual({ doing: 2, checking: 1 });
    expect(defaultLimits(8)).toEqual({ doing: 7, checking: 4 });
  });

  it("names a round's limits from numbers alone", () => {
    expect(fbRoundLabel({ n: 2, limits: { doing: 3, checking: 2 } })).toBe(
      "Round 2: limits 3 and 2"
    );
    expect(fbRoundLabel({ n: 1, limits: NONE })).toBe("Round 1: no limits");
    expect(limitsText({ doing: 3, checking: 0 })).toBe("Doing limit 3");
    expect(limitsText({ doing: 0, checking: 2 })).toBe("Checking limit 2");
  });
});

describe("the results", () => {
  it("has no lead time when nothing finished, and says so", () => {
    // Ana starts A1 (heads), Ben starts B1 (tails, nothing to block).
    const r = playDay(board([]), ["heads", "tails"], NAMES).round;
    const m = roundMetrics(r);
    expect(m).toMatchObject({ throughput: 0, lead: null, unfinished: 2, unfinishedAge: 1 });
    expect(m.avgWip).toBe(1);
    expect(m.finishedCycle.median).toBeNull();
    expect(paceLine(m)).toBe(NO_LEAD);
  });

  it("reads Little's Law as Cumulative Flow does for the same points", () => {
    for (const seed of [3, 7, 11]) {
      const r = playRound(newRound(1, { days: 7, limits: { doing: 3, checking: 2 } }), seed, FOUR);
      const m = roundMetrics(r);
      const dated = lawPoints(r).map((p) => ({
        date: `2026-11-${String(p.day + 1).padStart(2, "0")}`,
        wip: p.wip,
        done: p.done,
      }));
      const law = littlesLaw(dated);
      expect(law).not.toBeNull();
      expect(m.lead).toBeCloseTo(sameDayLeadTime(law!).leadTimeDays, 9);
      expect(m.throughput).toBe(r.cycles.length);
      expect(paceLine(m)).toMatch(
        /^At this pace a card would take about [\d.]+ days from start to done\.$/
      );
    }
  });

  it("gives a lower lead time with limits, on average over 50 fixed seeds", () => {
    const avg = (limits: FbRound["limits"]) => {
      const leads = Array.from(
        { length: 50 },
        (_, i) => roundMetrics(playRound(newRound(1, { days: 7, limits }), i + 1, FOUR)).lead
      ).filter((l): l is number => l !== null);
      return leads.reduce((t, l) => t + l, 0) / leads.length;
    };
    const free = avg(NONE);
    const limited = avg({ doing: 3, checking: 2 });
    expect(limited).toBeLessThan(free);
    expect(free / limited).toBeGreaterThan(1.5);
  });

  it("compares the round with the shortest lead time with round 1", () => {
    const free = playRound(newRound(1, { days: 7, limits: NONE }), 7, FOUR);
    const limited = playRound(newRound(2, { days: 7, limits: { doing: 3, checking: 2 } }), 7, FOUR);
    const m1 = roundMetrics(free);
    const m2 = roundMetrics(limited);
    expect([m1.throughput, m1.lead, m1.avgWip, m1.unfinished]).toEqual([2, 25.5, 7, 13]);
    expect([m2.throughput, m2.lead, m2.avgWip, m2.unfinished]).toEqual([4, 6.25, 3, 3]);
    expect(fbTakeaway([free, limited])).toBe(
      "Round 2 (limits 3 and 2) took about 6.3 days from start to done against 25.5 in round 1, and finished 4 cards instead of 2."
    );
    expect(fbTakeaway([limited, free].map((r, i) => ({ ...r, n: i + 1 })))).toBe(
      "Round 1 (limits 3 and 2) still had the shortest lead time: about 6.3 days."
    );
    // Two rounds that tie are both named.
    const again = (r: FbRound, n: number) => ({ ...r, n });
    expect(fbTakeaway([limited, limited, free].map((r, i) => again(r, i + 1)))).toBe(
      "Rounds 1 and 2 had the shortest lead time: about 6.3 days each."
    );
    expect(fbTakeaway([free, again(limited, 2), again(limited, 3)])).toBe(
      "Rounds 2 and 3 had the shortest lead time: about 6.3 days each, against 25.5 in round 1."
    );
    expect(fbTakeaway([free])).toBe(paceLine(m1));
    expect(fbTakeaway([])).toBe("");
  });
});
