/**
 * Flow Games — tool-local actions.
 *
 * Category: Flow & Delivery (tools plan, phase 3, P3.9)
 *
 * Agent surface: tool.flow_games.*
 * Backing store: the tool store `agile-toolkit:flow-games` (the games
 *                played and the open one), read and written through
 *                lib/flow-games/state's normaliser. On the server the store
 *                is the user's synced row, patched with
 *                serverPatchUserStateBlob (the key is on
 *                SERVER_WRITABLE_BLOB_KEYS).
 *
 *   1. list_state      — every game: its game, title, players, rounds with
 *                        their numbers, what changed, and the debrief lines
 *                        with where each still is sent.
 *   2. compare_batches — the penny game worked out for any line of
 *                        stations: when the first coins come out and when
 *                        all are done, for each batch size. Pure.
 *   3. start_run       — a new game of any of the five, open on the page.
 *   4. record_round    — a ball pass, dot game or real-coin penny round on
 *                        an open game, checked as the page checks it.
 *   5. compute_coin_flip_kanban — one coin-flip kanban round worked out from a
 *                        seed: the counts by day, the cards finished,
 *                        average WIP and the lead time. Pure.
 *   6. compute_debt    — a debt dice game for one team from a plan of
 *                        choices, against never investing. Pure.
 *
 * The writes run the planners the page runs (lib/flow-games/model), so they
 * refuse what the page refuses: a 13th game, an example or finished game,
 * a full game, a game not built yet, anything too big to save. The
 * coin-flip kanban and debt dice games are played on the page. A debrief
 * line's sentTo lists only the routes whose target is still there (in the
 * browser through the routes' own check, over MCP from the retro boards
 * and the Working Agreement). The page logs history, not these verbs.
 * Every verb is the visitor's own data, so none is kept from visitors.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  serverGetEntity,
  serverGetUserStateBlob,
  serverListEntities,
  serverPatchUserStateBlob,
} from "../server-store";
import { agreementRuleRoute } from "@/lib/handoffs/targets/agreement-rule";
import { retroActionRoute } from "@/lib/handoffs/targets/retro-action";
import type { HandoffRouteId, RetroBoard } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import { validateBallRound } from "@/lib/flow-games/ball-point";
import {
  DEBT_SPRINTS_RANGE,
  baselineFor,
  computeDebt,
  teamValue,
} from "@/lib/flow-games/dice-of-debt";
import { DOT_RULE_NAMES, dotRuleText, validateDotRound } from "@/lib/flow-games/dots";
import {
  FB_DAYS_RANGE,
  newRound,
  paceLine,
  playRound,
  roundMetrics,
} from "@/lib/flow-games/featureban";
import {
  FLOW_GAMES_BUILT,
  FLOW_GAME_IDS,
  FLOW_GAME_NAMES,
  isFlowGameBuilt,
} from "@/lib/flow-games/games";
import {
  EXAMPLE_RUN,
  FINISHED_RUN,
  NOT_BUILT,
  NO_RUN,
  TEAMS_FULL,
  TOO_BIG,
  newRunId,
  newSeed,
  planRecordRound,
  planStartRun,
  roundCount,
  runTakeaway,
  wrongGame,
  type Plan,
  type RoundInput,
} from "@/lib/flow-games/model";
import {
  pennyResults,
  pennySchedule,
  pennyTakeaway,
  validatePennyReal,
} from "@/lib/flow-games/penny";
import {
  DOT_RULES,
  FLOW_GAMES_LIMITS,
  FLOW_GAMES_STORE_KEY,
  normalizeFlowGamesState,
  ownRuns,
  seatName,
  type FlowGameRun,
  type FlowGamesState,
} from "@/lib/flow-games/state";
import { flowGamesState, hydrateFlowGames, updateFlowGames } from "@/lib/flow-games/store";

const nowIso = () => new Date().toISOString();
const KIND_RETRO = "workspace:retroBoard";

/** What every write verb's description says about an open page (BUG-S14). */
const DIRTY_TAB =
  "Over MCP it writes the user's synced data; a page open with a change not yet saved keeps its own copy.";

/** The routes a debrief line is sent on. */
const SENT_ROUTES = ["retro-action", "agreement-rule"] as const satisfies readonly HandoffRouteId[];
type SentRoute = (typeof SENT_ROUTES)[number];

type WriteResult = "ok" | "too_big" | "unchanged";

/** Where the verbs read and write: the browser's store, or the user's row on the server. */
interface Store {
  state: () => Promise<FlowGamesState>;
  /** Run a planner on the stored data and write what it returns (null: nothing). */
  write: (plan: (state: FlowGamesState) => FlowGamesState | null) => Promise<WriteResult>;
  /** Whether a line sent on `route` to `targetId` still reaches it. */
  live: () => Promise<(route: SentRoute, targetId: string) => boolean>;
}

const browserStore: Store = {
  state: async () => {
    await hydrateFlowGames();
    return flowGamesState();
  },
  write: async (plan) => {
    await hydrateFlowGames();
    const r = updateFlowGames(plan);
    return r.ok ? "ok" : r.reason === "too_big" ? "too_big" : "unchanged";
  },
  // The routes' own check, as the page's Sent · Open reads it.
  live: async () => (route, id) =>
    route === "retro-action" ? retroActionRoute.exists(id) : agreementRuleRoute.exists(id),
};

const serverStore = (userId: string): Store => ({
  state: async () =>
    normalizeFlowGamesState(await serverGetUserStateBlob(userId, FLOW_GAMES_STORE_KEY)),
  write: async (plan) => {
    const r = await serverPatchUserStateBlob(userId, FLOW_GAMES_STORE_KEY, (current) => {
      const next = plan(normalizeFlowGamesState(current));
      return next ? normalizeFlowGamesState(next) : null;
    });
    return r.written ? "ok" : r.reason === "too_large" ? "too_big" : "unchanged";
  },
  live: async () => {
    // Read once each, and only when asked: every retro card (as the route
    // finds a card on any board) and the agreement's rules.
    const boards = await serverListEntities<RetroBoard>(userId, KIND_RETRO);
    const cards = new Set(
      boards.flatMap((b) => (Array.isArray(b?.cards) ? b.cards : []).map((c) => c?.id))
    );
    const wa = await serverGetEntity(userId, WA_KIND, WA_ID);
    const rules = new Set(wa ? normalizeAgreement(wa).rules.map((r) => r.id) : []);
    return (route, id) => (route === "retro-action" ? cards.has(id) : rules.has(id));
  },
});

/* ── list_state ──────────────────────────────────────────────────────── */

function roundsOf(run: FlowGameRun): unknown {
  switch (run.game) {
    case "penny":
      return {
        coins: run.play.coins,
        flipSeconds: run.play.flipSeconds,
        simulated: run.play.simulated,
        batches: pennyResults(run.play).map((r) => ({
          batch: r.batch,
          firstOutSeconds: r.firstOutSeconds,
          allDoneSeconds: r.allDoneSeconds,
          idleSeconds: r.idleSeconds,
          real: r.real ?? null,
        })),
      };
    case "dots":
      return run.play.rounds.map((r) => ({ ...r, ruleText: dotRuleText(r) }));
    case "ball-point":
      return run.play.rounds;
    case "featureban":
      return run.play.rounds.map((r) => {
        const m = roundMetrics(r);
        return {
          n: r.n,
          days: r.days,
          limits: r.limits,
          dayPlayed: r.day,
          fresh: r.fresh,
          throughput: m.throughput,
          avgWip: round2(m.avgWip),
          leadTimeDays: m.lead === null ? null : round2(m.lead),
          unfinished: m.unfinished,
          unfinishedAge: m.unfinishedAge,
          medianCycleFinishedOnly: m.finishedCycle.median,
        };
      });
    case "dice-of-debt":
      return {
        sprints: run.play.sprints,
        teams: run.play.teams.map((t, i) => {
          const base = baselineFor(t);
          return {
            team: run.players[i] ?? `Team ${i + 1}`,
            sprintsPlayed: t.played.length,
            value: teamValue(t),
            neverInvests: base.total,
            neverInvestsExpected: base.expected,
            debt: t.played[t.played.length - 1]?.debtAfter ?? 0,
            played: t.played.map((s) => ({
              n: s.n,
              tidy: s.tidy,
              automate: s.automate,
              rush: s.rush,
              dice: s.rolled,
              value: s.value,
              typed: s.faces === null,
              debtAfter: s.debtAfter,
            })),
          };
        }),
      };
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;

async function listState(store: Store) {
  const state = await store.state();
  const sent = state.runs.some((r) => r.debrief?.some((l) => (l.sentTo ?? []).length > 0));
  const live = sent ? await store.live() : () => false;
  return {
    activeRunId: state.activeRunId,
    ownGames: ownRuns(state).length,
    ownGamesMax: FLOW_GAMES_LIMITS.ownRuns,
    runs: state.runs.map((run) => ({
      id: run.id,
      example: isExampleId(run.id),
      game: run.game,
      gameName: FLOW_GAME_NAMES[run.game],
      title: run.title,
      players: run.players,
      createdAt: run.createdAt,
      finishedAt: run.finishedAt ?? null,
      roundCount: roundCount(run),
      rounds: roundsOf(run),
      takeaway: runTakeaway(run) || null,
      debrief: (run.debrief ?? []).map((l) => ({
        id: l.id,
        text: l.text,
        sentTo: (l.sentTo ?? [])
          .filter(
            (link): link is typeof link & { route: SentRoute } =>
              (SENT_ROUTES as readonly string[]).includes(link.route) &&
              live(link.route as SentRoute, link.targetId)
          )
          .map((link) => link.route),
      })),
    })),
  };
}

registry.register({
  id: "tool.flow_games.list_state",
  toolId: "tool.flow_games",
  name: "list_state",
  category: "read",
  description:
    "Summarise Flow Games. Returns {activeRunId (the game open on the page), ownGames, ownGamesMax (12), runs:{id, example, game ('penny'|'dots'|'featureban'|'dice-of-debt'|'ball-point'), gameName, title, players (stations, players or teams), createdAt, finishedAt|null, roundCount, rounds (penny: {coins, flipSeconds, simulated, batches:{batch, firstOutSeconds, allDoneSeconds, idleSeconds, real|null}}; dots: {n, rule, ruleText, batch?, wip?, minutes, done, inProgress, rejected, note?}[]; featureban: {n, days, limits:{doing, checking} (0 = no limit), dayPlayed, fresh, throughput, avgWip, leadTimeDays|null (Little's Law), unfinished, unfinishedAge, medianCycleFinishedOnly|null}[]; dice-of-debt: {sprints, teams:{team, sprintsPlayed, value, neverInvests, neverInvestsExpected, debt, played:{n, tidy, automate, rush, dice, value, typed, debtAfter}[]}[]}; ball-point: {n, estimate?, actual?, dropped?, change?}[]), takeaway|null (what changed, in a sentence), debrief:{id, text, sentTo (routes whose target is still there)}[]}[]}.",
  paramsSchema: z.object({}),
  handler: () => listState(browserStore),
  mcpHandler: (_p, ctx) => listState(serverStore(ctx.userId)),
});

/* ── compare_batches ─────────────────────────────────────────────────── */

const CompareParams = z.object({
  stations: z
    .number()
    .int()
    .min(2)
    .max(FLOW_GAMES_LIMITS.players)
    .describe("How many stations pass the coins on (2–8)."),
  coins: z.number().int().min(4).max(FLOW_GAMES_LIMITS.coins).describe("Coins in all (4–40)."),
  batches: z
    .array(z.number().int().min(1).max(FLOW_GAMES_LIMITS.coins))
    .min(1)
    .max(FLOW_GAMES_LIMITS.batches)
    .describe("The batch sizes to compare, each at most the coins (e.g. [20, 5, 1])."),
  flipSeconds: z
    .union([
      z.number().min(0.5).max(10),
      z.array(z.number().min(0.5).max(10)).min(2).max(FLOW_GAMES_LIMITS.players),
    ])
    .optional()
    .describe(
      "Seconds a station takes to flip one coin: one number for every station, or one per station in order (default 2)."
    ),
});

function compareBatches(p: z.infer<typeof CompareParams>) {
  if (p.batches.some((b) => b > p.coins))
    return {
      computed: false as const,
      reason: `A batch can't hold more than the ${p.coins} coins.`,
    };
  const flips =
    p.flipSeconds === undefined
      ? Array.from({ length: p.stations }, () => 2)
      : typeof p.flipSeconds === "number"
        ? Array.from({ length: p.stations }, () => p.flipSeconds as number)
        : p.flipSeconds;
  if (flips.length !== p.stations)
    return {
      computed: false as const,
      reason: `Give one flip time for each of the ${p.stations} stations, or one number for all.`,
    };
  const sizes = Array.from(new Set(p.batches)).sort((a, b) => b - a);
  const batches = sizes.map((batch) => {
    const s = pennySchedule({ flipSeconds: flips, coins: p.coins, batch });
    return {
      batch,
      firstOutSeconds: s.firstOutSeconds,
      allDoneSeconds: s.allDoneSeconds,
      idleSeconds: s.idle,
    };
  });
  return {
    computed: true as const,
    batches,
    takeaway: pennyTakeaway(batches),
  };
}

registry.register({
  id: "tool.flow_games.compare_batches",
  toolId: "tool.flow_games",
  name: "compare_batches",
  category: "read",
  description:
    "Work out the penny game for a line of stations, without saving anything: each station flips every coin of a batch before passing the batch on. Returns {computed: true, batches:{batch, firstOutSeconds, allDoneSeconds, idleSeconds (each station's wait)}[] (largest batch first), takeaway} or {computed: false, reason}.",
  paramsSchema: CompareParams,
  handler: async (p) => compareBatches(p),
  mcpHandler: async (p) => compareBatches(p),
});

/* ── start_run ───────────────────────────────────────────────────────── */

const StartParams = z.object({
  game: z
    .enum(FLOW_GAME_IDS)
    .describe(
      `Which game: ${FLOW_GAMES_BUILT.map((g) => `'${g}' (${FLOW_GAME_NAMES[g]})`).join(", ")}.${
        FLOW_GAMES_BUILT.length < FLOW_GAME_IDS.length ? " The others aren't ready yet." : ""
      }`
    ),
  title: z
    .string()
    .trim()
    .max(FLOW_GAMES_LIMITS.title)
    .optional()
    .describe('The game\'s title (default "<Game> · <day>").'),
  players: z
    .array(z.string().trim().min(1).max(FLOW_GAMES_LIMITS.name))
    .max(FLOW_GAMES_LIMITS.players)
    .optional()
    .describe(
      "The stations' or players' names, 2 to 8 (fewer than 2: 4 seats named Player 1…); for debt dice the teams' names, 1 to 4 (none: 2 teams named Team 1 and Team 2). Ball pass has none."
    ),
});

async function startRun(store: Store, p: z.infer<typeof StartParams>) {
  if (!isFlowGameBuilt(p.game)) return { started: false as const, reason: NOT_BUILT };
  if (p.game === "dice-of-debt" && (p.players?.length ?? 0) > FLOW_GAMES_LIMITS.teams)
    return { started: false as const, reason: TEAMS_FULL };
  const id = newRunId();
  const now = nowIso();
  const seed = newSeed();
  let answer: Plan | null = null;
  const written = await store.write((state) => {
    const plan = planStartRun(
      state,
      { game: p.game, title: p.title, players: p.players },
      { id, now, seed }
    );
    answer = plan;
    return plan.ok ? plan.state : null;
  });
  const a = answer as Plan | null;
  if (!a) return { started: false as const, reason: "The games couldn't be read." };
  if (!a.ok) return { started: false as const, reason: a.reason };
  if (written === "too_big") return { started: false as const, reason: TOO_BIG };
  if (written !== "ok") return { started: false as const, reason: "The game couldn't be saved." };
  return { started: true as const, id, path: `/flow-games?run=${id}` };
}

registry.register({
  id: "tool.flow_games.start_run",
  toolId: "tool.flow_games",
  name: "start_run",
  category: "write",
  requiresConfirmation: false,
  description: `Start a Flow Games game, open on the page: the penny game, the dot game, coin-flip kanban, debt dice or ball pass, with the players' or teams' names. Coin-flip kanban and debt dice are then played on the page. Returns {started: true, id, path} or {started: false, reason} (12 of the team's games are saved at most; more than 4 teams, a game too big to save, or one not ready yet, is refused). ${DIRTY_TAB}`,
  paramsSchema: StartParams,
  handler: (p) => startRun(browserStore, p),
  mcpHandler: (p, ctx) => startRun(serverStore(ctx.userId), p),
});

/* ── record_round ────────────────────────────────────────────────────── */

const count = () => z.number().int().min(0).max(FLOW_GAMES_LIMITS.count);
const seconds = () => z.number().min(0).max(FLOW_GAMES_LIMITS.seconds);

const RecordParams = z.object({
  runId: z.string().min(1).max(64).describe("The game's id (see list_state)."),
  batch: z
    .number()
    .int()
    .min(1)
    .max(FLOW_GAMES_LIMITS.coins)
    .optional()
    .describe(
      "Penny game: the batch size played with real coins. Dot game, push in batches: notes a batch (1–20)."
    ),
  firstOutSeconds: seconds()
    .optional()
    .describe("Penny game: seconds until the first coins were out."),
  allDoneSeconds: seconds().optional().describe("Penny game: seconds until every coin was done."),
  stationSeconds: z
    .array(seconds())
    .max(FLOW_GAMES_LIMITS.players)
    .optional()
    .describe("Penny game: each station's own time, one per station in order."),
  rule: z
    .enum(DOT_RULES)
    .optional()
    .describe(`Dot game: ${DOT_RULES.map((r) => `'${r}' (${DOT_RULE_NAMES[r]})`).join(", ")}.`),
  wip: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("Dot game, pull with a limit: notes waiting at most."),
  minutes: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("Dot game: the round's minutes (default 3)."),
  done: count().optional().describe("Dot game: notes done."),
  inProgress: count().optional().describe("Dot game: notes still in progress."),
  rejected: count().optional().describe("Dot game: notes rejected."),
  note: z
    .string()
    .max(FLOW_GAMES_LIMITS.note)
    .optional()
    .describe("Dot game: a note on the round."),
  estimate: count().optional().describe("Ball pass: the team's estimate."),
  actual: count().optional().describe("Ball pass: balls passed."),
  dropped: count().optional().describe("Ball pass: balls dropped."),
  change: z
    .string()
    .max(FLOW_GAMES_LIMITS.note)
    .optional()
    .describe("Ball pass: what the team changed."),
});
type RecordP = z.infer<typeof RecordParams>;

const str = (n: number | undefined) => (n === undefined ? "" : String(n));

/** The round to record from the params, checked against the run, or why not. */
function roundInput(run: FlowGameRun, p: RecordP): RoundInput | { reason: string } {
  switch (run.game) {
    case "penny": {
      if (p.batch === undefined) return { reason: wrongGame(run) };
      const v = validatePennyReal(
        {
          batch: p.batch,
          firstOutSeconds: p.firstOutSeconds,
          allDoneSeconds: p.allDoneSeconds,
          stationSeconds: p.stationSeconds,
        },
        run.play
      );
      return v.ok ? { game: "penny", real: v.real } : { reason: v.reason };
    }
    case "dots": {
      if (p.rule === undefined) return { reason: wrongGame(run) };
      const v = validateDotRound({
        rule: p.rule,
        batch: str(p.batch ?? 5),
        wip: str(p.wip ?? 2),
        minutes: str(p.minutes ?? 3),
        done: str(p.done),
        inProgress: str(p.inProgress),
        rejected: str(p.rejected),
        note: p.note ?? "",
      });
      return v.ok
        ? { game: "dots", round: v.values }
        : { reason: Object.values(v.errors).find(Boolean) ?? wrongGame(run) };
    }
    case "ball-point": {
      const v = validateBallRound({
        estimate: p.estimate,
        actual: p.actual,
        dropped: p.dropped,
        change: p.change,
      });
      return v.ok ? { game: "ball-point", round: v.round } : { reason: v.reason };
    }
    default:
      return { reason: wrongGame(run) };
  }
}

/** The planner for a round, with the checks in the page's order. */
function recordPlan(state: FlowGamesState, p: RecordP, now: string): Plan<{ round?: number }> {
  const run = state.runs.find((r) => r.id === p.runId);
  if (!run) return { ok: false, reason: NO_RUN };
  if (isExampleId(run.id)) return { ok: false, reason: EXAMPLE_RUN };
  if (run.finishedAt) return { ok: false, reason: FINISHED_RUN };
  const input = roundInput(run, p);
  if ("reason" in input) return { ok: false, reason: input.reason };
  return planRecordRound(state, run.id, input, now);
}

async function recordRound(store: Store, p: RecordP) {
  const now = nowIso();
  let answer: Plan<{ round?: number }> | null = null;
  const written = await store.write((state) => {
    const plan = recordPlan(state, p, now);
    answer = plan;
    return plan.ok ? plan.state : null;
  });
  const a = answer as Plan<{ round?: number }> | null;
  if (!a) return { recorded: false as const, reason: "The games couldn't be read." };
  if (!a.ok) return { recorded: false as const, reason: a.reason };
  if (written === "too_big") return { recorded: false as const, reason: TOO_BIG };
  if (written !== "ok") return { recorded: false as const, reason: "The round couldn't be saved." };
  return { recorded: true as const, round: a.round ?? null };
}

registry.register({
  id: "tool.flow_games.record_round",
  toolId: "tool.flow_games",
  name: "record_round",
  category: "write",
  requiresConfirmation: false,
  description: `Record a round on an open Flow Games game, checked as the page checks it. Ball pass: estimate, actual, dropped, change. Dot game: rule, batch (push) or wip (pull), minutes, done, inProgress, rejected, note. Penny game, a round with real coins: batch with firstOutSeconds, allDoneSeconds and/or stationSeconds (it replaces that batch's earlier times). The coin-flip kanban and debt dice games are played on the page. Returns {recorded: true, round} or {recorded: false, reason} (an example game, an unknown or finished game, the wrong numbers for the game, 10 rounds already, or too big to save). ${DIRTY_TAB}`,
  paramsSchema: RecordParams,
  handler: (p) => recordRound(browserStore, p),
  mcpHandler: (p, ctx) => recordRound(serverStore(ctx.userId), p),
});

/* ── compute_coin_flip_kanban ───────────────────────────────────────── */

const FeaturebanParams = z.object({
  players: z
    .number()
    .int()
    .min(2)
    .max(FLOW_GAMES_LIMITS.players)
    .describe("How many players flip a coin each day (2–8)."),
  days: z
    .number()
    .int()
    .min(FB_DAYS_RANGE[0])
    .max(FB_DAYS_RANGE[1])
    .describe("Days in the round (3–15)."),
  limits: z
    .object({
      doing: z.number().int().min(0).max(FLOW_GAMES_LIMITS.wipLimit),
      checking: z.number().int().min(0).max(FLOW_GAMES_LIMITS.wipLimit),
    })
    .optional()
    .describe("Work in progress limits for Doing and Checking (0 = no limit; default none)."),
  seed: z
    .number()
    .int()
    .min(0)
    .max(2_147_483_647)
    .optional()
    .describe("The coin flips' seed: the same seed gives the same round (default 1)."),
});

function computeFeatureban(p: z.infer<typeof FeaturebanParams>) {
  const limits = p.limits ?? { doing: 0, checking: 0 };
  const names = Array.from({ length: p.players }, (_, i) => seatName("featureban", i));
  const round = playRound(newRound(1, { days: p.days, limits }), p.seed ?? 1, names);
  const m = roundMetrics(round);
  return {
    computed: true as const,
    days: round.counts.map((c, day) => ({ day, ...c })),
    throughput: m.throughput,
    avgWip: round2(m.avgWip),
    leadDays: m.lead === null ? null : round2(m.lead),
    unfinished: m.unfinished,
    unfinishedAge: m.unfinishedAge,
    medianCycleFinishedOnly: m.finishedCycle.median,
    takeaway: paceLine(m),
  };
}

registry.register({
  id: "tool.flow_games.compute_coin_flip_kanban",
  toolId: "tool.flow_games",
  name: "compute_coin_flip_kanban",
  category: "read",
  description:
    "Work out one coin-flip kanban round, without saving anything: each day every player flips a coin and the page makes the usual move (heads: unblock, finish, move on, help or start; tails: block your newest card, then start one), within the limits. Returns {computed: true, days:{day, doing, checking, done, blocked}[] (day 0 and the end of each day), throughput (cards finished), avgWip, leadDays|null (Little's Law on Cumulative Flow's rule; null when nothing finished), unfinished, unfinishedAge, medianCycleFinishedOnly|null, takeaway}.",
  paramsSchema: FeaturebanParams,
  handler: async (p) => computeFeatureban(p),
  mcpHandler: async (p) => computeFeatureban(p),
});

/* ── compute_debt ────────────────────────────────────────────────────── */

const DebtParams = z.object({
  sprints: z
    .number()
    .int()
    .min(DEBT_SPRINTS_RANGE[0])
    .max(DEBT_SPRINTS_RANGE[1])
    .describe("Sprints in the game (6–12)."),
  plan: z
    .array(
      z.object({
        sprint: z.number().int().min(1).max(DEBT_SPRINTS_RANGE[1]),
        tidy: z.boolean().optional(),
        automate: z.boolean().optional(),
        rush: z.boolean().optional(),
      })
    )
    .max(DEBT_SPRINTS_RANGE[1])
    .describe(
      "The choices for the sprints that have any: tidy (1 die, 3 debt off), automate (2 dice, once; debt stops growing) and rush (1 extra die, 2 more debt; not with tidy or automate). Sprints left out make no choice."
    ),
  seed: z
    .number()
    .int()
    .min(0)
    .max(2_147_483_647)
    .optional()
    .describe("The dice's seed; without one the values are worked out at 3.5 a die."),
});

function computeDebtGame(p: z.infer<typeof DebtParams>) {
  const r = computeDebt(p.sprints, p.plan, p.seed);
  if (!r.ok) return { computed: false as const, reason: r.reason };
  return {
    computed: true as const,
    sprints: r.played.map((s) => ({
      n: s.n,
      tidy: s.tidy,
      automate: s.automate,
      rush: s.rush,
      diceBefore: s.diceBefore,
      dice: s.rolled,
      value: s.value,
      debtAfter: s.debtAfter,
    })),
    total: r.total,
    baselineTotal: r.baselineTotal,
    expected: r.expected,
  };
}

registry.register({
  id: "tool.flow_games.compute_debt",
  toolId: "tool.flow_games",
  name: "compute_debt",
  category: "read",
  description:
    "Work out a debt dice game for one team, without saving anything: a sprint starts with 5 dice, less one for every 3 points of debt (never fewer than 1), and debt grows by 1 a sprint until the tests are automated. Returns {computed: true, sprints:{n, tidy, automate, rush, diceBefore, dice, value, debtAfter}[], total, baselineTotal (never investing, over the same sprints), expected (true when worked out at 3.5 a die)} or {computed: false, reason} (a plan that breaks the rules, in the page's words).",
  paramsSchema: DebtParams,
  handler: async (p) => computeDebtGame(p),
  mcpHandler: async (p) => computeDebtGame(p),
});
