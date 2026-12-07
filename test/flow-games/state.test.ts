// @vitest-environment node
/**
 * Flow Games' stored data read back clean: junk, unknown keys, bad ids, a
 * play that doesn't fit its game, the caps, the newest 12 of the team's own
 * runs beside the examples, the cards kept on the latest coin-flip round
 * only, and the size: the largest state, in 3-byte text, fits a synced row,
 * and a state past it is refused.
 */

import { describe, expect, it } from "vitest";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { BALL_STEPS } from "@/lib/flow-games/ball-point";
import {
  BALL_STEP_COUNT,
  FLOW_GAMES_INITIAL,
  FLOW_GAMES_LIMITS as L,
  FLOW_GAMES_SAVE_MAX,
  FLOW_GAMES_STORE_KEY,
  flowGamesFits,
  normalizeFlowGamesState,
  readRun,
  seatsFor,
  type FbRound,
  type FlowGameRun,
} from "@/lib/flow-games/state";

const AT = "2026-12-01T09:00:00.000Z";
const at = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();
const wide = (n: number) => "語".repeat(n);
const id = (k: number) => `fg_${String(k).padStart(8, "0")}`;

const ball = (k: number, over: Record<string, unknown> = {}) => ({
  id: id(k),
  game: "ball-point",
  title: `Game ${k}`,
  players: [],
  createdAt: at(k),
  updatedAt: at(k),
  play: { rounds: [{ n: 1, estimate: 10, actual: 8 }] },
  ...over,
});

describe("normalizeFlowGamesState", () => {
  it("reads junk as nothing saved", () => {
    for (const raw of [null, undefined, "x", 3, [], { runs: "x" }, { runs: [null, 1, "a"] }]) {
      expect(normalizeFlowGamesState(raw)).toEqual(FLOW_GAMES_INITIAL);
    }
    expect(FLOW_GAMES_STORE_KEY).toBe("agile-toolkit:flow-games");
  });

  it("drops unknown keys, bad ids, unknown games and a play that doesn't fit its game", () => {
    const s = normalizeFlowGamesState({
      evil: true,
      runs: [
        { ...ball(1), extra: "x" },
        ball(2, { id: "fg_short" }),
        ball(3, { id: "x_12345678" }),
        ball(4, { id: "example-UPPER" }),
        ball(5, { id: "example-ball-1" }),
        ball(6, { game: "chess" }),
        ball(7, { game: "penny", play: { rounds: [] } }),
        ball(8, { game: "dots", play: { batches: [5] } }),
        ball(9, { createdAt: "yesterday", updatedAt: "nope" }),
        ball(1, { title: "A repeat" }),
      ],
    });
    expect(Object.keys(s)).toEqual(["runs", "activeRunId"]);
    expect(s.runs.map((r) => r.id)).toEqual([id(1), "example-ball-1"]);
    expect(s.runs[0]).not.toHaveProperty("extra");
    expect(s.runs[0].title).toBe("Game 1");
  });

  it("keeps the newest 12 of the team's own runs, newest first, and the examples", () => {
    const runs = [
      ...Array.from({ length: 14 }, (_, k) => ball(k + 1)),
      ball(0, { id: "example-a" }),
      ball(0, { id: "example-b" }),
      ball(0, { id: "example-c" }),
      ball(0, { id: "example-d" }),
    ];
    const s = normalizeFlowGamesState({ runs, activeRunId: id(1) });
    const own = s.runs.filter((r) => r.id.startsWith("fg_"));
    expect(own.map((r) => r.id)).toEqual(Array.from({ length: 12 }, (_, k) => id(14 - k)));
    expect(s.runs.filter((r) => r.id.startsWith("example-"))).toHaveLength(3);
    expect(s.runs).toHaveLength(L.runs);
    // The open run was among the dropped: nothing is open.
    expect(s.activeRunId).toBeNull();
    expect(normalizeFlowGamesState({ runs, activeRunId: id(14) }).activeRunId).toBe(id(14));
  });

  it("caps every text and list, and fills unnamed seats", () => {
    const run = readRun({
      ...ball(1),
      game: "dots",
      title: `  ${"t".repeat(100)}  `,
      players: [
        "A".repeat(60),
        "a".repeat(60),
        "Ben",
        "‮Eve",
        ...Array.from({ length: 9 }, (_, i) => `P${i}`),
      ],
      play: {
        rounds: Array.from({ length: 12 }, () => ({
          rule: "pull",
          wip: 40,
          minutes: 99,
          done: 2000,
          inProgress: -1,
          rejected: 3.5,
          note: "n".repeat(300),
        })),
      },
      debrief: Array.from({ length: 10 }, (_, i) => ({
        id: `fd_${String(i).padStart(8, "0")}`,
        text: "d".repeat(300),
        sentTo: [
          { route: "retro-action", targetId: "card_1", at: AT },
          { route: "nowhere", targetId: "x", at: AT },
        ],
      })),
    })!;
    expect(run.title).toHaveLength(L.title);
    // Names are cut to 40 and kept once, ignoring case; hidden characters go.
    expect(run.players[0]).toHaveLength(L.name);
    expect(run.players).toHaveLength(L.players);
    expect(run.players).toContain("Eve");
    const rounds = run.game === "dots" ? run.play.rounds : [];
    expect(rounds).toHaveLength(L.dotRounds);
    expect(rounds[0]).toEqual({
      n: 1,
      rule: "pull",
      wip: 2,
      minutes: 3,
      done: 0,
      inProgress: 0,
      rejected: 0,
      note: "n".repeat(L.note),
    });
    expect(rounds.map((r) => r.n)).toEqual(Array.from({ length: 10 }, (_, i) => i + 1));
    expect(run.debrief).toHaveLength(L.debrief);
    expect(run.debrief![0].text).toHaveLength(L.debriefChars);
    expect(run.debrief![0].sentTo).toEqual([{ route: "retro-action", targetId: "card_1", at: AT }]);
  });

  it("keeps a ball pass round's step-timer mark only while it fits the rounds", () => {
    expect(BALL_STEP_COUNT).toBe(BALL_STEPS.length);
    const live = (mark: unknown, over: Record<string, unknown> = {}) =>
      (
        readRun(
          ball(1, { play: { rounds: [{ n: 1, estimate: 10 }], live: mark }, ...over })
        ) as Extract<FlowGameRun, { game: "ball-point" }> | null
      )?.play.live;
    // The last round, or the one after it, at any of the three steps.
    expect(live({ n: 1, step: 1 })).toEqual({ n: 1, step: 1 });
    expect(live({ n: 2, step: 0, extra: "x" })).toEqual({ n: 2, step: 0 });
    // Further on, past the steps, not whole, or on a finished game: dropped.
    for (const bad of [{ n: 3, step: 0 }, { n: 1, step: 3 }, { n: 1.5, step: 0 }, "x", null]) {
      expect(live(bad)).toBeUndefined();
    }
    expect(live({ n: 1, step: 1 }, { finishedAt: AT })).toBeUndefined();
    const ten = Array.from({ length: L.ballRounds }, (_, i) => ({ n: i + 1, actual: 5 }));
    const full = readRun(ball(1, { play: { rounds: ten, live: { n: 11, step: 0 } } }));
    expect(full?.game === "ball-point" && full.play.live).toBeUndefined();
  });

  it("gives each game the players it needs", () => {
    expect(seatsFor("penny", ["Ana"])).toEqual(["Ana", "Player 2"]);
    expect(seatsFor("dots", [], 4)).toEqual(["Player 1", "Player 2", "Player 3", "Player 4"]);
    expect(seatsFor("dots", ["Player 2"], 3)).toEqual(["Player 2", "Player 3", "Player 4"]);
    expect(seatsFor("dice-of-debt", [])).toEqual(["Team 1"]);
    expect(seatsFor("ball-point", ["Ana"])).toEqual([]);
    const penny = readRun({
      ...ball(1),
      game: "penny",
      players: ["Ana", "Ben", "Chloe"],
      play: {
        coins: 99,
        flipSeconds: [3, 0.2],
        batches: [50, 5, 5, 0],
        real: [{ batch: 7 }, { batch: 5, allDoneSeconds: 30.04 }],
      },
    })!;
    expect(penny.game === "penny" && penny.play).toEqual({
      coins: 20,
      flipSeconds: [3, 2, 2],
      batches: [5],
      real: [{ batch: 5, allDoneSeconds: 30 }],
      simulated: false,
    });
  });

  it("keeps cards on the latest coin-flip kanban round only", () => {
    const fbRound = (n: number): Partial<FbRound> => ({
      n,
      days: 7,
      limits: { doing: 3, checking: 2 },
      day: 7,
      fresh: false,
      counts: [{ doing: 0, checking: 0, done: 0, blocked: 0 }],
      cycles: [3, 4],
      unfinished: 2,
      unfinishedAge: 2.5,
      cards: [{ id: "c1", owner: 0, stage: 1, blocked: false, startDay: 1, blockedDays: 0 }],
    });
    const run = readRun({
      ...ball(1),
      game: "featureban",
      players: ["Ana", "Ben"],
      play: { seed: 7, rounds: [fbRound(1), fbRound(2)] },
    })!;
    const rounds = run.game === "featureban" ? run.play.rounds : [];
    expect(rounds[0].cards).toBeUndefined();
    expect(rounds[1].cards).toHaveLength(1);
    expect(rounds[0].cycles).toEqual([3, 4]);
  });

  it("keeps a carried card's cycle and age of one day more than the round's days, no more", () => {
    const run = readRun({
      ...ball(1),
      game: "featureban",
      players: ["Ana", "Ben"],
      play: {
        seed: 7,
        rounds: [
          {
            n: 1,
            days: L.fbDays,
            limits: { doing: 0, checking: 0 },
            day: L.fbDays,
            fresh: false,
            counts: [],
            // A card carried in at day 0 and finished on day 15 took 16 days.
            cycles: [L.fbDays + 1, L.fbDays + 2, 0],
            unfinished: 1,
            unfinishedAge: L.fbDays + 1,
          },
        ],
      },
    })!;
    const round = run.game === "featureban" ? run.play.rounds[0] : null;
    expect(round?.cycles).toEqual([L.fbDays + 1]);
    expect(round?.unfinishedAge).toBe(L.fbDays + 1);
  });
});

/** The biggest run a state can hold: a coin-flip kanban game at every cap, in 3-byte text. */
function biggestRun(k: number, example = false): FlowGameRun {
  const days = L.fbDays;
  const round = (n: number, last: boolean): FbRound => ({
    n,
    days,
    limits: { doing: L.wipLimit, checking: L.wipLimit },
    day: days,
    fresh: false,
    counts: Array.from({ length: days + 1 }, () => ({
      doing: 80,
      checking: 80,
      done: 80,
      blocked: 80,
    })),
    cycles: Array.from({ length: L.cards }, () => days),
    unfinished: L.cards,
    unfinishedAge: 14.5,
    ...(last
      ? {
          cards: Array.from({ length: L.cards }, (_, i) => ({
            id: `card-${String(i).padStart(11, "0")}`,
            owner: 7,
            stage: 3,
            blocked: true,
            startDay: 1,
            doneDay: days,
            blockedDays: days,
          })),
        }
      : {}),
  });
  return {
    id: example ? `example-${"e".repeat(30)}-${k}` : id(k),
    game: "featureban",
    title: wide(L.title),
    players: Array.from({ length: L.players }, (_, i) => `${wide(L.name - 1)}${i}`),
    createdAt: at(k),
    updatedAt: at(k),
    finishedAt: at(k),
    play: {
      seed: 2_147_483_646,
      rounds: Array.from({ length: L.fbRounds }, (_, i) => round(i + 1, i === L.fbRounds - 1)),
    },
    debrief: Array.from({ length: L.debrief }, (_, i) => ({
      id: `fd_${String(i).padStart(8, "0")}`,
      text: wide(L.debriefChars),
      sentTo: [
        { route: "retro-action", targetId: `card_${"x".repeat(60)}`, at: AT },
        { route: "agreement-rule", targetId: `rule_${"x".repeat(60)}`, at: AT },
      ],
    })),
  };
}

describe("the size", () => {
  it("copies a synced row's limit", () => {
    expect(FLOW_GAMES_SAVE_MAX).toBe(USER_STATE_BLOB_MAX_BYTES);
  });

  it("fits the largest state, in 3-byte text, in a synced row", () => {
    const raw = {
      runs: [
        ...Array.from({ length: L.ownRuns }, (_, k) => biggestRun(k + 1)),
        ...Array.from({ length: L.runs - L.ownRuns }, (_, k) => biggestRun(k + 1, true)),
      ],
      activeRunId: id(1),
    };
    const s = normalizeFlowGamesState(raw);
    // Nothing was cut: every field was at its cap, not past it.
    expect(s.runs).toHaveLength(L.runs);
    expect(jsonBytes(s)).toBe(jsonBytes(raw));
    expect(s.runs[0].debrief).toHaveLength(L.debrief);
    expect(flowGamesFits(s)).toBe(true);
    expect(jsonBytes(s)).toBeLessThan(FLOW_GAMES_SAVE_MAX);
  });

  it("refuses a state past a synced row's size", () => {
    const huge = {
      runs: [{ ...ball(1), title: "x".repeat(FLOW_GAMES_SAVE_MAX) }],
      activeRunId: null,
    };
    expect(flowGamesFits(huge as never)).toBe(false);
  });
});
