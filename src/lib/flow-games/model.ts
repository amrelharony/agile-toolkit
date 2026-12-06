/**
 * Flow Games' planners: every change to the stored games as a pure step
 * from one clean state to the next, or the reason it can't happen. The page
 * and Amr's verbs (in the browser and over MCP) run the same planners, so
 * they refuse the same writes: a game that isn't built yet, a 13th game of
 * the team's own, an example or finished game, a full list, and anything
 * too big for a synced row (`flowGamesFits`).
 *
 * Also the numbers each game shows: its chart's rows (the same rows feed
 * the chart and its table), its takeaway, and the AI debrief's input,
 * built from numbers only, never a player's or a team's name.
 *
 * Pure: no store, no React, no "use client" module.
 */

import { nanoid } from "nanoid";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { isExampleId } from "@/lib/utils/example-id";
import type { HandoffLink } from "@/lib/stores/workspace-types";
import {
  FLOW_GAMES_AI,
  type FlowDebriefInput,
  type FlowMetricKey,
} from "@/lib/ai/tasks/flow-games.lite";
import { ballTakeaway, type BallRoundValues } from "./ball-point";
import {
  DEBT_SPRINTS_RANGE,
  NO_TEAM,
  baselineFor,
  debtTakeaway,
  playSprint,
  type DebtChoice,
  type DebtRoll,
} from "./dice-of-debt";
import { dotRoundLabel, dotsTakeaway, type DotRoundValues } from "./dots";
import {
  FB_DAYS_RANGE,
  FB_FLIPS,
  FB_NO_ROUND,
  FB_ROUND_DONE,
  FB_ROUND_PLAYING,
  changeCard,
  fbRoundLabel,
  fbTakeaway,
  newRound,
  playDay,
  roundComplete,
  roundMetrics,
  type FbChange,
  type Flip,
} from "./featureban";
import { FLOW_GAMES_BUILT, FLOW_GAME_NAMES, isFlowGameBuilt, type FlowGameId } from "./games";
import { pennyResults, pennyTakeaway, type PennySettings } from "./penny";
import {
  DEBT_DEFAULT_SPRINTS,
  DEFAULT_PLAYERS,
  FLOW_GAMES_LIMITS,
  PENNY_DEFAULTS,
  cleanBatches,
  cleanNames,
  flowGamesFits,
  lineOf,
  ownRuns,
  playerRange,
  readBallLive,
  seatsFor,
  wholeIn,
  type BallLive,
  type DebriefLine,
  type DebtSprint,
  type FbRound,
  type FlowGameRun,
  type FlowGamesState,
  type PennyPlay,
  type PennyReal,
  type RunOf,
} from "./state";

export const RUN_ID_PREFIX = "fg_";
export const DEBRIEF_ID_PREFIX = "fd_";
export const newRunId = () => `${RUN_ID_PREFIX}${nanoid(8)}`;
export const newDebriefId = () => `${DEBRIEF_ID_PREFIX}${nanoid(8)}`;
/** A seed for the seeded games (the coin flips and dice). */
export const newSeed = () => Math.floor(Math.random() * 2_147_483_647);

/* ── Refusals (the page and Amr say the same) ────────────────────────── */

export const TOO_BIG = "This game is too big to save. Remove an older game first.";
export const RUNS_FULL = `${FLOW_GAMES_LIMITS.ownRuns} games are saved. Remove one to start another.`;
export const TEAMS_FULL = `A debt dice game has at most ${FLOW_GAMES_LIMITS.teams} teams.`;
/** "That game isn't ready yet. Choose Penny game, Dot game or Ball pass." (the games built) */
export const NOT_BUILT = `That game isn't ready yet. Choose ${FLOW_GAMES_BUILT.map(
  (g) => FLOW_GAME_NAMES[g]
)
  .join(", ")
  .replace(/, ([^,]*)$/, " or $1")}.`;
export const NO_RUN = "That game isn't saved here any more.";
export const EXAMPLE_RUN = "Example games can't be changed. Start a game of your own to play.";
export const FINISHED_RUN = "This game is finished. Press Play again to play it once more.";
export const NO_ROUND = "Play or simulate a round first.";
export const DEBRIEF_FULL = `This game keeps ${FLOW_GAMES_LIMITS.debrief} debrief lines. Remove one to add another.`;
export const DEBRIEF_THERE = "Those lines are already in the debrief.";
export const EXAMPLE_NOT_SENT = "Example games can't be sent.";

/** "That game is a Dot game: record a round with its rule and counts." */
export function wrongGame(run: FlowGameRun): string {
  if (run.game === "featureban" || run.game === "dice-of-debt")
    return `${FLOW_GAME_NAMES[run.game]} is played on the page.`;
  const what =
    run.game === "penny"
      ? "a batch size and its times"
      : run.game === "dots"
        ? "its rule and counts"
        : "its estimate, the balls passed, the drops or the change";
  return `That game is a ${FLOW_GAME_NAMES[run.game]}: record a round with ${what}.`;
}

/**
 * "This game has its 10 rounds. Finish it to debrief, then Play again to
 * play once more." Play again shows only on a finished game.
 */
export const roundsFull = (n: number) =>
  `This game has its ${n} rounds. Finish it to debrief, then Play again to play once more.`;

export type Plan<T extends object = object> =
  | ({ ok: true; state: FlowGamesState } & T)
  | { ok: false; reason: string };

/** `state` with the run replaced, unless it is too big to save. */
function withRun<T extends object>(
  state: FlowGamesState,
  run: FlowGameRun,
  extra: T
): Plan<T & { run: FlowGameRun }> {
  const next = { ...state, runs: state.runs.map((r) => (r.id === run.id ? run : r)) };
  return flowGamesFits(next)
    ? { ok: true, state: next, run, ...extra }
    : { ok: false, reason: TOO_BIG };
}

/** The run to change, or why it can't be: gone, an example or finished. */
function writable(
  state: FlowGamesState,
  runId: string,
  opts: { finished?: boolean } = {}
): { run: FlowGameRun } | { reason: string } {
  const run = state.runs.find((r) => r.id === runId);
  if (!run) return { reason: NO_RUN };
  if (isExampleId(run.id)) return { reason: EXAMPLE_RUN };
  if (run.finishedAt && !opts.finished) return { reason: FINISHED_RUN };
  return { run };
}

/* ── Starting ────────────────────────────────────────────────────────── */

/** Teams in a debt dice game when nobody said how many. */
export const DEBT_DEFAULT_TEAMS = 2;

/** "Penny game · 1 Dec 2026" */
export function defaultTitle(game: FlowGameId, now: string): string {
  const d = new Date(now);
  const day = Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return day ? `${FLOW_GAME_NAMES[game]} · ${day}` : FLOW_GAME_NAMES[game];
}

/**
 * A new game's default title, numbered when a saved game already has it
 * ("Penny game · 1 Dec 2026 (2)"), so a game played again the same day
 * reads apart from the first in the list and in its buttons' names.
 */
export function freshTitle(state: FlowGamesState, game: FlowGameId, now: string): string {
  const base = defaultTitle(game, now);
  const taken = new Set(state.runs.map((r) => r.title));
  if (!taken.has(base)) return base;
  for (let k = 2; k <= FLOW_GAMES_LIMITS.runs + 1; k++) {
    const title = `${base} (${k})`;
    if (!taken.has(title)) return title;
  }
  return base;
}

/** A new game's play: its default settings, or a finished game's to play again. */
function freshPlay(
  game: FlowGameId,
  seats: number,
  seed: number,
  from?: FlowGameRun
): FlowGameRun["play"] {
  switch (game) {
    case "penny": {
      const old = from?.game === "penny" ? from.play : null;
      const coins = old?.coins ?? PENNY_DEFAULTS.coins;
      return {
        coins,
        flipSeconds: Array.from(
          { length: seats },
          (_, i) => old?.flipSeconds[i] ?? PENNY_DEFAULTS.flipSeconds
        ),
        batches: old?.batches ?? cleanBatches(PENNY_DEFAULTS.batches, coins),
        real: [],
        simulated: false,
      } satisfies PennyPlay;
    }
    case "dots":
    case "ball-point":
      return { rounds: [] };
    case "featureban":
      return { seed, rounds: [] };
    case "dice-of-debt":
      return {
        seed,
        sprints: from?.game === "dice-of-debt" ? from.play.sprints : DEBT_DEFAULT_SPRINTS,
        teams: Array.from({ length: seats }, () => ({ played: [] })),
      };
  }
}

export interface StartInput {
  game: FlowGameId;
  title?: string;
  /** Names typed or picked; the rest of the seats read "Player 3"… */
  players?: readonly string[];
  /** How many stations or players; absent: the names given, or 4. */
  count?: number;
  /** A game played again: its players and settings. */
  from?: FlowGameRun;
}

/**
 * A new game, open on the page: refused for a game not built yet, at 12 of
 * the team's own games, and when it wouldn't fit.
 */
export function planStartRun(
  state: FlowGamesState,
  input: StartInput,
  ids: { id: string; now: string; seed?: number }
): Plan<{ run: FlowGameRun }> {
  const { game } = input;
  if (!isFlowGameBuilt(game)) return { ok: false, reason: NOT_BUILT };
  if (ownRuns(state).length >= FLOW_GAMES_LIMITS.ownRuns) return { ok: false, reason: RUNS_FULL };
  const names = cleanNames(input.players ?? input.from?.players ?? []);
  // Without a count: the names given, when there are enough; else 4 seats (2 teams for debt dice).
  const [fewest] = playerRange(game);
  const count =
    input.count ??
    (names.length > 0 && names.length >= fewest
      ? names.length
      : game === "dice-of-debt"
        ? DEBT_DEFAULT_TEAMS
        : DEFAULT_PLAYERS);
  const players = seatsFor(game, names, count);
  const run = {
    id: ids.id,
    game,
    title: lineOf(input.title ?? "", FLOW_GAMES_LIMITS.title) || freshTitle(state, game, ids.now),
    players,
    createdAt: ids.now,
    updatedAt: ids.now,
    play: freshPlay(game, players.length, ids.seed ?? 1, input.from),
  } as FlowGameRun;
  const next = { runs: [run, ...state.runs], activeRunId: run.id };
  return flowGamesFits(next) ? { ok: true, state: next, run } : { ok: false, reason: TOO_BIG };
}

/** The game shown on the page (null: none). Examples open too; nothing else changes. */
export function planOpenRun(state: FlowGamesState, runId: string | null): Plan {
  if (runId !== null && !state.runs.some((r) => r.id === runId))
    return { ok: false, reason: NO_RUN };
  return { ok: true, state: { ...state, activeRunId: runId } };
}

/* ── Rounds ──────────────────────────────────────────────────────────── */

export type RoundInput =
  | { game: "penny"; real: PennyReal }
  | { game: "dots"; round: DotRoundValues }
  | { game: "ball-point"; round: BallRoundValues; n?: number };

/**
 * Record a round on a game that is still open: a penny game's real round
 * for one batch size (replacing an earlier one), a dot game's next round,
 * or a ball pass round (with `n`, an update of that round's numbers as its
 * steps go by). Values come checked (`validatePennyReal`,
 * `validateDotRound`, `validateBallRound`). `round` is the round's number.
 */
export function planRecordRound(
  state: FlowGamesState,
  runId: string,
  input: RoundInput,
  now: string
): Plan<{ run: FlowGameRun; round: number }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== input.game) return { ok: false, reason: wrongGame(run) };
  if (run.game === "penny" && input.game === "penny") {
    if (!run.play.batches.includes(input.real.batch))
      return { ok: false, reason: `Batches of ${input.real.batch} aren't in this game.` };
    const real = [...run.play.real.filter((r) => r.batch !== input.real.batch), input.real];
    const next: RunOf<"penny"> = {
      ...run,
      updatedAt: now,
      play: {
        ...run.play,
        real: run.play.batches.flatMap((b) => real.filter((r) => r.batch === b)),
      },
    };
    return withRun(state, next, { round: run.play.batches.indexOf(input.real.batch) + 1 });
  }
  if (run.game === "dots" && input.game === "dots") {
    if (run.play.rounds.length >= FLOW_GAMES_LIMITS.dotRounds)
      return { ok: false, reason: roundsFull(FLOW_GAMES_LIMITS.dotRounds) };
    const n = run.play.rounds.length + 1;
    const next: RunOf<"dots"> = {
      ...run,
      updatedAt: now,
      play: { rounds: [...run.play.rounds, { ...input.round, n }] },
    };
    return withRun(state, next, { round: n });
  }
  if (run.game === "ball-point" && input.game === "ball-point") {
    const rounds = run.play.rounds;
    const at = input.n !== undefined ? rounds.findIndex((r) => r.n === input.n) : -1;
    if (at < 0 && rounds.length >= FLOW_GAMES_LIMITS.ballRounds)
      return { ok: false, reason: roundsFull(FLOW_GAMES_LIMITS.ballRounds) };
    const n = at >= 0 ? rounds[at].n : rounds.length + 1;
    const merged = at >= 0 ? { ...rounds[at], ...input.round, n } : { ...input.round, n };
    const next: RunOf<"ball-point"> = {
      ...run,
      updatedAt: now,
      play: {
        // The round on the step timer stays marked (the reader drops a mark that no longer fits).
        ...run.play,
        rounds: at >= 0 ? rounds.map((r, i) => (i === at ? merged : r)) : [...rounds, merged],
      },
    };
    return withRun(state, next, { round: n });
  }
  return { ok: false, reason: wrongGame(run) };
}

export const BALL_LIVE_GONE = "That round can't be picked up any more. Start the next round.";

/**
 * Mark the ball pass round on the step timer and its step (null: the
 * round ended), so the page can pick it up again after it unmounts: a
 * close, another game, another tool or a reload. Only the last round or
 * the one after it can be marked.
 */
export function planBallLive(
  state: FlowGamesState,
  runId: string,
  live: BallLive | null,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "ball-point") return { ok: false, reason: wrongGame(run) };
  const { rounds } = run.play;
  if (live === null) {
    if (!run.play.live) return { ok: true, state, run };
    return withRun(state, { ...run, updatedAt: now, play: { rounds } }, {});
  }
  const mark = readBallLive(live, rounds, false);
  if (!mark) return { ok: false, reason: BALL_LIVE_GONE };
  if (run.play.live?.n === mark.n && run.play.live.step === mark.step)
    return { ok: true, state, run };
  return withRun(state, { ...run, updatedAt: now, play: { rounds, live: mark } }, {});
}

/** A penny game's settings: coins, batch sizes and each station's flip time. */
export function planPennySettings(
  state: FlowGamesState,
  runId: string,
  settings: PennySettings,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "penny") return { ok: false, reason: wrongGame(run) };
  if (settings.flipSeconds.length !== run.players.length)
    return {
      ok: false,
      reason: `Give a flip time for each of the ${run.players.length} stations.`,
    };
  const batches = cleanBatches(settings.batches, settings.coins);
  const next: RunOf<"penny"> = {
    ...run,
    updatedAt: now,
    play: {
      ...run.play,
      coins: settings.coins,
      flipSeconds: settings.flipSeconds,
      batches,
      // A real round counts only while its batch size is compared, with the same coins.
      real:
        settings.coins === run.play.coins
          ? run.play.real.filter((r) => batches.includes(r.batch))
          : [],
    },
  };
  return withRun(state, next, {});
}

/**
 * The real rounds a settings change would clear: all of them when the
 * coins change, else those of the batch sizes taken off.
 */
export function pennyRoundsCleared(play: PennyPlay, settings: PennySettings): PennyReal[] {
  if (settings.coins !== play.coins) return [...play.real];
  const batches = cleanBatches(settings.batches, settings.coins);
  return play.real.filter((r) => !batches.includes(r.batch));
}

/**
 * A penny game's play put back as it was before a settings save (its
 * Undo): the old settings and the real rounds the save cleared.
 */
export function planRestorePennyPlay(
  state: FlowGamesState,
  runId: string,
  play: PennyPlay,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "penny") return { ok: false, reason: wrongGame(run) };
  if (play.flipSeconds.length !== run.players.length)
    return {
      ok: false,
      reason: `Give a flip time for each of the ${run.players.length} stations.`,
    };
  return withRun(state, { ...run, updatedAt: now, play }, {});
}

/** The penny game's simulation was shown: it counts as a round. */
export function planPennySimulated(
  state: FlowGamesState,
  runId: string,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "penny") return { ok: false, reason: wrongGame(run) };
  if (run.play.simulated) return { ok: true, state, run };
  return withRun(state, { ...run, updatedAt: now, play: { ...run.play, simulated: true } }, {});
}

/* ── The coin-flip kanban game ───────────────────────────────────────── */

export interface FbRoundSettings {
  /** 3–15. */
  days: number;
  /** 0 is no limit; each 0–20. */
  limits: { doing: number; checking: number };
  /** Carry the last round's cards in progress on ("Carry on"), or start from an empty board. */
  carry: boolean;
}

/** The latest round of a coin-flip kanban game, or null before the first. */
export const latestFbRound = (run: RunOf<"featureban">): FbRound | null =>
  run.play.rounds[run.play.rounds.length - 1] ?? null;

/** A round's settings checked: the days and each limit in range, or why not. */
export function fbSettingsProblem(s: Pick<FbRoundSettings, "days" | "limits">): string | null {
  const [lo, hi] = FB_DAYS_RANGE;
  if (wholeIn(s.days, lo, hi) === undefined) return `A round has ${lo} to ${hi} days.`;
  const max = FLOW_GAMES_LIMITS.wipLimit;
  if (
    wholeIn(s.limits.doing, 0, max) === undefined ||
    wholeIn(s.limits.checking, 0, max) === undefined
  )
    return `Each limit is a whole number from 0 (no limit) to ${max}.`;
  return null;
}

/**
 * The next round of a coin-flip kanban game, once the last one has had all
 * its days: on the last round's board ("Carry on": its cards in progress)
 * or an empty one ("Start fresh"). Only the new round keeps its cards; the
 * finished rounds keep the counts their results need. At most 3 rounds.
 */
export function planFbRound(
  state: FlowGamesState,
  runId: string,
  settings: FbRoundSettings,
  now: string
): Plan<{ run: FlowGameRun; round: number }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "featureban") return { ok: false, reason: wrongGame(run) };
  const problem = fbSettingsProblem(settings);
  if (problem) return { ok: false, reason: problem };
  const rounds = run.play.rounds;
  const last = latestFbRound(run);
  if (last && !roundComplete(last)) return { ok: false, reason: FB_ROUND_PLAYING };
  if (rounds.length >= FLOW_GAMES_LIMITS.fbRounds)
    return { ok: false, reason: roundsFull(FLOW_GAMES_LIMITS.fbRounds) };
  const n = rounds.length + 1;
  const round = newRound(n, {
    days: settings.days,
    limits: settings.limits,
    carry: settings.carry && last ? (last.cards ?? []) : null,
  });
  const kept = rounds.map((r) => {
    const rest = { ...r };
    delete rest.cards;
    return rest;
  });
  const next: RunOf<"featureban"> = {
    ...run,
    updatedAt: now,
    play: { ...run.play, rounds: [...kept, round] },
  };
  return withRun(state, next, { round: n });
}

/**
 * Play the latest round's next day with a flip for every player (in seat
 * order): the moves the flips give, the round's figures after them, and a
 * line for each player. `before` is the round as it was, for Undo day.
 */
export function planFbDay(
  state: FlowGamesState,
  runId: string,
  flips: readonly Flip[],
  now: string
): Plan<{ run: FlowGameRun; before: FbRound; after: FbRound; lines: string[] }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "featureban") return { ok: false, reason: wrongGame(run) };
  const before = latestFbRound(run);
  if (!before) return { ok: false, reason: FB_NO_ROUND };
  if (roundComplete(before)) return { ok: false, reason: FB_ROUND_DONE };
  if (flips.length !== run.players.length || flips.some((f) => f !== "heads" && f !== "tails"))
    return { ok: false, reason: FB_FLIPS };
  const { round: after, lines } = playDay(before, flips, run.players);
  const next: RunOf<"featureban"> = {
    ...run,
    updatedAt: now,
    play: { ...run.play, rounds: [...run.play.rounds.slice(0, -1), after] },
  };
  return withRun(state, next, { before, after, lines });
}

export const FB_UNDO_GONE = "That day can't be undone any more.";

/**
 * Undo day: the latest round put back as it was before its last day,
 * while that day is still the last one played.
 */
export function planFbUndoDay(
  state: FlowGamesState,
  runId: string,
  before: FbRound,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "featureban") return { ok: false, reason: wrongGame(run) };
  const latest = latestFbRound(run);
  if (!latest || latest.n !== before.n || latest.day !== before.day + 1)
    return { ok: false, reason: FB_UNDO_GONE };
  const next: RunOf<"featureban"> = {
    ...run,
    updatedAt: now,
    play: { ...run.play, rounds: [...run.play.rounds.slice(0, -1), before] },
  };
  return withRun(state, next, {});
}

/** A card on the latest round's board moved, blocked or unblocked by hand (the Change menu). */
export function planFbChange(
  state: FlowGamesState,
  runId: string,
  cardId: string,
  change: FbChange,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "featureban") return { ok: false, reason: wrongGame(run) };
  const latest = latestFbRound(run);
  if (!latest) return { ok: false, reason: FB_NO_ROUND };
  const r = changeCard(latest, cardId, change);
  if (!r.ok) return r;
  const next: RunOf<"featureban"> = {
    ...run,
    updatedAt: now,
    play: { ...run.play, rounds: [...run.play.rounds.slice(0, -1), r.round] },
  };
  return withRun(state, next, {});
}

/* ── The debt dice game ──────────────────────────────────────────────── */

/** How many sprints a debt dice game has (6–12): only up to the sprints a team has played. */
export function planDebtSprints(
  state: FlowGamesState,
  runId: string,
  sprints: number,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "dice-of-debt") return { ok: false, reason: wrongGame(run) };
  const [lo, hi] = DEBT_SPRINTS_RANGE;
  if (wholeIn(sprints, lo, hi) === undefined)
    return { ok: false, reason: `A game has ${lo} to ${hi} sprints.` };
  const most = Math.max(0, ...run.play.teams.map((t) => t.played.length));
  if (sprints < most) return { ok: false, reason: `A team has played ${most} sprints already.` };
  if (sprints === run.play.sprints) return { ok: true, state, run };
  return withRun(state, { ...run, updatedAt: now, play: { ...run.play, sprints } }, {});
}

/**
 * A team's next sprint: its choices, then the page's roll from the run's
 * seed or the total the team typed. Refused with the page's words when a
 * choice breaks a rule, the total is out of range or the team has played
 * all its sprints.
 */
export function planDebtSprint(
  state: FlowGamesState,
  runId: string,
  team: number,
  choice: DebtChoice,
  roll: { kind: "seeded" } | { kind: "typed"; total: number },
  now: string
): Plan<{ run: FlowGameRun; sprint: DebtSprint }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "dice-of-debt") return { ok: false, reason: wrongGame(run) };
  const t = run.play.teams[team];
  if (!t) return { ok: false, reason: NO_TEAM };
  const how: DebtRoll = roll.kind === "seeded" ? { kind: "seeded", seed: run.play.seed } : roll;
  const r = playSprint(t, run.play.sprints, choice, how);
  if (!r.ok) return r;
  const teams = run.play.teams.map((x, i) =>
    i === team ? { played: [...x.played, r.sprint] } : x
  );
  return withRun(
    state,
    { ...run, updatedAt: now, play: { ...run.play, teams } },
    { sprint: r.sprint }
  );
}

export const DEBT_UNDO_GONE = "That sprint can't be undone any more.";

/** A team's last sprint taken back (its Undo), while it is still the last. */
export function planDebtUndo(
  state: FlowGamesState,
  runId: string,
  team: number,
  n: number,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  if (run.game !== "dice-of-debt") return { ok: false, reason: wrongGame(run) };
  const t = run.play.teams[team];
  if (!t) return { ok: false, reason: NO_TEAM };
  if (t.played[t.played.length - 1]?.n !== n) return { ok: false, reason: DEBT_UNDO_GONE };
  const teams = run.play.teams.map((x, i) => (i === team ? { played: x.played.slice(0, -1) } : x));
  return withRun(state, { ...run, updatedAt: now, play: { ...run.play, teams } }, {});
}

/** Whether a game has a round to show: a simulation or a round played. */
export function hasRound(run: FlowGameRun): boolean {
  switch (run.game) {
    case "penny":
      return run.play.simulated || run.play.real.length > 0;
    case "dots":
    case "ball-point":
      return run.play.rounds.length > 0;
    case "featureban":
      return run.play.rounds.some((r) => r.day > 0);
    case "dice-of-debt":
      return run.play.teams.some((t) => t.played.length > 0);
  }
}

/** How many rounds a game has: real penny rounds, rounds played, or sprints a team played. */
export function roundCount(run: FlowGameRun): number {
  switch (run.game) {
    case "penny":
      return run.play.real.length;
    case "dots":
    case "ball-point":
    case "featureban":
      return run.play.rounds.length;
    case "dice-of-debt":
      return Math.max(0, ...run.play.teams.map((t) => t.played.length));
  }
}

/* ── Finishing and removing ──────────────────────────────────────────── */

/** Finish an open game that has a round: it becomes read-only, its debrief aside. */
export function planFinishRun(
  state: FlowGamesState,
  runId: string,
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId);
  if ("reason" in w) return { ok: false, reason: w.reason };
  if (!hasRound(w.run)) return { ok: false, reason: NO_ROUND };
  // A ball pass round left on the step timer ends with the game.
  const run: FlowGameRun =
    w.run.game === "ball-point" && w.run.play.live
      ? { ...w.run, play: { rounds: w.run.play.rounds } }
      : w.run;
  return withRun(state, { ...run, finishedAt: now, updatedAt: now }, {});
}

/** Remove one of the team's games (Clear example removes the examples). */
export function planRemoveRun(state: FlowGamesState, runId: string): Plan<{ run: FlowGameRun }> {
  const run = state.runs.find((r) => r.id === runId);
  if (!run) return { ok: false, reason: NO_RUN };
  if (isExampleId(run.id)) return { ok: false, reason: EXAMPLE_RUN };
  return {
    ok: true,
    run,
    state: {
      runs: state.runs.filter((r) => r.id !== runId),
      activeRunId: state.activeRunId === runId ? null : state.activeRunId,
    },
  };
}

/** A removed game back where it was (Undo), unless that is now too many or too big. */
export function planRestoreRun(
  state: FlowGamesState,
  run: FlowGameRun,
  index: number
): Plan<{ run: FlowGameRun }> {
  if (state.runs.some((r) => r.id === run.id)) return { ok: true, state, run };
  if (!isExampleId(run.id) && ownRuns(state).length >= FLOW_GAMES_LIMITS.ownRuns)
    return { ok: false, reason: RUNS_FULL };
  const runs = [...state.runs];
  runs.splice(Math.min(index, runs.length), 0, run);
  const next = { ...state, runs };
  return flowGamesFits(next) ? { ok: true, state: next, run } : { ok: false, reason: TOO_BIG };
}

/** The example games in, replacing any example there, the first one open. */
export function planAddExamples(state: FlowGamesState, examples: readonly FlowGameRun[]): Plan {
  const next = {
    runs: [...state.runs.filter((r) => !isExampleId(r.id)), ...examples],
    activeRunId: examples[0]?.id ?? state.activeRunId,
  };
  return flowGamesFits(next) ? { ok: true, state: next } : { ok: false, reason: TOO_BIG };
}

/** The example games out; the team's own stay. */
export function planClearExamples(state: FlowGamesState): Plan<{ removed: FlowGameRun[] }> {
  const removed = state.runs.filter((r) => isExampleId(r.id));
  return {
    ok: true,
    removed,
    state: {
      runs: state.runs.filter((r) => !isExampleId(r.id)),
      activeRunId: state.activeRunId && isExampleId(state.activeRunId) ? null : state.activeRunId,
    },
  };
}

/* ── Debrief ─────────────────────────────────────────────────────────── */

const lineKey = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Debrief lines kept on a game (finished or not), with the ids `makeId`
 * gives: lines already there are skipped, and lines past the 8 are left
 * out, their indexes in `texts` listed in `full` so the page can keep
 * them on offer and say why. Refused when none could be added.
 */
export function planAddDebrief(
  state: FlowGamesState,
  runId: string,
  texts: readonly string[],
  makeId: () => string,
  now: string
): Plan<{ run: FlowGameRun; added: DebriefLine[]; skipped: number; full: number[] }> {
  const w = writable(state, runId, { finished: true });
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  const lines = [...(run.debrief ?? [])];
  const keys = new Set(lines.map((l) => lineKey(l.text)));
  const added: DebriefLine[] = [];
  const full: number[] = [];
  for (let index = 0; index < texts.length; index++) {
    const text = lineOf(texts[index], FLOW_GAMES_LIMITS.debriefChars);
    if (!text || keys.has(lineKey(text))) continue;
    if (lines.length >= FLOW_GAMES_LIMITS.debrief) {
      full.push(index);
      continue;
    }
    keys.add(lineKey(text));
    const line = { id: makeId(), text };
    lines.push(line);
    added.push(line);
  }
  if (added.length === 0)
    return { ok: false, reason: full.length > 0 ? DEBRIEF_FULL : DEBRIEF_THERE };
  return withRun(
    state,
    { ...run, debrief: lines, updatedAt: now },
    {
      added,
      skipped: texts.length - added.length,
      full,
    }
  );
}

/** Debrief lines out of a game (a delete, or Undo of an accept). */
export function planRemoveDebrief(
  state: FlowGamesState,
  runId: string,
  lineIds: readonly string[],
  now: string
): Plan<{ run: FlowGameRun; removed: { line: DebriefLine; index: number }[] }> {
  const w = writable(state, runId, { finished: true });
  if ("reason" in w) return { ok: false, reason: w.reason };
  const run = w.run;
  const removed: { line: DebriefLine; index: number }[] = [];
  const kept = (run.debrief ?? []).filter((line, index) => {
    if (!lineIds.includes(line.id)) return true;
    removed.push({ line, index });
    return false;
  });
  if (removed.length === 0)
    return { ok: false, reason: "That line isn't in the debrief any more." };
  const next = { ...run, updatedAt: now } as FlowGameRun;
  if (kept.length > 0) next.debrief = kept;
  else delete next.debrief;
  return withRun(state, next, { removed });
}

/** Removed debrief lines back where they were (Undo), within the 8. */
export function planRestoreDebrief(
  state: FlowGamesState,
  runId: string,
  removed: readonly { line: DebriefLine; index: number }[],
  now: string
): Plan<{ run: FlowGameRun }> {
  const w = writable(state, runId, { finished: true });
  if ("reason" in w) return { ok: false, reason: w.reason };
  const lines = [...(w.run.debrief ?? [])];
  for (const { line, index } of [...removed].sort((a, b) => a.index - b.index)) {
    if (lines.some((l) => l.id === line.id)) continue;
    if (lines.length >= FLOW_GAMES_LIMITS.debrief) return { ok: false, reason: DEBRIEF_FULL };
    lines.splice(Math.min(index, lines.length), 0, line);
  }
  return withRun(state, { ...w.run, debrief: lines, updatedAt: now }, {});
}

/** A debrief line's links changed: a send, or its Undo. */
export function planDebriefLinks(
  state: FlowGamesState,
  runId: string,
  lineId: string,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[],
  now: string
): Plan<{ run: FlowGameRun; before?: HandoffLink[]; after?: HandoffLink[] }> {
  const w = writable(state, runId, { finished: true });
  if ("reason" in w) return { ok: false, reason: w.reason };
  const line = (w.run.debrief ?? []).find((l) => l.id === lineId);
  if (!line) return { ok: false, reason: "That line isn't in the debrief any more." };
  const after = update(line.sentTo);
  const debrief = (w.run.debrief ?? []).map((l) => {
    if (l.id !== lineId) return l;
    const rest: DebriefLine = { id: l.id, text: l.text };
    return after.length > 0 ? { ...rest, sentTo: after } : rest;
  });
  return withRun(
    state,
    { ...w.run, debrief, updatedAt: now },
    {
      before: line.sentTo,
      after,
    }
  );
}

/* ── What a game shows ───────────────────────────────────────────────── */

/** What changed, in a sentence, once a game has rounds to compare ("" before). */
export function runTakeaway(run: FlowGameRun): string {
  switch (run.game) {
    case "penny":
      return run.play.simulated || run.play.real.length > 0
        ? pennyTakeaway(pennyResults(run.play))
        : "";
    case "dots":
      return dotsTakeaway(run.play.rounds);
    case "ball-point":
      return ballTakeaway(run.play.rounds);
    case "featureban":
      return fbTakeaway(run.play.rounds);
    case "dice-of-debt":
      return debtTakeaway(
        run.play.teams.map((team, i) => ({ name: run.players[i] ?? `Team ${i + 1}`, team }))
      );
  }
}

/** A game's chart: the series, and one row per batch size or round. */
export interface RunChart {
  /** The chart's heading. */
  title: string;
  /** What each row is ("Batch size", "Round"). */
  category: string;
  series: { key: string; label: string }[];
  rows: { label: string; values: Record<string, number | null> }[];
  /** The unit every value is in ("s", "notes", "balls"). */
  unit: string;
}

/** The rows the chart and its table share; null before there is anything to draw. */
export function runChartData(run: FlowGameRun): RunChart | null {
  switch (run.game) {
    case "penny": {
      if (!hasRound(run)) return null;
      const results = pennyResults(run.play);
      const real = results.some((r) => r.real);
      return {
        title: "Seconds to the first coins out and to all done, by batch size",
        category: "Batch size",
        unit: "s",
        series: [
          { key: "first", label: real ? "First coins out (simulated)" : "First coins out" },
          { key: "all", label: real ? "All done (simulated)" : "All done" },
          ...(real
            ? [
                { key: "realFirst", label: "First coins out (yours)" },
                { key: "realAll", label: "All done (yours)" },
              ]
            : []),
        ],
        rows: results.map((r) => ({
          label: `Batches of ${r.batch}`,
          values: {
            first: r.firstOutSeconds,
            all: r.allDoneSeconds,
            ...(real
              ? {
                  realFirst: r.real?.firstOutSeconds ?? null,
                  realAll: r.real?.allDoneSeconds ?? null,
                }
              : {}),
          },
        })),
      };
    }
    case "dots":
      return run.play.rounds.length === 0
        ? null
        : {
            title: "Notes by round",
            category: "Round",
            unit: "notes",
            series: [
              { key: "done", label: "Done" },
              { key: "inProgress", label: "In progress" },
              { key: "rejected", label: "Rejected" },
            ],
            rows: run.play.rounds.map((r) => ({
              label: dotRoundLabel(r),
              values: { done: r.done, inProgress: r.inProgress, rejected: r.rejected },
            })),
          };
    case "ball-point":
      return run.play.rounds.length === 0
        ? null
        : {
            title: "Balls by round: the estimate and the count",
            category: "Round",
            unit: "balls",
            series: [
              { key: "estimate", label: "Estimate" },
              { key: "actual", label: "Passed" },
            ],
            rows: run.play.rounds.map((r) => ({
              label: `Round ${r.n}`,
              values: { estimate: r.estimate ?? null, actual: r.actual ?? null },
            })),
          };
    default:
      return null;
  }
}

/** The chart's rows as a table ("View as table"). */
export function chartTable(chart: RunChart): ChartTable {
  return {
    columns: [chart.category, ...chart.series.map((s) => s.label)],
    rows: chart.rows.map((r) => [r.label, ...chart.series.map((s) => r.values[s.key] ?? NO_VALUE)]),
    caption: chart.title,
  };
}

/**
 * A coin-flip kanban round's cumulative flow: the cards in Done, Checking
 * and Doing at day 0 and the end of each day played (stacked, Done at the
 * bottom). Null before day 1.
 */
export function fbFlowChart(round: FbRound): RunChart | null {
  if (round.day === 0 || round.counts.length < 2) return null;
  return {
    title: `Cards by day, round ${round.n}`,
    category: "Day",
    unit: "cards",
    series: [
      { key: "done", label: "Done" },
      { key: "checking", label: "Checking" },
      { key: "doing", label: "Doing" },
    ],
    rows: round.counts.map((c, day) => ({
      label: `Day ${day}`,
      values: { done: c.done, checking: c.checking, doing: c.doing },
    })),
  };
}

/**
 * One debt dice team's sprints: the value each sprint, the value so far,
 * the never-invests line so far and the debt after each sprint. Null before
 * the team's first sprint.
 */
export function debtChart(run: RunOf<"dice-of-debt">, team: number): RunChart | null {
  const t = run.play.teams[team];
  if (!t || t.played.length === 0) return null;
  const base = baselineFor(t);
  let total = 0;
  let baseTotal = 0;
  return {
    title: `Value by sprint, ${run.players[team] ?? `Team ${team + 1}`}`,
    category: "Sprint",
    unit: "",
    series: [
      { key: "value", label: "Value this sprint" },
      { key: "total", label: "Value so far" },
      {
        key: "baseline",
        label: base.expected ? "Never invests, so far (expected)" : "Never invests, so far",
      },
      { key: "debt", label: "Debt after the sprint" },
    ],
    rows: t.played.map((s, i) => {
      total += s.value;
      baseTotal += base.sprints[i]?.value ?? 0;
      return {
        label: `Sprint ${s.n}`,
        values: {
          value: s.value,
          total,
          baseline: Math.round(baseTotal * 10) / 10,
          debt: s.debtAfter,
        },
      };
    }),
  };
}

/* ── The AI debrief's input ──────────────────────────────────────────── */

type Num = { key: FlowMetricKey; value: number };
const nums = (pairs: [FlowMetricKey, number | undefined | null][]): Num[] =>
  pairs
    .filter((p): p is [FlowMetricKey, number] => typeof p[1] === "number" && Number.isFinite(p[1]))
    .slice(0, FLOW_GAMES_AI.numbers)
    .map(([key, value]) => ({
      key,
      value: Math.max(-FLOW_GAMES_AI.value, Math.min(FLOW_GAMES_AI.value, value)),
    }));
const note = (s: string | undefined) => {
  const n = (s ?? "").replace(/\s+/g, " ").trim().slice(0, FLOW_GAMES_AI.note).trim();
  return n ? { note: n } : {};
};
const sumOf = (xs: readonly number[]) => Math.round(xs.reduce((t, x) => t + x, 0) * 10) / 10;

/**
 * What the AI debrief sends: the game and one row per batch size, round or
 * team, labelled from numbers alone ("Batches of 5", "Round 2: one at a
 * time", "Team 1"), so no player's or team's name goes. The only free text
 * is a round's note as the person typed it. Null before there is a round.
 */
export function debriefInputFor(run: FlowGameRun): FlowDebriefInput | null {
  if (!hasRound(run)) return null;
  let rounds: FlowDebriefInput["rounds"] = [];
  switch (run.game) {
    case "penny":
      rounds = pennyResults(run.play).map((r) => ({
        label: `Batches of ${r.batch}`,
        numbers: nums([
          ["first_out_s", r.firstOutSeconds],
          ["all_done_s", r.allDoneSeconds],
          ["idle_s", sumOf(r.idleSeconds)],
          ["real_first_out_s", r.real?.firstOutSeconds],
          ["real_all_done_s", r.real?.allDoneSeconds],
        ]),
      }));
      break;
    case "dots":
      rounds = run.play.rounds.map((r) => ({
        label: dotRoundLabel(r),
        numbers: nums([
          ["done", r.done],
          ["in_progress", r.inProgress],
          ["rejected", r.rejected],
          ["minutes", r.minutes],
          ["batch", r.batch],
          ["wip_limit", r.wip],
        ]),
        ...note(r.note),
      }));
      break;
    case "ball-point":
      rounds = run.play.rounds.map((r) => ({
        label: `Round ${r.n}`,
        numbers: nums([
          ["estimate", r.estimate],
          ["actual", r.actual],
          ["dropped", r.dropped],
        ]),
        ...note(r.change),
      }));
      break;
    case "featureban":
      // Rounds with a day played; their labels come from the limits alone.
      rounds = run.play.rounds
        .filter((r) => r.day > 0)
        .map((r) => {
          const m = roundMetrics(r);
          return {
            label: fbRoundLabel(r),
            numbers: nums([
              ["throughput", m.throughput],
              ["avg_wip", Math.round(m.avgWip * 10) / 10],
              ["lead_days", m.lead === null ? null : Math.round(m.lead * 10) / 10],
              ["unfinished", m.unfinished],
              ["unfinished_age", m.unfinishedAge],
              ["median_cycle", m.finishedCycle.median],
            ]),
          };
        });
      break;
    case "dice-of-debt":
      // Teams by number ("Team 1"), never by the name typed; teams yet to play are left out.
      // The never-invests line goes only when it came from the dice rolled: where the
      // team typed a total it is only expected (3.5 a die), never a result to compare.
      rounds = run.play.teams.flatMap((t, i) => {
        if (t.played.length === 0) return [];
        const base = baselineFor(t);
        return [
          {
            label: `Team ${i + 1}`,
            numbers: nums([
              ["total_value", sumOf(t.played.map((s) => s.value))],
              ["baseline_value", base.expected ? null : sumOf([base.total])],
              ["final_debt", t.played[t.played.length - 1]?.debtAfter],
              ["tidy_count", t.played.filter((s) => s.tidy).length],
              ["rush_count", t.played.filter((s) => s.rush).length],
              ["automate_sprint", t.played.find((s) => s.automate)?.n],
            ]),
          },
        ];
      });
      break;
  }
  const kept = rounds.slice(0, FLOW_GAMES_AI.rounds);
  return kept.length > 0 ? { game: run.game, rounds: kept } : null;
}
