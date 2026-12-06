// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  GAME_SESSION_CAPS as C,
  GAME_SESSION_KEY,
  newGameSession,
  normalizeGameSession,
  withRound,
} from "@/lib/icebreaker/session";
import {
  PLAYABLE,
  PLAYABLE_BUILT,
  activityOfGame,
  gameOfActivity,
  playsLive,
} from "@/lib/icebreaker/games";

/**
 * The tab's game: read back only as a game of its own activity, its lists
 * cut to their caps and its texts cleaned; and the playable map.
 */

describe("the playable games", () => {
  it("map six activities, all six built here", () => {
    expect(Object.keys(PLAYABLE)).toHaveLength(6);
    expect(PLAYABLE_BUILT).toEqual(["two-truths", "rather", "spectrum", "draw", "bingo", "escape"]);
    expect(gameOfActivity("q-1")).toBe("two-truths");
    expect(gameOfActivity("q-5")).toBe("rather");
    expect(gameOfActivity("q-11")).toBe("spectrum");
    expect(gameOfActivity("g-3")).toBe("draw");
    expect(gameOfActivity("ag-6")).toBe("bingo");
    expect(gameOfActivity("g-11")).toBe("escape");
    expect(gameOfActivity("q-2")).toBeNull();
    expect(activityOfGame("rather")).toBe("q-5");
    expect(activityOfGame("bingo")).toBe("ag-6");
    expect(activityOfGame("escape")).toBe("g-11");
    expect(activityOfGame("nope")).toBeNull();
    expect(playsLive("rather")).toBe(true);
    expect(playsLive("escape")).toBe(true);
    expect(playsLive("spectrum")).toBe(false);
    expect(playsLive("draw")).toBe(false);
    expect(playsLive("bingo")).toBe(false);
  });
});

describe("normalizeGameSession", () => {
  it("is kept in this tab only", () => {
    expect(GAME_SESSION_KEY).toBe("agile-toolkit:icebreaker:game");
  });

  it("reads only a game of its own activity", () => {
    expect(normalizeGameSession(null)).toBeNull();
    expect(normalizeGameSession({ game: "rather", activityId: "q-1" })).toBeNull();
    expect(normalizeGameSession({ game: "darts", activityId: "q-5" })).toBeNull();
    expect(normalizeGameSession({ game: "rather", activityId: "zz" })).toBeNull();
    expect(normalizeGameSession(newGameSession("rather", "q-5"))).toEqual({
      game: "rather",
      activityId: "q-5",
      players: [],
      scores: [],
      turn: 0,
      log: [],
      bag: [],
    });
  });

  it("cuts lists to their caps, cleans texts and keeps scores in step", () => {
    const s = normalizeGameSession({
      game: "two-truths",
      activityId: "q-1",
      startedAt: "2026-11-30T10:00:00.000Z",
      mode: "live",
      players: ["Ana", "ana", "Bo‮", ...Array.from({ length: 30 }, (_, i) => `P${i}`)],
      scores: [5, 2000],
      turn: -1,
      bag: ["ib_wyr_01", 4, "x".repeat(500)],
      log: [
        { prompt: "Would you rather tea or coffee?", totals: [3, 1, 5000, -2, 1, 1, 1, 1] },
        { prompt: "" },
      ],
      truths: [
        { teller: "Ana", statements: ["a", "b", "c"], lie: 1 },
        { teller: "Eli", statements: ["a", "b"], lie: 0 },
        { teller: "Bo", statements: ["a", "b", "c"], lie: 3 },
      ],
    })!;
    expect(s.players.slice(0, 2)).toEqual(["Ana", "Bo"]);
    expect(s.players).toHaveLength(C.players);
    expect(s.scores).toEqual([5, 0, ...Array(C.players - 2).fill(0)]);
    expect(s.turn).toBe(0);
    expect(s.bag).toEqual(["ib_wyr_01"]);
    expect(s.log).toEqual([
      { n: 1, prompt: "Would you rather tea or coffee?", totals: [3, 1, 0, 0, 1, 1] },
    ]);
    expect(s.truths).toEqual([{ teller: "Ana", statements: ["a", "b", "c"], lie: 1 }]);
    expect(s.mode).toBe("live");
    // No mode before it starts.
    expect(normalizeGameSession({ game: "rather", activityId: "q-5", mode: "live" })?.mode).toBe(
      undefined
    );
  });

  it("reads a bingo round and an escape run only whole", () => {
    const base = { game: "rather", activityId: "q-5" };
    const words = "abcdefghijklmnopqrstuvwxy".split("");
    expect(
      normalizeGameSession({
        ...base,
        bingo: {
          roundId: "ABCD2345",
          title: "Sprint",
          words,
          size: 5,
          free: true,
          called: [0, 0, 99],
        },
      })?.bingo
    ).toEqual({ roundId: "ABCD2345", title: "Sprint", words, size: 5, free: true, called: [0] });
    expect(
      normalizeGameSession({ ...base, bingo: { roundId: "x", words, size: 5 } })?.bingo
    ).toBeUndefined();
    expect(
      normalizeGameSession({
        ...base,
        escape: {
          chainId: "stuck-release",
          players: 4,
          minutes: 15,
          startedAt: "2026-11-30T10:00:00Z",
          hints: { "lock-1": 1, "lock-2": 7 },
        },
      })?.escape
    ).toEqual({
      chainId: "stuck-release",
      players: 4,
      minutes: 15,
      startedAt: "2026-11-30T10:00:00Z",
      hints: { "lock-1": 1 },
    });
  });

  it("keeps a bingo round's built-in list, a finished run's end and a drawing turn's length", () => {
    const words = "abcdefghijklmnopqrstuvwxy".split("");
    const read = normalizeGameSession({
      game: "escape",
      activityId: "g-11",
      turnSeconds: 90,
      bingo: { roundId: "ABCD2345", words, size: 5, list: "agile" },
      escape: {
        chainId: "stuck-release",
        players: 3,
        minutes: 20,
        startedAt: "2026-11-30T10:00:00Z",
        hints: {},
        finishedAt: "2026-11-30T10:12:00Z",
        opened: 3,
        resultId: "er_abc",
      },
    });
    expect(read?.bingo?.list).toBe("agile");
    expect(read?.turnSeconds).toBe(90);
    expect(read?.escape).toMatchObject({ opened: 3, resultId: "er_abc" });
    // Junk is dropped; an end's counts only come with the end itself.
    const junk = normalizeGameSession({
      game: "draw",
      activityId: "g-3",
      turnSeconds: 45,
      bingo: { roundId: "ABCD2345", words, size: 5, list: "Not a list!" },
      escape: {
        chainId: "stuck-release",
        players: 3,
        minutes: 20,
        startedAt: "2026-11-30T10:00:00Z",
        hints: {},
        opened: 3,
        resultId: "er_abc",
      },
    });
    expect(junk?.turnSeconds).toBeUndefined();
    expect(junk?.bingo?.list).toBeUndefined();
    expect(junk?.escape?.opened).toBeUndefined();
    expect(junk?.escape?.resultId).toBeUndefined();
  });
});

describe("withRound", () => {
  it("numbers rounds, cleans them and keeps the newest 30", () => {
    let s = newGameSession("rather", "q-5");
    s = withRound(s, { prompt: "Tea‮ or coffee?", totals: [2, 3.7], note: "" });
    expect(s.log).toEqual([{ n: 1, prompt: "Tea or coffee?", totals: [2, 3] }]);
    for (let i = 0; i < 40; i++) s = withRound(s, { prompt: `Round ${i}` });
    expect(s.log).toHaveLength(C.log);
    expect(s.log.at(-1)?.n).toBe(41);
    expect(s.log[0].n).toBe(12);
    expect(withRound(s, { prompt: "x".repeat(300) }).log.at(-1)?.prompt).toHaveLength(C.logPrompt);
  });

  it("keeps each round's number through the stored path, past 30 rounds", () => {
    // The page writes as updateGameSession does: every change read back clean.
    let s = normalizeGameSession(newGameSession("rather", "q-5"))!;
    for (let i = 1; i <= 45; i++) {
      s = normalizeGameSession(withRound(s, { prompt: `Round ${i}` }))!;
      expect(s.log.at(-1)).toMatchObject({ n: i, prompt: `Round ${i}` });
    }
    expect(s.log).toHaveLength(C.log);
    expect(s.log.map((r) => r.n)).toEqual(Array.from({ length: C.log }, (_, i) => i + 16));
  });

  it("numbers stored rounds without a number, or out of order, after the last", () => {
    const s = normalizeGameSession({
      game: "rather",
      activityId: "q-5",
      log: [
        { n: 7, prompt: "A" },
        { prompt: "B" },
        { n: 3, prompt: "C" },
        { n: 12, prompt: "D" },
        { n: 2.5, prompt: "E" },
      ],
    })!;
    expect(s.log.map((r) => r.n)).toEqual([7, 8, 9, 12, 13]);
  });
});
