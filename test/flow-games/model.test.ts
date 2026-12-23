// @vitest-environment node
/**
 * Flow Games' planners, the same for the page and Amr: a new game with its
 * defaults, rounds of each built game, the penny settings, finishing,
 * removing and restoring, examples, the debrief; and the refusals every
 * planner shares (too big, 12 games, finished, example). Then what a game
 * shows: its chart rows and table, its Markdown, and the AI debrief's
 * input, with no name from the players in it.
 */

import { describe, expect, it } from "vitest";
import {
  BALL_LIVE_GONE,
  DEBRIEF_FULL,
  DEBRIEF_THERE,
  EXAMPLE_RUN,
  FINISHED_RUN,
  NOT_BUILT,
  NO_ROUND,
  NO_RUN,
  RUNS_FULL,
  TOO_BIG,
  chartTable,
  debriefInputFor,
  defaultTitle,
  hasRound,
  pennyRoundsCleared,
  planAddDebrief,
  planAddExamples,
  planBallLive,
  planClearExamples,
  planDebriefLinks,
  planFinishRun,
  planOpenRun,
  planPennySettings,
  planPennySimulated,
  planRecordRound,
  planRemoveDebrief,
  planRemoveRun,
  planRestoreDebrief,
  planRestorePennyPlay,
  planRestoreRun,
  planStartRun,
  roundCount,
  runChartData,
  runTakeaway,
  type Plan,
} from "@/lib/flow-games/model";
import { runMarkdown } from "@/lib/flow-games/markdown";
import {
  FLOW_GAMES_INITIAL,
  FLOW_GAMES_LIMITS as L,
  FLOW_GAMES_SAVE_MAX,
  normalizeFlowGamesState,
  type FlowGameRun,
  type FlowGamesState,
} from "@/lib/flow-games/state";
import { buildExample, exampleKanbanRounds } from "@/app/(tools)/flow-games/example";

const NOW = "2026-12-01T09:00:00.000Z";
const id = (k: number) => `fg_${String(k).padStart(8, "0")}`;
let seq = 0;
const makeId = () => `fd_${String(++seq).padStart(8, "0")}`;

function ok<T extends object>(p: Plan<T>): { state: FlowGamesState } & T {
  if (!p.ok) throw new Error(p.reason);
  return p;
}

const start = (
  game: Parameters<typeof planStartRun>[1]["game"],
  state: FlowGamesState = FLOW_GAMES_INITIAL,
  k = 1,
  players?: string[]
) => planStartRun(state, { game, players }, { id: id(k), now: NOW, seed: 7 });

const withRuns = (n: number): FlowGamesState => {
  let s = FLOW_GAMES_INITIAL;
  for (let k = 1; k <= n; k++) s = ok(start("ball-point", s, k)).state;
  return s;
};

/** A state whose one run is padded to just under a synced row, so any growth is too big. */
function nearlyFull(game: "penny" | "dots" | "ball-point"): {
  state: FlowGamesState;
  runId: string;
} {
  const s = ok(start(game, FLOW_GAMES_INITIAL, 1, ["Ana", "Ben"])).state;
  const filler = { ...s.runs[0], id: "example-filler", title: "x" } as FlowGameRun;
  const base = { ...s, runs: [...s.runs, filler] };
  const room = FLOW_GAMES_SAVE_MAX - JSON.stringify(base).length - 40;
  // Grow the example's player list until the state is a few bytes under the cap.
  (filler as { players: string[] }).players = ["y".repeat(room)];
  return { state: base, runId: id(1) };
}

describe("planStartRun", () => {
  it("starts a penny game with its defaults, open on the page", () => {
    const p = ok(start("penny", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben", "Chloe"]));
    expect(p.state.activeRunId).toBe(id(1));
    expect(p.run).toMatchObject({
      id: id(1),
      game: "penny",
      title: "Penny game · 1 Dec 2026",
      players: ["Ana", "Ben", "Chloe"],
      createdAt: NOW,
      play: { coins: 20, flipSeconds: [2, 2, 2], batches: [20, 5, 1], real: [], simulated: false },
    });
    expect(defaultTitle("dots", "nope")).toBe("Dot game");
  });

  it("numbers a default title a saved game already has, and keeps a typed one as typed", () => {
    let s = ok(start("penny", FLOW_GAMES_INITIAL, 1)).state;
    const again = ok(
      planStartRun(s, { game: "penny", title: "", from: s.runs[0] }, { id: id(2), now: NOW })
    );
    expect(again.run.title).toBe("Penny game · 1 Dec 2026 (2)");
    s = ok(start("penny", again.state, 3)).state;
    expect(s.runs[0].title).toBe("Penny game · 1 Dec 2026 (3)");
    // Another game's default, or another day's, is free.
    expect(ok(start("dots", s, 4)).run.title).toBe("Dot game · 1 Dec 2026");
    const typed = ok(
      planStartRun(s, { game: "penny", title: "Penny game · 1 Dec 2026" }, { id: id(5), now: NOW })
    );
    expect(typed.run.title).toBe("Penny game · 1 Dec 2026");
  });

  it("names 4 seats when nobody was named, and none for ball pass", () => {
    expect(ok(start("dots")).run.players).toEqual(["Player 1", "Player 2", "Player 3", "Player 4"]);
    expect(
      ok(
        planStartRun(
          FLOW_GAMES_INITIAL,
          { game: "dots", players: ["Ana"], count: 3 },
          { id: id(1), now: NOW }
        )
      ).run.players
    ).toEqual(["Ana", "Player 2", "Player 3"]);
    expect(ok(start("ball-point", FLOW_GAMES_INITIAL, 1, ["Ana"])).run.players).toEqual([]);
  });

  it("starts the coin-flip kanban and debt dice games, with 2 teams when nobody named any", () => {
    const fb = ok(start("featureban", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben", "Chloe"])).run;
    expect(fb).toMatchObject({ game: "featureban", play: { seed: 7, rounds: [] } });
    const dice = ok(start("dice-of-debt")).run;
    expect(dice).toMatchObject({
      game: "dice-of-debt",
      players: ["Team 1", "Team 2"],
      play: { seed: 7, sprints: 10, teams: [{ played: [] }, { played: [] }] },
    });
    expect(ok(start("dice-of-debt", FLOW_GAMES_INITIAL, 1, ["Red"])).run.players).toEqual(["Red"]);
    // Every game is built, so the line naming them lists all five.
    expect(NOT_BUILT).toBe(
      "That game isn't ready yet. Choose Penny game, Dot game, Coin-flip kanban, Debt dice or Ball pass."
    );
  });

  it("refuses a 13th game of the team's own, and a game too big to save", () => {
    const twelve = withRuns(L.ownRuns);
    expect(start("dots", twelve, 13)).toEqual({ ok: false, reason: RUNS_FULL });
    // Examples never count towards the 12.
    const withExamples = ok(planAddExamples(withRuns(11), buildExample(new Date(NOW)))).state;
    expect(start("dots", withExamples, 12).ok).toBe(true);
    const { state } = nearlyFull("dots");
    expect(start("penny", state, 2, ["A", "B", "C", "D"])).toEqual({ ok: false, reason: TOO_BIG });
  });

  it("plays a finished game again with its players and settings", () => {
    let s = ok(start("penny", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben"])).state;
    s = ok(
      planPennySettings(s, id(1), { coins: 12, batches: [12, 3], flipSeconds: [2, 4] }, NOW)
    ).state;
    const from = s.runs[0];
    const again = ok(planStartRun(s, { game: "penny", from }, { id: id(2), now: NOW }));
    expect(again.run.players).toEqual(["Ana", "Ben"]);
    expect(again.run.game === "penny" && again.run.play).toEqual({
      coins: 12,
      flipSeconds: [2, 4],
      batches: [12, 3],
      real: [],
      simulated: false,
    });
  });
});

describe("planRecordRound", () => {
  it("records a dot game's rounds in order, up to 10", () => {
    let s = ok(start("dots")).state;
    const round = { rule: "single" as const, minutes: 3, done: 6, inProgress: 2, rejected: 1 };
    const first = ok(planRecordRound(s, id(1), { game: "dots", round }, NOW));
    expect(first.round).toBe(1);
    s = first.state;
    for (let i = 2; i <= L.dotRounds; i++)
      s = ok(planRecordRound(s, id(1), { game: "dots", round }, NOW)).state;
    expect(planRecordRound(s, id(1), { game: "dots", round }, NOW)).toEqual({
      ok: false,
      reason:
        "This game has its 10 rounds. Finish it to debrief, then Play again to play once more.",
    });
  });

  it("builds a ball pass round step by step", () => {
    let s = ok(start("ball-point")).state;
    const a = ok(
      planRecordRound(s, id(1), { game: "ball-point", round: { estimate: 20 }, n: 1 }, NOW)
    );
    expect(a.round).toBe(1);
    s = ok(
      planRecordRound(
        a.state,
        id(1),
        { game: "ball-point", round: { actual: 14, dropped: 2 }, n: 1 },
        NOW
      )
    ).state;
    s = ok(
      planRecordRound(s, id(1), { game: "ball-point", round: { change: "A circle" }, n: 1 }, NOW)
    ).state;
    const run = s.runs[0];
    expect(run.game === "ball-point" && run.play.rounds).toEqual([
      { n: 1, estimate: 20, actual: 14, dropped: 2, change: "A circle" },
    ]);
    expect(roundCount(run)).toBe(1);
  });

  it("marks the ball pass round on the step timer, through its rounds, until it ends", () => {
    let s = ok(start("ball-point")).state;
    const play = (st: FlowGamesState) =>
      (st.runs[0] as Extract<FlowGameRun, { game: "ball-point" }>).play;
    // Round 1's Plan, before anything is saved: the round after the last.
    s = ok(planBallLive(s, id(1), { n: 1, step: 0 }, NOW)).state;
    expect(play(s).live).toEqual({ n: 1, step: 0 });
    // Saving its numbers keeps the mark; moving a step moves it.
    s = ok(
      planRecordRound(s, id(1), { game: "ball-point", round: { estimate: 20 }, n: 1 }, NOW)
    ).state;
    expect(play(s).live).toEqual({ n: 1, step: 0 });
    s = ok(planBallLive(s, id(1), { n: 1, step: 1 }, NOW)).state;
    s = ok(
      planRecordRound(s, id(1), { game: "ball-point", round: { actual: 3 }, n: 1 }, NOW)
    ).state;
    expect(play(s)).toEqual({
      rounds: [{ n: 1, estimate: 20, actual: 3 }],
      live: { n: 1, step: 1 },
    });
    // A mark that doesn't fit the rounds is refused.
    expect(planBallLive(s, id(1), { n: 3, step: 0 }, NOW)).toEqual({
      ok: false,
      reason: BALL_LIVE_GONE,
    });
    expect(planBallLive(s, id(1), { n: 1, step: 5 }, NOW)).toMatchObject({ ok: false });
    // Finish game ends it, and so does the round's end.
    const finished = ok(planFinishRun(s, id(1), NOW)).state;
    expect(play(finished).live).toBeUndefined();
    const ended = ok(planBallLive(s, id(1), null, NOW)).state;
    expect(play(ended)).toEqual({ rounds: [{ n: 1, estimate: 20, actual: 3 }] });
    expect(planBallLive(ok(start("dots")).state, id(1), null, NOW)).toMatchObject({ ok: false });
  });

  it("keeps one real penny round a batch size, replacing an earlier one", () => {
    let s = ok(start("penny", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben"])).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 1, allDoneSeconds: 40 } }, NOW)
    ).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 20, allDoneSeconds: 70 } }, NOW)
    ).state;
    const again = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 1, allDoneSeconds: 30 } }, NOW)
    );
    expect(again.round).toBe(3);
    const run = again.state.runs[0];
    expect(run.game === "penny" && run.play.real).toEqual([
      { batch: 20, allDoneSeconds: 70 },
      { batch: 1, allDoneSeconds: 30 },
    ]);
    expect(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 7, allDoneSeconds: 3 } }, NOW).ok
    ).toBe(false);
  });

  it("refuses an unknown run, the wrong game, an example, a finished game and too big", () => {
    const s = ok(start("dots")).state;
    const ballRound = { game: "ball-point" as const, round: { actual: 3 } };
    expect(planRecordRound(s, "fg_nothere", ballRound, NOW)).toEqual({ ok: false, reason: NO_RUN });
    expect(planRecordRound(s, id(1), ballRound, NOW)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/^That game is a Dot game/),
    });
    const ex = ok(planAddExamples(s, buildExample(new Date(NOW)))).state;
    expect(planRecordRound(ex, "example-fg-ball", ballRound, NOW)).toEqual({
      ok: false,
      reason: EXAMPLE_RUN,
    });
    const played = ok(
      planRecordRound(
        s,
        id(1),
        {
          game: "dots",
          round: { rule: "push", batch: 5, minutes: 3, done: 1, inProgress: 0, rejected: 0 },
        },
        NOW
      )
    ).state;
    const done = ok(planFinishRun(played, id(1), NOW)).state;
    expect(
      planRecordRound(
        done,
        id(1),
        {
          game: "dots",
          round: { rule: "single", minutes: 3, done: 1, inProgress: 0, rejected: 0 },
        },
        NOW
      )
    ).toEqual({ ok: false, reason: FINISHED_RUN });
    const full = nearlyFull("ball-point");
    expect(
      planRecordRound(
        full.state,
        full.runId,
        { game: "ball-point", round: { change: "x".repeat(140) } },
        NOW
      )
    ).toEqual({ ok: false, reason: TOO_BIG });
  });
});

describe("the penny game's settings and simulation", () => {
  it("drops real rounds of batch sizes no longer compared, or all of them with other coins", () => {
    let s = ok(start("penny", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben"])).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 5, allDoneSeconds: 40 } }, NOW)
    ).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 1, allDoneSeconds: 30 } }, NOW)
    ).state;
    const kept = ok(
      planPennySettings(s, id(1), { coins: 20, batches: [5, 2], flipSeconds: [2, 2] }, NOW)
    );
    expect(kept.run.game === "penny" && kept.run.play.real).toEqual([
      { batch: 5, allDoneSeconds: 40 },
    ]);
    const other = ok(
      planPennySettings(s, id(1), { coins: 10, batches: [5], flipSeconds: [2, 2] }, NOW)
    );
    expect(other.run.game === "penny" && other.run.play.real).toEqual([]);
    expect(
      planPennySettings(s, id(1), { coins: 20, batches: [5], flipSeconds: [2] }, NOW)
    ).toMatchObject({
      ok: false,
      reason: "Give a flip time for each of the 2 stations.",
    });
  });

  it("names the rounds a save would clear, and puts the old play back for Undo", () => {
    let s = ok(start("penny", FLOW_GAMES_INITIAL, 1, ["Ana", "Ben"])).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 5, allDoneSeconds: 40 } }, NOW)
    ).state;
    s = ok(
      planRecordRound(s, id(1), { game: "penny", real: { batch: 1, allDoneSeconds: 30 } }, NOW)
    ).state;
    const before = s.runs[0] as Extract<FlowGameRun, { game: "penny" }>;
    const same = { coins: 20, batches: [20, 5, 1], flipSeconds: [3, 2] };
    expect(pennyRoundsCleared(before.play, same)).toEqual([]);
    expect(pennyRoundsCleared(before.play, { ...same, batches: [5, 2] })).toEqual([
      { batch: 1, allDoneSeconds: 30 },
    ]);
    expect(pennyRoundsCleared(before.play, { ...same, coins: 30 })).toEqual(before.play.real);
    // Each cleared round matches what the save really drops.
    const saved = ok(planPennySettings(s, id(1), { ...same, coins: 30 }, NOW));
    expect(saved.run.game === "penny" && saved.run.play.real).toEqual([]);
    const back = ok(planRestorePennyPlay(saved.state, id(1), before.play, NOW));
    expect(back.run.game === "penny" && back.run.play).toEqual(before.play);
    // Not on a finished game, and not with a flip time per station missing.
    const simulated = ok(planPennySimulated(saved.state, id(1), NOW)).state;
    const done = ok(planFinishRun(simulated, id(1), NOW)).state;
    expect(planRestorePennyPlay(done, id(1), before.play, NOW)).toEqual({
      ok: false,
      reason: FINISHED_RUN,
    });
    expect(
      planRestorePennyPlay(saved.state, id(1), { ...before.play, flipSeconds: [2] }, NOW)
    ).toMatchObject({ ok: false });
  });

  it("counts the simulation as a round, once", () => {
    const s = ok(start("penny")).state;
    expect(hasRound(s.runs[0])).toBe(false);
    expect(planFinishRun(s, id(1), NOW)).toEqual({ ok: false, reason: NO_ROUND });
    const sim = ok(planPennySimulated(s, id(1), NOW));
    expect(hasRound(sim.run)).toBe(true);
    expect(ok(planPennySimulated(sim.state, id(1), NOW)).state).toBe(sim.state);
    expect(runTakeaway(sim.run)).toMatch(/^With batches of 1 the first coins/);
  });
});

describe("finishing, removing and the examples", () => {
  it("finishes a game with a round, once", () => {
    const s = ok(
      planRecordRound(
        ok(start("ball-point")).state,
        id(1),
        { game: "ball-point", round: { actual: 3 } },
        NOW
      )
    ).state;
    const done = ok(planFinishRun(s, id(1), NOW));
    expect(done.run.finishedAt).toBe(NOW);
    expect(planFinishRun(done.state, id(1), NOW)).toEqual({ ok: false, reason: FINISHED_RUN });
    expect(planFinishRun(s, "fg_nothere", NOW)).toEqual({ ok: false, reason: NO_RUN });
  });

  it("removes a game and puts it back where it was, within the 12", () => {
    const s = withRuns(3);
    const removed = ok(planRemoveRun({ ...s, activeRunId: id(2) }, id(2)));
    expect(removed.state.runs.map((r) => r.id)).toEqual([id(3), id(1)]);
    expect(removed.state.activeRunId).toBeNull();
    const back = ok(planRestoreRun(removed.state, removed.run, 1));
    expect(back.state.runs.map((r) => r.id)).toEqual([id(3), id(2), id(1)]);
    expect(planRemoveRun(s, "fg_nothere")).toEqual({ ok: false, reason: NO_RUN });
    // Another game took the 12th place in the meantime.
    const twelve = withRuns(L.ownRuns);
    const gone = ok(planRemoveRun(twelve, id(1)));
    const refilled = ok(start("dots", gone.state, 99)).state;
    expect(planRestoreRun(refilled, gone.run, 11)).toEqual({ ok: false, reason: RUNS_FULL });
  });

  it("adds the examples open, clears only them, and never removes one on its own", () => {
    const s = withRuns(1);
    const ex = ok(planAddExamples(s, buildExample(new Date(NOW)))).state;
    expect(ex.runs.map((r) => r.id)).toEqual([
      id(1),
      "example-fg-penny",
      "example-fg-kanban",
      "example-fg-ball",
    ]);
    expect(ex.activeRunId).toBe("example-fg-penny");
    expect(planRemoveRun(ex, "example-fg-penny")).toEqual({ ok: false, reason: EXAMPLE_RUN });
    const cleared = ok(planClearExamples(ex));
    expect(cleared.state.runs.map((r) => r.id)).toEqual([id(1)]);
    expect(cleared.state.activeRunId).toBeNull();
    expect(cleared.removed).toHaveLength(3);
    // The example data reads back as it was built.
    expect(normalizeFlowGamesState(ex)).toEqual(ex);
    expect(planOpenRun(ex, id(1))).toMatchObject({ ok: true, state: { activeRunId: id(1) } });
    expect(planOpenRun(ex, "fg_nothere")).toEqual({ ok: false, reason: NO_RUN });
  });
});

describe("the debrief", () => {
  const played = () =>
    ok(
      planRecordRound(
        ok(start("ball-point")).state,
        id(1),
        { game: "ball-point", round: { estimate: 5, actual: 3 } },
        NOW
      )
    ).state;

  it("keeps new lines, skips repeats and stops at 8, on a finished game too", () => {
    const s = ok(planFinishRun(played(), id(1), NOW)).state;
    const a = ok(planAddDebrief(s, id(1), ["Why?", " why? ", "What next?"], makeId, NOW));
    expect(a.added.map((l) => l.text)).toEqual(["Why?", "What next?"]);
    expect(a.skipped).toBe(1);
    expect(planAddDebrief(a.state, id(1), ["WHY?"], makeId, NOW)).toEqual({
      ok: false,
      reason: DEBRIEF_THERE,
    });
    expect(a.full).toEqual([]);
    const many = Array.from({ length: 10 }, (_, i) => `Line ${i}`);
    const full = ok(planAddDebrief(a.state, id(1), many, makeId, NOW));
    expect(full.run.debrief).toHaveLength(L.debrief);
    // 2 kept already, so 6 fit: the other 4 are named by their indexes, for the page to keep.
    expect(full.added).toHaveLength(6);
    expect(full.full).toEqual([6, 7, 8, 9]);
    expect(planAddDebrief(full.state, id(1), ["One more"], makeId, NOW)).toEqual({
      ok: false,
      reason: DEBRIEF_FULL,
    });
  });

  it("removes lines and puts them back in place", () => {
    const a = ok(planAddDebrief(played(), id(1), ["A", "B", "C"], makeId, NOW));
    const gone = ok(planRemoveDebrief(a.state, id(1), [a.added[1].id], NOW));
    expect(gone.run.debrief?.map((l) => l.text)).toEqual(["A", "C"]);
    const back = ok(planRestoreDebrief(gone.state, id(1), gone.removed, NOW));
    expect(back.run.debrief?.map((l) => l.text)).toEqual(["A", "B", "C"]);
    const none = ok(
      planRemoveDebrief(
        a.state,
        id(1),
        a.added.map((l) => l.id),
        NOW
      )
    );
    expect(none.run.debrief).toBeUndefined();
  });

  it("records a line's links, and refuses on an example game", () => {
    const a = ok(planAddDebrief(played(), id(1), ["A"], makeId, NOW));
    const link = { route: "retro-action" as const, targetId: "card_1", at: NOW };
    const sent = ok(
      planDebriefLinks(a.state, id(1), a.added[0].id, (l) => [...(l ?? []), link], NOW)
    );
    expect(sent.before).toBeUndefined();
    expect(sent.after).toEqual([link]);
    expect(sent.run.debrief?.[0].sentTo).toEqual([link]);
    const undone = ok(planDebriefLinks(sent.state, id(1), a.added[0].id, () => [], NOW));
    expect(undone.run.debrief?.[0]).not.toHaveProperty("sentTo");
    const ex = ok(planAddExamples(a.state, buildExample(new Date(NOW)))).state;
    expect(planAddDebrief(ex, "example-fg-ball", ["A"], makeId, NOW)).toEqual({
      ok: false,
      reason: EXAMPLE_RUN,
    });
    expect(planDebriefLinks(ex, "example-fg-ball", "example-fd-ball-1", () => [link], NOW)).toEqual(
      {
        ok: false,
        reason: EXAMPLE_RUN,
      }
    );
  });

  it("refuses a line that would make the state too big", () => {
    const full = nearlyFull("ball-point");
    expect(planAddDebrief(full.state, full.runId, ["x".repeat(200)], makeId, NOW)).toEqual({
      ok: false,
      reason: TOO_BIG,
    });
  });
});

describe("what a game shows", () => {
  const [penny, kanban, ball] = buildExample(new Date(NOW));

  it("replays the example coin-flip kanban game: no limits, then a fresh week with limits", () => {
    expect(exampleKanbanRounds()).toEqual(kanban.game === "featureban" && kanban.play.rounds);
    const [free, limited] = exampleKanbanRounds();
    expect(free).toMatchObject({ n: 1, day: 7, fresh: true, limits: { doing: 0, checking: 0 } });
    expect(free.cards).toBeUndefined();
    expect(limited).toMatchObject({ n: 2, day: 7, fresh: true, limits: { doing: 3, checking: 2 } });
    expect(limited.cards?.length).toBeGreaterThan(0);
    expect(normalizeFlowGamesState({ runs: [kanban] }).runs[0]).toEqual(kanban);
    expect(runTakeaway(kanban)).toBe(
      "Round 2 (limits 3 and 2) took about 6.3 days from start to done against 25.5 in round 1, and finished 4 cards instead of 2."
    );
  });

  it("gives the chart and its table the same rows", () => {
    const chart = runChartData(penny)!;
    expect(chart.series.map((s) => s.label)).toEqual([
      "First coins out (simulated)",
      "All done (simulated)",
      "First coins out (yours)",
      "All done (yours)",
    ]);
    expect(chartTable(chart).rows).toEqual([
      ["Batches of 20", 160, 160, 74, 74],
      ["Batches of 5", 40, 70, "—", "—"],
      ["Batches of 1", 8, 46, 9, 41],
    ]);
    expect(chartTable(runChartData(ball)!).columns).toEqual(["Round", "Estimate", "Passed"]);
    expect(runChartData(ok(start("dots")).run)).toBeNull();
  });

  it("writes Markdown with the rounds, what changed and the debrief", () => {
    const md = runMarkdown(ball);
    expect(md).toMatch(/^# Flow game: Ball pass \(example\)\n\nBall pass · /);
    expect(md).toContain("| Round | Estimate | Passed | Dropped | Round note |");
    expect(md).toContain("| 1 | 20 | 12 | 6 | Stand in a circle instead of a line |");
    expect(md).toContain("## What changed\n\nThe best round was round 5 with 48 balls");
    expect(md).toContain("## Debrief\n\n- We passed four times");
    expect(runMarkdown(penny)).toContain("| 20 | 160 | 160 | 74 | 74 |");
  });

  // T162: the export's figures didn't say which were simulated and which were timed,
  // nor why the first coins out moved so much more than all done.
  it("labels each exported figure as simulated or yours, and says why first out moves more", () => {
    const md = runMarkdown(penny);
    expect(md).toContain(
      "| Batch size | First coins out, simulated (s) | All done, simulated (s) | First coins out, yours (s) | All done, yours (s) |"
    );
    expect(md).toContain(
      "Smaller batches bring the first coins out much sooner, because the next station can start as soon as a small batch reaches it. All done falls less: every coin still needs a flip at every station, and coins queue behind the slowest one."
    );
  });

  it("sends the AI numbers and typed notes, never a player's name", () => {
    const input = debriefInputFor(penny)!;
    expect(input.game).toBe("penny");
    expect(input.rounds.map((r) => r.label)).toEqual([
      "Batches of 20",
      "Batches of 5",
      "Batches of 1",
    ]);
    expect(input.rounds[2].numbers).toEqual([
      { key: "first_out_s", value: 8 },
      { key: "all_done_s", value: 46 },
      { key: "idle_s", value: 24 },
      { key: "real_first_out_s", value: 9 },
      { key: "real_all_done_s", value: 41 },
    ]);
    const text = JSON.stringify(input);
    for (const name of penny.players) expect(text).not.toContain(name);
    const named = ok(start("dots", FLOW_GAMES_INITIAL, 1, ["Zebedee", "Quentin"])).state;
    const dots = ok(
      planRecordRound(
        named,
        id(1),
        {
          game: "dots",
          round: {
            rule: "pull",
            wip: 2,
            minutes: 3,
            done: 4,
            inProgress: 1,
            rejected: 0,
            note: "Slow start",
          },
        },
        NOW
      )
    ).run;
    const d = debriefInputFor(dots)!;
    expect(d.rounds[0]).toEqual({
      label: "Round 1: pull with a limit",
      numbers: [
        { key: "done", value: 4 },
        { key: "in_progress", value: 1 },
        { key: "rejected", value: 0 },
        { key: "minutes", value: 3 },
        { key: "wip_limit", value: 2 },
      ],
      note: "Slow start",
    });
    expect(JSON.stringify(d)).not.toMatch(/Zebedee|Quentin/);
    expect(debriefInputFor(ok(start("ball-point")).run)).toBeNull();
    expect(debriefInputFor(ball)!.rounds[0]).toMatchObject({
      label: "Round 1",
      note: "Stand in a circle instead of a line",
    });
  });
});
