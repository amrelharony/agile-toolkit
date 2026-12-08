// @vitest-environment node
/**
 * The planners for the coin-flip kanban and debt dice games, the same for
 * the page and Amr: a round started (carried on or fresh, only the new one
 * keeping cards), a day played and undone, a card changed by hand, the
 * sprints set, a team's sprint played and undone, with the shared refusals
 * (an example or finished game, the wrong game, too big). Then what each
 * game shows: what changed, its chart rows, its Markdown and the AI
 * debrief's input, with no player's or team's name in it.
 */

import { describe, expect, it } from "vitest";
import { fallbackFlowDebrief } from "@/lib/ai/tasks/flow-games.lite";
import {
  ALREADY_AUTOMATED,
  NO_TEAM,
  RUSH_NO_INVEST,
  baselineFor,
  sprintFaces,
} from "@/lib/flow-games/dice-of-debt";
import {
  FB_FLIPS,
  FB_NO_ROUND,
  FB_ROUND_DONE,
  FB_ROUND_PLAYING,
  dayFlips,
} from "@/lib/flow-games/featureban";
import { runMarkdown } from "@/lib/flow-games/markdown";
import {
  DEBT_UNDO_GONE,
  EXAMPLE_RUN,
  FB_UNDO_GONE,
  FINISHED_RUN,
  TOO_BIG,
  chartTable,
  debriefInputFor,
  debtChart,
  fbFlowChart,
  fbSettingsProblem,
  hasRound,
  latestFbRound,
  planDebtSprint,
  planDebtSprints,
  planDebtUndo,
  planFbChange,
  planFbDay,
  planFbRound,
  planFbUndoDay,
  planFinishRun,
  roundCount,
  roundsFull,
  runTakeaway,
  wrongGame,
  type Plan,
} from "@/lib/flow-games/model";
import {
  FLOW_GAMES_SAVE_MAX,
  normalizeFlowGamesState,
  type FlowGameRun,
  type FlowGamesState,
  type RunOf,
} from "@/lib/flow-games/state";

const NOW = "2026-12-01T09:00:00.000Z";
const FB_ID = "fg_kanban01";
const DEBT_ID = "fg_debtdice";
const NONE = { doing: 0, checking: 0 };

function ok<T extends object>(p: Plan<T>): { state: FlowGamesState } & T {
  if (!p.ok) throw new Error(p.reason);
  return p;
}

const fbRun = (over: Partial<RunOf<"featureban">> = {}): FlowGameRun =>
  ({
    id: FB_ID,
    game: "featureban",
    title: "Kanban",
    players: ["Zebedee", "Quentin", "Ottoline"],
    createdAt: NOW,
    updatedAt: NOW,
    play: { seed: 11, rounds: [] },
    ...over,
  }) as FlowGameRun;

const debtRun = (over: Partial<RunOf<"dice-of-debt">> = {}): FlowGameRun =>
  ({
    id: DEBT_ID,
    game: "dice-of-debt",
    title: "Dice",
    players: ["Crimson", "Azure"],
    createdAt: NOW,
    updatedAt: NOW,
    play: { seed: 5, sprints: 10, teams: [{ played: [] }, { played: [] }] },
    ...over,
  }) as FlowGameRun;

const stateOf = (...runs: FlowGameRun[]): FlowGamesState =>
  normalizeFlowGamesState({ runs, activeRunId: runs[0]?.id ?? null });

const fbOf = (s: FlowGamesState) => s.runs.find((r) => r.id === FB_ID) as RunOf<"featureban">;
const debtOf = (s: FlowGamesState) => s.runs.find((r) => r.id === DEBT_ID) as RunOf<"dice-of-debt">;

const startFb = (s: FlowGamesState, days = 3, limits = NONE, carry = false) =>
  ok(planFbRound(s, FB_ID, { days, limits, carry }, NOW)).state;

/** Play every day left in the latest round with the seed's flips. */
function playOut(s: FlowGamesState): FlowGamesState {
  let state = s;
  for (;;) {
    const r = latestFbRound(fbOf(state))!;
    if (r.day >= r.days) return state;
    state = ok(planFbDay(state, FB_ID, dayFlips(11, r.n, r.day + 1, 3), NOW)).state;
  }
}

describe("a coin-flip kanban round", () => {
  it("starts a round, and refuses another while it still has days", () => {
    const s = startFb(stateOf(fbRun()));
    expect(fbOf(s).play.rounds).toEqual([
      expect.objectContaining({ n: 1, days: 3, day: 0, fresh: true, cards: [] }),
    ]);
    expect(planFbRound(s, FB_ID, { days: 3, limits: NONE, carry: false }, NOW)).toEqual({
      ok: false,
      reason: FB_ROUND_PLAYING,
    });
  });

  it("checks the days and the limits", () => {
    expect(fbSettingsProblem({ days: 2, limits: NONE })).toBe("A round has 3 to 15 days.");
    expect(fbSettingsProblem({ days: 7, limits: { doing: 21, checking: 0 } })).toBe(
      "Each limit is a whole number from 0 (no limit) to 20."
    );
    const s = stateOf(fbRun());
    expect(planFbRound(s, FB_ID, { days: 16, limits: NONE, carry: false }, NOW).ok).toBe(false);
  });

  it("carries the cards in progress on, or starts fresh, and only the new round keeps cards", () => {
    let s = playOut(startFb(stateOf(fbRun())));
    const first = latestFbRound(fbOf(s))!;
    const open = (first.cards ?? []).filter((c) => c.stage === 1 || c.stage === 2);
    expect(open.length).toBeGreaterThan(0);
    s = startFb(s, 4, { doing: 2, checking: 1 }, true);
    const [r1, r2] = fbOf(s).play.rounds;
    expect(r1.cards).toBeUndefined();
    expect(r1.counts).toEqual(first.counts);
    expect(r2).toMatchObject({ n: 2, fresh: false, limits: { doing: 2, checking: 1 } });
    expect(r2.cards?.map((c) => c.id)).toEqual(open.map((c) => c.id));
    expect(r2.cards?.every((c) => c.startDay === 0)).toBe(true);
    s = startFb(playOut(s), 3, NONE, false);
    expect(latestFbRound(fbOf(s))).toMatchObject({ n: 3, fresh: true, cards: [] });
    s = playOut(s);
    expect(planFbRound(s, FB_ID, { days: 3, limits: NONE, carry: false }, NOW)).toEqual({
      ok: false,
      reason: roundsFull(3),
    });
  });

  it("plays a day with a flip for every player, and undoes it", () => {
    const s = startFb(stateOf(fbRun()));
    expect(planFbDay(stateOf(fbRun()), FB_ID, ["heads", "heads", "heads"], NOW)).toEqual({
      ok: false,
      reason: FB_NO_ROUND,
    });
    expect(planFbDay(s, FB_ID, ["heads", "heads"], NOW)).toEqual({ ok: false, reason: FB_FLIPS });
    const day = ok(planFbDay(s, FB_ID, ["heads", "tails", "heads"], NOW));
    expect(day.before.day).toBe(0);
    expect(day.after.day).toBe(1);
    expect(day.lines).toHaveLength(3);
    expect(day.lines[0]).toMatch(/^Zebedee: heads/);
    expect(hasRound(day.run)).toBe(true);
    expect(roundCount(day.run)).toBe(1);
    const back = ok(planFbUndoDay(day.state, FB_ID, day.before, NOW));
    expect(latestFbRound(fbOf(back.state))).toEqual(day.before);
    // Once another day is played, the first can't be undone on its own.
    const two = ok(planFbDay(day.state, FB_ID, ["tails", "tails", "tails"], NOW));
    expect(planFbUndoDay(two.state, FB_ID, day.before, NOW)).toEqual({
      ok: false,
      reason: FB_UNDO_GONE,
    });
    const done = playOut(s);
    expect(planFbDay(done, FB_ID, ["heads", "heads", "heads"], NOW)).toEqual({
      ok: false,
      reason: FB_ROUND_DONE,
    });
  });

  it("changes a card by hand on the latest round", () => {
    // Three tails on day 1: each player starts a card in Doing.
    const s = ok(
      planFbDay(startFb(stateOf(fbRun())), FB_ID, ["tails", "tails", "tails"], NOW)
    ).state;
    const card = latestFbRound(fbOf(s))!.cards![0];
    expect(card.stage).toBe(1);
    const moved = ok(planFbChange(s, FB_ID, card.id, { kind: "move", to: 3 }, NOW));
    expect(latestFbRound(fbOf(moved.state))!.cycles).toHaveLength(1);
    expect(planFbChange(s, FB_ID, "Z9", { kind: "block" }, NOW).ok).toBe(false);
  });

  it("refuses an example, a finished game, the wrong game and anything too big", () => {
    const ex = stateOf(fbRun({ id: "example-fg-kanban" }));
    expect(
      planFbRound(ex, "example-fg-kanban", { days: 3, limits: NONE, carry: false }, NOW)
    ).toEqual({ ok: false, reason: EXAMPLE_RUN });
    const played = ok(
      planFbDay(startFb(stateOf(fbRun())), FB_ID, ["heads", "heads", "heads"], NOW)
    ).state;
    const finished = ok(planFinishRun(played, FB_ID, NOW)).state;
    expect(planFbDay(finished, FB_ID, ["heads", "heads", "heads"], NOW)).toEqual({
      ok: false,
      reason: FINISHED_RUN,
    });
    const debt = stateOf(debtRun());
    expect(planFbDay(debt, DEBT_ID, ["heads"], NOW)).toEqual({
      ok: false,
      reason: wrongGame(debtOf(debt)),
    });
    // Padded to the cap with an example run: the next day can't be saved.
    const s = startFb(stateOf(fbRun()));
    const filler = { ...debtRun({ id: "example-filler" }), title: "x" } as FlowGameRun;
    const base = { ...s, runs: [...s.runs, filler] };
    (filler as { players: string[] }).players = [
      "y".repeat(FLOW_GAMES_SAVE_MAX - JSON.stringify(base).length - 10),
    ];
    expect(planFbDay(base, FB_ID, ["tails", "tails", "tails"], NOW)).toEqual({
      ok: false,
      reason: TOO_BIG,
    });
  });
});

describe("a debt dice game", () => {
  it("sets the sprints before any is played, and no fewer than a team has played", () => {
    const s = stateOf(debtRun());
    expect(debtOf(ok(planDebtSprints(s, DEBT_ID, 6, NOW)).state).play.sprints).toBe(6);
    expect(planDebtSprints(s, DEBT_ID, 13, NOW)).toEqual({
      ok: false,
      reason: "A game has 6 to 12 sprints.",
    });
    let p = s;
    for (let i = 0; i < 7; i++)
      p = ok(
        planDebtSprint(
          p,
          DEBT_ID,
          0,
          { tidy: false, automate: false, rush: false },
          { kind: "seeded" },
          NOW
        )
      ).state;
    expect(planDebtSprints(p, DEBT_ID, 6, NOW)).toEqual({
      ok: false,
      reason: "A team has played 7 sprints already.",
    });
  });

  it("plays a team's sprint from the run's seed, refusing a broken rule, and undoes it", () => {
    const s = stateOf(debtRun());
    const one = ok(
      planDebtSprint(
        s,
        DEBT_ID,
        1,
        { tidy: true, automate: false, rush: false },
        { kind: "seeded" },
        NOW
      )
    );
    expect(one.sprint).toMatchObject({ n: 1, rolled: 4, faces: sprintFaces(5, 1) });
    expect(debtOf(one.state).play.teams[0].played).toEqual([]);
    expect(debtOf(one.state).play.teams[1].played).toHaveLength(1);
    expect(
      planDebtSprint(
        s,
        DEBT_ID,
        0,
        { tidy: true, automate: false, rush: true },
        { kind: "seeded" },
        NOW
      )
    ).toEqual({ ok: false, reason: RUSH_NO_INVEST });
    expect(
      planDebtSprint(
        s,
        DEBT_ID,
        4,
        { tidy: false, automate: false, rush: false },
        { kind: "seeded" },
        NOW
      )
    ).toEqual({ ok: false, reason: NO_TEAM });
    const auto = ok(
      planDebtSprint(
        s,
        DEBT_ID,
        0,
        { tidy: false, automate: true, rush: false },
        { kind: "typed", total: 10 },
        NOW
      )
    ).state;
    expect(
      planDebtSprint(
        auto,
        DEBT_ID,
        0,
        { tidy: false, automate: true, rush: false },
        { kind: "seeded" },
        NOW
      )
    ).toEqual({ ok: false, reason: ALREADY_AUTOMATED });
    const back = ok(planDebtUndo(one.state, DEBT_ID, 1, 1, NOW)).state;
    expect(debtOf(back).play.teams[1].played).toEqual([]);
    expect(planDebtUndo(one.state, DEBT_ID, 1, 2, NOW)).toEqual({
      ok: false,
      reason: DEBT_UNDO_GONE,
    });
  });
});

describe("what the board and dice games show", () => {
  const playedFb = () => {
    let s = playOut(startFb(stateOf(fbRun()), 5));
    s = playOut(startFb(s, 5, { doing: 2, checking: 1 }));
    return fbOf(s);
  };
  const playedDebt = () => {
    let s = stateOf(debtRun());
    for (let i = 0; i < 3; i++)
      s = ok(
        planDebtSprint(
          s,
          DEBT_ID,
          0,
          { tidy: i === 1, automate: false, rush: false },
          { kind: "seeded" },
          NOW
        )
      ).state;
    s = ok(
      planDebtSprint(
        s,
        DEBT_ID,
        1,
        { tidy: false, automate: false, rush: true },
        { kind: "typed", total: 15 },
        NOW
      )
    ).state;
    return debtOf(s);
  };

  it("says what changed", () => {
    expect(runTakeaway(playedFb())).toMatch(/^Round \d \(.*\) (took about|still had)/);
    expect(runTakeaway(playedDebt())).toMatch(
      /^Crimson delivered the most: \d+ over 3 sprints; never investing would have delivered \d+\.$/
    );
    expect(runTakeaway(fbRun() as RunOf<"featureban">)).toBe("");
  });

  it("charts a round's flow by day and a team's value beside never investing", () => {
    const fb = playedFb();
    const flow = fbFlowChart(fb.play.rounds[0])!;
    expect(flow.series.map((s) => s.label)).toEqual(["Done", "Checking", "Doing"]);
    expect(chartTable(flow).rows).toHaveLength(6);
    expect(chartTable(flow).rows[0][0]).toBe("Day 0");
    expect(
      fbFlowChart({ ...fb.play.rounds[0], day: 0, counts: [fb.play.rounds[0].counts[0]] })
    ).toBeNull();
    const debt = playedDebt();
    const chart = debtChart(debt, 0)!;
    expect(chart.series.map((s) => s.label)).toEqual([
      "Value this sprint",
      "Value so far",
      "Never invests, so far",
      "Debt after the sprint",
    ]);
    expect(chart.rows).toHaveLength(3);
    expect(chart.rows[2].values.total).toBe(
      debt.play.teams[0].played.reduce((t, s) => t + s.value, 0)
    );
    expect(debtChart(debt, 1)!.series[2].label).toBe("Never invests, so far (expected)");
    expect(debtChart(debtRun() as RunOf<"dice-of-debt">, 0)).toBeNull();
  });

  it("writes Markdown with each round's results and each team's totals", () => {
    const md = runMarkdown(playedFb());
    expect(md).toContain(
      "| Round | Limits | Days played | Cards finished | Average WIP | Lead time (Little's Law), days | Unfinished | Their mean age, days | Median cycle, finished cards only |"
    );
    expect(md).toMatch(/\| 2 \| limits 2 and 1 \| 5 of 5 \|/);
    expect(md).toContain("## What changed");
    const dm = runMarkdown(playedDebt());
    expect(dm).toContain("10 sprints a team.");
    expect(dm).toMatch(/\| Crimson \| 3 \| \d+ \| \d+ \| \d+ \| 1 \| – \| 0 \|/);
    expect(dm).toMatch(/\| Azure \| 1 \| 15 \| 17\.5 \(expected\) \| 3 \| 0 \| – \| 1 \|/);
  });

  it("sends the AI numbers by round or by team number, never a player's or team's name", () => {
    const fb = debriefInputFor(playedFb())!;
    expect(fb.game).toBe("featureban");
    expect(fb.rounds.map((r) => r.label)).toEqual([
      "Round 1: no limits",
      "Round 2: limits 2 and 1",
    ]);
    expect(fb.rounds[1].numbers.map((n) => n.key)).toEqual(
      expect.arrayContaining(["throughput", "avg_wip", "unfinished", "unfinished_age"])
    );
    expect(JSON.stringify(fb)).not.toMatch(/Zebedee|Quentin|Ottoline/);
    const debt = debriefInputFor(playedDebt())!;
    expect(debt.rounds.map((r) => r.label)).toEqual(["Team 1", "Team 2"]);
    // Team 1 rolled on the page, so its never-invests line is a real one and goes.
    const team1 = playedDebt().play.teams[0];
    expect(debt.rounds[0].numbers).toContainEqual({
      key: "baseline_value",
      value: baselineFor(team1).total,
    });
    // Team 2 typed its total, so the line is only expected (3.5 a die): it never goes.
    expect(debt.rounds[1].numbers).toEqual([
      { key: "total_value", value: 15 },
      { key: "final_debt", value: 3 },
      { key: "tidy_count", value: 0 },
      { key: "rush_count", value: 1 },
    ]);
    expect(JSON.stringify(debt)).not.toMatch(/Crimson|Azure/);
    expect(debriefInputFor(debtRun())).toBeNull();
  });

  it("never lets the debrief claim an expected never-invests line as a result", () => {
    const typed = ok(
      planDebtSprint(
        stateOf(debtRun()),
        DEBT_ID,
        0,
        { tidy: true, automate: false, rush: false },
        { kind: "typed", total: 20 },
        NOW
      )
    ).state;
    const input = debriefInputFor(debtOf(typed))!;
    expect(input.rounds[0].numbers.map((n) => n.key)).not.toContain("baseline_value");
    const out = fallbackFlowDebrief(input);
    expect(out.takeaway).not.toMatch(/never investing would have delivered/);
    expect(out.questions.join(" ")).not.toMatch(/without investing/);
  });
});
