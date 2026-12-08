/**
 * Buy-a-Feature — tool-local actions.
 *
 * Category: Prioritization Frameworks (squad S13)
 * Tool:     a prioritization game: players get a budget of play money for
 *           priced features, and the pool (budget × players) is below the
 *           sum of the prices, so they have to choose. Three product games
 *           sit beside it (a feature tree, design the box, a future
 *           look-back), one ProductGame row each.
 *
 * Agent surface: tool.buy_a_feature.*
 * Backing CRUD : workspace.prioritization.* (rows with framework
 *                "buy-feature": fields.price, fields.raised),
 *                workspace.buy_a_feature_game.* (the singleton game doc,
 *                BUY_A_FEATURE_ID) and workspace.allocation_round.* (saved
 *                rounds, totals only).
 *
 *   1. list_state       — features with price, raised, what's left and
 *                         whether funded; the pool; the budget check; the
 *                         next round; saved rounds; the verdict.
 *   2. add_feature      — a priced feature.
 *   3. set_game         — players, budget per player, unit.
 *   4. record_purchase  — a purchase at the table, capped like the page.
 *   5. refund           — one feature's money back to the pool.
 *   6. refund_unfunded  — every short feature's money back (end of game).
 *   7. record_round     — a round's totals typed in (paper splits counted
 *                         by hand): capped per feature, saved as a round.
 *
 * The product games (workspace.product_game.*, lib/buy-a-feature/
 * product-games, the page's reader and rules):
 *   8. list_product_games      — every game with its items, `sentTo` live.
 *   9. start_product_game      — a new feature tree, box game or look-back.
 *  10. add_product_game_items  — leaves, points on a box, or answers.
 *  11. move_leaf               — a leaf to a ring (or the tray), on a branch.
 *  12. set_box                 — a team's box: its team, name, tagline, picture.
 * Example games are listed and marked, and refuse writes ("example").
 * Sending stays on the page.
 *
 * Every number comes from lib/buy-a-feature/game, the code the page uses:
 * purchases are capped at what a feature still needs and refused above
 * what's left in the pool, a legacy row over its price counts only its
 * price, and a price of 0 or a fraction reads as "Not priced". Rounds keep
 * per-feature totals only, never anyone's split.
 */

import { z } from "zod";
import { nanoid } from "nanoid";
import { registry } from "../registry";
import { dateWords, detailLine, quotedList, quotedWords, type DetailField } from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  serverBulkUpsertEntities,
  serverGetEntity,
  serverListEntities,
  serverUpsertEntity,
} from "../server-store";
import {
  ALLOCATION_ROUND_KIND,
  BUY_A_FEATURE_ID,
  BUY_A_FEATURE_KIND,
  ENTITY_ROW_MAX_BYTES,
  PRODUCT_GAME_KIND,
  PRODUCT_GAME_KINDS,
  TREE_RINGS,
  type AllocationRound,
  type BuyAFeatureGame,
  type EpicRoadmap,
  type HandoffLink,
  type HandoffRouteId,
  type PrioritizationItem,
  type ProductGame,
  type ProductTreeLeaf,
  type Story,
} from "@/lib/stores/workspace-types";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { EPIC_ROADMAP_ID } from "@/lib/roadmap/epic-source";
import { jsonBytes } from "@/lib/utils/json-bytes";
import { isExampleId } from "@/lib/utils/example-id";
import {
  BOX_SECTIONS,
  BOX_SECTION_MAX,
  BOX_TEAM_MAX,
  PRODUCT_ANSWER_MAX,
  PRODUCT_GAME_NAMES,
  PRODUCT_QUESTION_MAX,
  PRODUCT_TITLE_MAX,
  TREE_RING_LABELS,
  TREE_TRAY_LABEL,
  aYearOn,
  addAnswers,
  addLeaves,
  boxName,
  branchOf,
  cutLine,
  gameItems,
  leafRing,
  lookBackDayProblem,
  moveLeaf,
  newPointId,
  newProductGame,
  readProductGame,
  readProductGames,
  setBox,
  setBoxSection,
  themeLinks,
  type BoxSide,
} from "@/lib/buy-a-feature/product-games";
import { productGameStarted } from "@/lib/buy-a-feature/live";
import { lineKey } from "@/lib/sectioned/model";
import {
  emptyAllocationTally,
  foldAllocationTotals,
  revealAllocation,
  toAllocationResult,
  type AllocationRoundResult,
} from "@/lib/realtime/vote-room/allocation";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  allocationRoundFrom,
  roundDayProblem,
  spreadKnownOf,
  teamAverages,
} from "@/lib/hundred-dollar/allocation";
import { todayLocalISO } from "@/lib/utils/formatters";
import { addDays } from "@/lib/impediments/model";
import {
  BUDGET_MAX,
  BUDGET_MIN,
  FEATURE_TITLE_MAX,
  PLAYERS_MAX,
  PLAYERS_MIN,
  PRICE_MAX,
  UNIT_MAX,
  applyAllocationRound,
  budgetProblem,
  budgetText,
  buyAFeatureVerdict,
  featureLedger,
  featureRows,
  gameCheck,
  gameRounds,
  isFunded,
  newFeatureRow,
  nextRound,
  pool,
  purchaseProblem,
  recordPurchase,
  refundUnfunded,
  remaining,
  roundOutcomeText,
  roundPoolProblem,
  unitOf,
  withRaised,
  type FeatureLedger,
  type RoundApplied,
} from "@/lib/buy-a-feature/game";

const KIND_PRIORITIZATION = "workspace:prioritization";
const KIND_STORY = "workspace:story";

const ws = () => useWorkspaceStore.getState();

/** Where the game lives: the browser's workspace, or the user's rows on the server. */
interface GameStore {
  rows(): Promise<PrioritizationItem[]>;
  game(): Promise<BuyAFeatureGame | null>;
  rounds(): Promise<AllocationRound[]>;
  storyIds(): Promise<Set<string>>;
  putRows(rows: PrioritizationItem[]): Promise<void>;
  putGame(game: BuyAFeatureGame): Promise<void>;
  putRound(round: AllocationRound): Promise<void>;
}

const browserStore: GameStore = {
  rows: async () => featureRows(ws().prioritizations),
  game: async () => (ws().buyAFeatureGames ?? []).find((g) => g.id === BUY_A_FEATURE_ID) ?? null,
  rounds: async () => ws().allocationRounds ?? [],
  storyIds: async () => new Set((ws().stories ?? []).map((s) => s.id)),
  putRows: async (rows) => rows.forEach((r) => ws().upsertPrioritization(r)),
  putGame: async (game) => ws().upsertBuyAFeatureGame(game),
  putRound: async (round) => ws().upsertAllocationRound(round),
};

function serverStore(userId: string): GameStore {
  return {
    rows: async () =>
      featureRows(await serverListEntities<PrioritizationItem>(userId, KIND_PRIORITIZATION)),
    game: async () =>
      (await serverGetEntity<BuyAFeatureGame>(userId, BUY_A_FEATURE_KIND, BUY_A_FEATURE_ID)) ??
      null,
    rounds: () => serverListEntities<AllocationRound>(userId, ALLOCATION_ROUND_KIND),
    storyIds: async () =>
      new Set((await serverListEntities<Story>(userId, KIND_STORY)).map((s) => s.id)),
    putRows: async (rows) => {
      if (rows.length === 1) await serverUpsertEntity(userId, KIND_PRIORITIZATION, rows[0]);
      else if (rows.length > 1) await serverBulkUpsertEntities(userId, KIND_PRIORITIZATION, rows);
    },
    putGame: (game) => serverUpsertEntity(userId, BUY_A_FEATURE_KIND, game),
    putRound: (round) => serverUpsertEntity(userId, ALLOCATION_ROUND_KIND, round),
  };
}

/* ── list_state ─────────────────────────────────────────────────────── */

/** The story a funded feature was sent to, while it still exists. */
function storyOf(row: PrioritizationItem, stories: Set<string>): string | null {
  const link = (row.sentTo ?? []).find((l) => l.route === "backlog-story");
  return link && stories.has(link.targetId) ? link.targetId : null;
}

async function summarize(store: GameStore) {
  const [rows, game, allRounds, stories] = await Promise.all([
    store.rows(),
    store.game(),
    store.rounds(),
    store.storyIds(),
  ]);
  const features = rows.map(featureLedger);
  const unit = unitOf(game);
  const p = pool(game, features);
  const check = gameCheck(game, features);
  const rounds = gameRounds(allRounds);
  const next = nextRound(features, game, rounds);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const featureOut = features.map((f) => {
    const storyId = storyOf(byId.get(f.id) as PrioritizationItem, stories);
    return {
      id: f.id,
      title: f.title,
      price: f.price,
      raised: f.raised,
      remaining: f.price === null ? null : remaining(f),
      funded: isFunded(f),
      pctFunded: f.price === null ? null : Math.round(Math.min(1, f.raised / f.price) * 100),
      inBacklog: storyId !== null,
      storyId,
    };
  });
  return {
    unit,
    game: {
      players: game?.players ?? null,
      budgetPerPlayer: game?.budgetPerPlayer ?? null,
      unit: game?.unit ?? null,
    },
    pool: p,
    budgetCheck:
      check && p
        ? {
            ok: check.ok,
            pool: check.pool,
            sumOfPrices: check.sumOfPrices,
            sharePct: check.share === null ? null : Math.round(check.share * 100),
            suggestedBudget: check.suggestedBudget,
            budgetBelow: check.budgetBelow,
            text: budgetText(check, p, unit),
            problem: budgetProblem(check, unit),
          }
        : null,
    nextRound: {
      number: next.number,
      budgetPerPlayer: next.budget,
      features: next.sheet?.items.map((x) => ({ id: x.id, cap: x.cap ?? null })) ?? [],
      blocked: next.blocked,
    },
    features: featureOut,
    counts: {
      features: features.length,
      priced: features.filter((f) => f.price !== null).length,
      funded: features.filter(isFunded).length,
      fundedNotInBacklog: featureOut.filter((f) => f.funded && !f.inBacklog).length,
    },
    rounds: rounds.map((r) => ({
      id: r.id,
      title: r.title,
      date: r.date,
      ballots: r.ballots,
      budget: r.budget,
      source: r.source,
      spreadKnown: spreadKnownOf(r),
      items: teamAverages(r).map((t) => ({
        featureId: t.itemId,
        text: t.text,
        cap: r.items.find((x) => x.itemId === t.itemId)?.cap ?? null,
        total: t.total,
        average: t.mean,
        backers: t.backers,
        middleHalf: t.middleHalf,
      })),
    })),
    verdict: buyAFeatureVerdict(features, game),
  };
}

registry.register({
  id: "tool.buy_a_feature.list_state",
  toolId: "tool.buy_a_feature",
  name: "list_state",
  category: "read",
  description:
    "Summarise the Buy-a-Feature game as the page shows it. Returns {unit ('$' unless set), game: {players|null, budgetPerPlayer|null, unit|null} (null = not set: never assume one), pool: {players, budgetPerPlayer, pool (players × budget), spent (raised across features, each capped at its price), left, overspent} | null (null until players and budget are set), budgetCheck: {ok (pool < sum of prices: nobody can buy everything), pool, sumOfPrices, sharePct, suggestedBudget|null (about half the prices per player), budgetBelow|null (each player's budget must stay below it), text, problem|null} | null, nextRound: {number, budgetPerPlayer|null (round 1: the budget; later: the pool's leftover split evenly), features: {id, cap}[] (features still to fund; cap = what each still needs, rounded up to a whole amount), blocked: string|null (why a round can't run)}, features: {id, title, price|null (null = Not priced: a legacy 0 or fraction), raised, remaining|null, funded, pctFunded|null, inBacklog, storyId|null}[], counts: {features, priced, funded, fundedNotInBacklog}, rounds: {id, title, date, ballots, budget, source: room|facilitator, spreadKnown, items: {featureId, text, cap|null, total (before capping), average, backers|null, middleHalf|null}[]}[] newest first, verdict}. Rounds hold totals only, never anyone's split.",
  paramsSchema: z.object({}),
  handler: () => summarize(browserStore),
  mcpHandler: (_params, ctx) => summarize(serverStore(ctx.userId)),
});

/* ── add_feature ────────────────────────────────────────────────────── */

const addFeatureParams = z.object({
  title: z.string().trim().min(1).max(FEATURE_TITLE_MAX),
  price: z
    .number()
    .int()
    .min(1)
    .max(PRICE_MAX)
    .describe("Whole number, e.g. the feature's cost in team-days."),
});

async function addFeature(store: GameStore, params: z.infer<typeof addFeatureParams>) {
  const row = newFeatureRow(
    `prio_${nanoid(8)}`,
    params.title,
    params.price,
    new Date().toISOString()
  );
  await store.putRows([row]);
  return { added: true, id: row.id, title: row.title, price: params.price };
}

registry.register({
  id: "tool.buy_a_feature.add_feature",
  toolId: "tool.buy_a_feature",
  name: "add_feature",
  category: "write",
  requiresConfirmation: false,
  description: `Add a priced feature to the game (nothing raised yet). Params: {title (≤${FEATURE_TITLE_MAX}), price (whole, 1..${PRICE_MAX.toLocaleString("en-US")})}. Returns {added: true, id, title, price}.`,
  paramsSchema: addFeatureParams,
  handler: (params) => addFeature(browserStore, params),
  mcpHandler: (params, ctx) => addFeature(serverStore(ctx.userId), params),
});

/* ── set_game ───────────────────────────────────────────────────────── */

const setGameParams = z.object({
  players: z.number().int().min(PLAYERS_MIN).max(PLAYERS_MAX).nullable().optional(),
  budgetPerPlayer: z.number().int().min(BUDGET_MIN).max(BUDGET_MAX).nullable().optional(),
  unit: z.string().trim().max(UNIT_MAX).nullable().optional(),
});

async function setGame(store: GameStore, params: z.infer<typeof setGameParams>) {
  const cur = await store.game();
  const next: BuyAFeatureGame = {
    ...(cur ?? { id: BUY_A_FEATURE_ID }),
    id: BUY_A_FEATURE_ID,
    updatedAt: new Date().toISOString(),
  };
  for (const key of ["players", "budgetPerPlayer", "unit"] as const) {
    const v = params[key];
    if (v === undefined) continue;
    if (v === null || v === "") delete next[key];
    else (next as unknown as Record<string, unknown>)[key] = v;
  }
  await store.putGame(next);
  const features = (await store.rows()).map(featureLedger);
  const check = gameCheck(next, features);
  return {
    set: true,
    game: {
      players: next.players ?? null,
      budgetPerPlayer: next.budgetPerPlayer ?? null,
      unit: next.unit ?? null,
    },
    pool: pool(next, features)?.pool ?? null,
    problem: check ? budgetProblem(check, unitOf(next)) : null,
  };
}

registry.register({
  id: "tool.buy_a_feature.set_game",
  toolId: "tool.buy_a_feature",
  name: "set_game",
  category: "write",
  requiresConfirmation: false,
  description: `Set the game: {players? (whole, ${PLAYERS_MIN}..${PLAYERS_MAX}), budgetPerPlayer? (whole, ${BUDGET_MIN}..${BUDGET_MAX.toLocaleString("en-US")}), unit? (≤${UNIT_MAX} chars, e.g. '$' or 'pts')}; null clears one, an omitted one stays. Ask the user for the players rather than assuming the team's size. The pool should stay below the sum of prices (about half is usual). Returns {set: true, game, pool|null, problem|null (set when the players could buy everything)}.`,
  paramsSchema: setGameParams,
  handler: (params) => setGame(browserStore, params),
  mcpHandler: (params, ctx) => setGame(serverStore(ctx.userId), params),
});

/* ── record_purchase ────────────────────────────────────────────────── */

async function load(store: GameStore) {
  const [rows, game] = await Promise.all([store.rows(), store.game()]);
  const features = rows.map(featureLedger);
  return { rows, game, features, unit: unitOf(game), pool: pool(game, features) };
}

async function recordPurchaseAction(store: GameStore, id: string, amount: number) {
  const { rows, features, unit, pool: p } = await load(store);
  const row = rows.find((r) => r.id === id);
  const f = features.find((x) => x.id === id);
  if (!row || !f) return { recorded: false, reason: `No feature with id "${id}".` };
  const problem = purchaseProblem(f, amount, p, unit);
  if (problem) return { recorded: false, reason: problem };
  const { raised, applied, refunded } = recordPurchase(f, amount);
  await store.putRows([withRaised(row, raised, new Date().toISOString())]);
  const after: FeatureLedger = { ...f, raised };
  return {
    recorded: true,
    applied,
    refunded,
    raised,
    remaining: remaining(after),
    funded: isFunded(after),
  };
}

registry.register({
  id: "tool.buy_a_feature.record_purchase",
  toolId: "tool.buy_a_feature",
  name: "record_purchase",
  category: "write",
  requiresConfirmation: false,
  description:
    "Record a purchase made at the table (pool level: no buyer is kept). Params: {id (a feature's), amount (whole, 1 or more)}. It is capped at what the feature still needs, and the rest goes back (`refunded`); it is refused above what's left in the pool, for a funded or unpriced feature, or before the players and budget are set. Returns {recorded: true, applied, refunded, raised, remaining, funded} or {recorded: false, reason}.",
  paramsSchema: z.object({
    id: z.string().min(1),
    amount: z.number().int().min(1).max(PRICE_MAX),
  }),
  handler: (params) => recordPurchaseAction(browserStore, params.id, params.amount),
  mcpHandler: (params, ctx) =>
    recordPurchaseAction(serverStore(ctx.userId), params.id, params.amount),
});

/* ── refund / refund_unfunded ───────────────────────────────────────── */

async function refundOne(store: GameStore, id: string) {
  const rows = await store.rows();
  const row = rows.find((r) => r.id === id);
  if (!row) return { refunded: false, reason: `No feature with id "${id}".` };
  const amount = featureLedger(row).raised;
  if (amount === 0) return { refunded: false, reason: "It has raised nothing." };
  await store.putRows([withRaised(row, 0, new Date().toISOString())]);
  return { refunded: true, amount };
}

registry.register({
  id: "tool.buy_a_feature.refund",
  toolId: "tool.buy_a_feature",
  name: "refund",
  category: "write",
  requiresConfirmation: false,
  description:
    "Give one feature's money back to the pool (raised → 0), funded or not. Params: {id}. The page offers Undo; an agent's refund is final, so confirm with the user first. Returns {refunded: true, amount} or {refunded: false, reason}.",
  paramsSchema: z.object({ id: z.string().min(1) }),
  handler: (params) => refundOne(browserStore, params.id),
  mcpHandler: (params, ctx) => refundOne(serverStore(ctx.userId), params.id),
});

async function refundShort(store: GameStore) {
  const rows = await store.rows();
  const refunds = refundUnfunded(rows.map(featureLedger));
  const now = new Date().toISOString();
  const changed = rows.filter((r) => refunds.has(r.id));
  const amount = changed.reduce((s, r) => s + featureLedger(r).raised, 0);
  await store.putRows(changed.map((r) => withRaised(r, 0, now)));
  return { refunded: changed.length, amount, ids: changed.map((r) => r.id) };
}

registry.register({
  id: "tool.buy_a_feature.refund_unfunded",
  toolId: "tool.buy_a_feature",
  name: "refund_unfunded",
  category: "write",
  requiresConfirmation: true,
  confirmLabel: "Refund the features that fell short",
  description:
    "End of the game: every feature that raised money but fell short of its price gives it back to the pool. Funded features keep theirs. Returns {refunded (features), amount, ids}.",
  paramsSchema: z.object({}),
  handler: () => refundShort(browserStore),
  mcpHandler: (_params, ctx) => refundShort(serverStore(ctx.userId)),
});

/* ── record_round ───────────────────────────────────────────────────── */

const recordRoundParams = z.object({
  totals: z
    .record(z.string(), z.number().int().min(0))
    .describe(
      "Feature id -> what the players gave it in all (whole). Only features in list_state's nextRound.features; a missing one is 0."
    ),
  players: z
    .number()
    .int()
    .min(MIN_SAMPLE.anonymous)
    .max(VOTE_LIMITS.maxTallyBallots)
    .describe(
      `How many people split their budget (at least ${MIN_SAMPLE.anonymous}, so no one's split shows).`
    ),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "YYYY-MM-DD the round was held (backdate a paper round; not in the future, nor before the game's last round). Default today; pass the user's local date."
    ),
});

type RecordRoundInput = z.infer<typeof recordRoundParams>;

/** What record_round saves: the round as the page reads it, its result and what it does to the features. */
interface RoundPlan {
  rows: PrioritizationItem[];
  features: FeatureLedger[];
  unit: string;
  number: number;
  budget: number;
  date: string;
  result: AllocationRoundResult;
  applied: RoundApplied;
  now: string;
}

/**
 * The round record_round saves, or why not (in a sentence). Shared with
 * its confirm line, so the card reads the rules the write does.
 */
async function planRound(
  store: GameStore,
  params: RecordRoundInput,
  onServer: boolean
): Promise<RoundPlan | { reason: string }> {
  const [rows, game, allRounds] = await Promise.all([store.rows(), store.game(), store.rounds()]);
  const features = rows.map(featureLedger);
  const unit = unitOf(game);
  const rounds = gameRounds(allRounds);
  const next = nextRound(features, game, rounds);
  if (!next.sheet || next.budget === null) {
    return { reason: next.blocked ?? "The round can't run." };
  }
  // The page's rule: backdatable, never in the future, never before the
  // game's last round (rounds follow each other). The server's day (UTC on
  // a typical deploy) isn't the user's: allow the day after it.
  const today = todayLocalISO();
  const earliest = rounds[0]?.date ?? null;
  const date = params.date ?? (earliest && earliest > today ? earliest : today);
  const dayProblem = roundDayProblem(date, onServer ? addDays(today, 1) : today, earliest);
  if (dayProblem) return { reason: dayProblem };
  const sheet = next.sheet;
  const offered = new Set(sheet.items.map((x) => x.id));
  const unknown = Object.keys(params.totals).filter((id) => !offered.has(id));
  if (unknown.length > 0) {
    return { reason: `Not in this round (funded, unpriced or unknown): ${unknown.join(", ")}.` };
  }
  const totals = sheet.items.map((x) => params.totals[x.id] ?? 0);
  const tally = foldAllocationTotals(
    emptyAllocationTally("agent", sheet),
    totals,
    params.players,
    sheet
  );
  if (!tally) {
    return {
      reason: `These totals can't come from ${params.players} people with ${next.budget} each: each feature takes at most ${params.players} × what it still needs (or the budget), and the totals add up to at least ${params.players} and at most ${params.players} × ${next.budget}.`,
    };
  }
  const minN = MIN_SAMPLE.anonymous;
  const revealed = revealAllocation(tally, minN);
  const now = new Date().toISOString();
  const result = revealed
    ? toAllocationResult(sheet, revealed, {
        tool: "buy-a-feature",
        roundId: `tally-${Date.now().toString(36)}`,
        closedAt: now,
        minN,
        ballots: params.players,
        source: "facilitator",
        spreadKnown: false,
      })
    : null;
  if (!result) return { reason: `Results need ${minN} people.` };
  const applied = applyAllocationRound(features, result);
  const problem = roundPoolProblem(applied, pool(game, features), unit);
  if (problem) return { reason: problem };
  return {
    rows,
    features,
    unit,
    number: next.number,
    budget: next.budget,
    date,
    result,
    applied,
    now,
  };
}

async function recordRound(store: GameStore, params: RecordRoundInput, onServer: boolean) {
  const plan = await planRound(store, params, onServer);
  if ("reason" in plan) return { saved: false, reason: plan.reason };
  const { rows, features, unit, date, result, applied, now } = plan;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const changed = Array.from(applied.next).flatMap(([id, raised]) => {
    const row = byId.get(id);
    return row ? [withRaised(row, raised, now)] : [];
  });
  await store.putRows(changed);
  const round = allocationRoundFrom(result, { id: `allocationRound_${nanoid(8)}`, date });
  await store.putRound(round);
  const title = new Map(features.map((f) => [f.id, f.title]));
  return {
    saved: true,
    id: round.id,
    round: plan.number,
    date,
    budgetPerPlayer: plan.budget,
    spent: applied.spends,
    refunded: applied.refunded,
    funded: applied.funded.map((id) => ({ id, title: title.get(id) ?? id })),
    short: applied.short.map((s) => ({ id: s.id, title: title.get(s.id) ?? s.id, by: s.by })),
    outcome: roundOutcomeText(applied, features, unit),
  };
}

/**
 * record_round's confirm card line: the round by its number (and its day,
 * when one is given), how many players split their budget, and the
 * features the round funds, by their titles, never their ids ("No feature
 * funded yet" when it funds none). It reads record_round's own plan; null,
 * for the arguments read one by one, when record_round would refuse.
 */
async function recordRoundDetail(params: RecordRoundInput): Promise<string | null> {
  const plan = await planRound(browserStore, params, false);
  if ("reason" in plan) return null;
  const title = new Map(plan.features.map((f) => [f.id, f.title]));
  const funded = plan.applied.funded.map((id) => title.get(id) ?? "");
  const day = params.date ? dateWords(plan.date) : null;
  return detailLine([
    [day ? `Round ${plan.number}, ${day}` : `Round ${plan.number}`, ""],
    ["Players", String(params.players)],
    // A round's totals add up to at least one per player: it always spends.
    funded.length > 0 ? ["Funds", quotedList(funded)] : ["No feature funded yet", ""],
  ]);
}

registry.register({
  id: "tool.buy_a_feature.record_round",
  toolId: "tool.buy_a_feature",
  name: "record_round",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: recordRoundDetail,
  description:
    "Record a round whose totals were added up by hand (paper splits). Each player split the next round's budget (list_state nextRound.budgetPerPlayer: round 1 the budget per player, later the pool's leftover split evenly) across nextRound.features. Params: {totals: {featureId: whole total}, players (people who split, ≥3), date? (YYYY-MM-DD the round was held: backdatable, not in the future, not before the game's last round; default today)}. Each feature's total is capped at what it still needs, the rest goes back to the pool; a short feature keeps its pledge. Saved as a round with totals only (the spread isn't known for typed totals). Refused when the round can't run (nextRound.blocked), the date can't be used, the totals can't come from that many splits, or it would spend more than the pool has left. Returns {saved: true, id, round, date, budgetPerPlayer, spent, refunded, funded: {id, title}[], short: {id, title, by}[], outcome} or {saved: false, reason}.",
  paramsSchema: recordRoundParams,
  handler: (params) => recordRound(browserStore, params, false),
  mcpHandler: (params, ctx) => recordRound(serverStore(ctx.userId), params, true),
});

/* ── The product games ──────────────────────────────────────────────── */

const KIND_HT = "workspace:hypothesisTracker";
const KIND_ER = "workspace:epicRoadmap";

/** Where the product games live, and the targets their sends reach. */
interface GamesStore {
  list(): Promise<unknown[]>;
  get(id: string): Promise<unknown | null>;
  put(game: ProductGame): Promise<void>;
  /** The ids a route's targets have now, where its hand-off route finds them. */
  targetIds(route: HandoffRouteId): Promise<string[]>;
}

const isRow = (r: unknown): r is { id: string } =>
  typeof r === "object" && r !== null && typeof (r as { id?: unknown }).id === "string";
const rowIds = (rows: unknown): string[] =>
  Array.isArray(rows) ? rows.filter(isRow).map((r) => r.id) : [];
const listOf = (doc: unknown, key: string): unknown =>
  doc && typeof doc === "object" ? (doc as Record<string, unknown>)[key] : undefined;

const browserGames: GamesStore = {
  list: async () => ws().productGames ?? [],
  get: async (id) => (ws().productGames ?? []).find((g) => g.id === id) ?? null,
  put: async (game) => ws().upsertProductGame(game),
  targetIds: async (route) => {
    const w = ws();
    switch (route) {
      case "backlog-story":
        return rowIds(w.stories);
      case "epic":
        return rowIds((w.epicRoadmaps ?? []).find((d) => d.id === EPIC_ROADMAP_ID)?.epics);
      case "hypothesis":
        return rowIds(
          listOf(
            (w.hypothesisTrackers ?? []).find((d) => d.id === HYPOTHESIS_TRACKER_ID),
            "hypotheses"
          )
        );
      default:
        return [];
    }
  },
};

function serverGames(userId: string): GamesStore {
  return {
    list: () => serverListEntities<ProductGame>(userId, PRODUCT_GAME_KIND),
    get: (id) => serverGetEntity<ProductGame>(userId, PRODUCT_GAME_KIND, id),
    put: (game) => serverUpsertEntity(userId, PRODUCT_GAME_KIND, game),
    targetIds: async (route) => {
      switch (route) {
        case "backlog-story":
          return rowIds(await serverListEntities(userId, KIND_STORY));
        case "epic":
          return rowIds(
            (await serverGetEntity<EpicRoadmap>(userId, KIND_ER, EPIC_ROADMAP_ID))?.epics
          );
        case "hypothesis":
          return rowIds(
            listOf(await serverGetEntity(userId, KIND_HT, HYPOTHESIS_TRACKER_ID), "hypotheses")
          );
        default:
          return [];
      }
    },
  };
}

/**
 * Which of an item's links still reach their target, as the page reads
 * them: one whose target was deleted can be sent again, so it doesn't count
 * as sent. Each route's targets are read once, and only when something was
 * sent on it.
 */
async function liveRoutes(
  store: GamesStore,
  games: readonly ProductGame[]
): Promise<(links: readonly HandoffLink[] | undefined) => HandoffRouteId[]> {
  const routes = new Set<HandoffRouteId>();
  for (const g of games) {
    for (const item of gameItems(g)) for (const l of item.sentTo) routes.add(l.route);
    for (const t of g.themes ?? []) for (const l of themeLinks(t) ?? []) routes.add(l.route);
  }
  const ids = new Map(
    await Promise.all(
      Array.from(routes, async (r) => [r, new Set(await store.targetIds(r))] as const)
    )
  );
  return (links) =>
    (links ?? []).filter((l) => ids.get(l.route)?.has(l.targetId)).map((l) => l.route);
}

async function listProductGames(store: GamesStore) {
  const games = readProductGames(await store.list());
  const sentOn = await liveRoutes(store, games);
  return {
    total: games.filter((g) => !isExampleId(g.id)).length,
    games: games.map((g) => ({
      id: g.id,
      example: isExampleId(g.id),
      kind: g.kind,
      kindName: PRODUCT_GAME_NAMES[g.kind],
      title: g.title,
      question: g.question ?? null,
      date: g.date ?? null,
      status: g.status,
      finishedAt: g.finishedAt ?? null,
      branches: (g.branches ?? []).map((b) => ({ id: b.id, label: b.label })),
      boxes: (g.boxes ?? []).map((b, i) => ({
        id: b.id,
        number: i + 1,
        team: b.team,
        name: boxName(b),
        tagline: b.sections.tagline?.[0]?.text ?? null,
        picture: b.sections.picture?.[0]?.text ?? null,
      })),
      items: gameItems(g).map((item) => {
        const leaf = g.kind === "tree" ? (g.leaves ?? []).find((l) => l.id === item.id) : undefined;
        return {
          id: item.id,
          text: item.text,
          ring: item.ring,
          branch: leaf ? branchOf(g, leaf) : null,
          box: item.box,
          side: item.side,
          votes: item.votes,
          sentTo: sentOn(item.sentTo),
        };
      }),
      themes: (g.themes ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        answerIds: t.answerIds,
        sentTo: sentOn(themeLinks(t)),
      })),
      updatedAt: g.updatedAt,
    })),
  };
}

registry.register({
  id: "tool.buy_a_feature.list_product_games",
  toolId: "tool.buy_a_feature",
  name: "list_product_games",
  category: "read",
  description:
    "List the product games beside Buy-a-Feature (feature trees, box games and future look-backs), newest first. Returns {total (example games left out), games: {id, example, kind: tree|box|future, kindName, title (the product), question|null (a look-back's), date|null (a look-back's day in the future), status: open|finished, finishedAt|null, branches: {id, label}[] (a tree's rows), boxes: {id, number, team, name, tagline|null, picture|null}[], items: {id, text, ring: roots|trunk|near|later|someday|off|null (null: not placed yet), branch (its label)|null, box (its id)|null, side: front|back|null, votes, sentTo: the routes whose target still exists}[] (a tree's leaves, the points on each box, or a look-back's answers), themes: {id, name, answerIds, sentTo}[], updatedAt}[]}. Example games are listed and marked.",
  paramsSchema: z.object({}),
  handler: () => listProductGames(browserGames),
  mcpHandler: (_params, ctx) => listProductGames(serverGames(ctx.userId)),
});

/* ── start_product_game ─────────────────────────────────────────────── */

const startGameParams = z.object({
  kind: z
    .enum(PRODUCT_GAME_KINDS)
    .describe(
      "'tree' (a feature tree: ideas placed on rings from Roots to Someday), 'box' (design the box: each team designs and pitches a product box) or 'future' (a future look-back: what people imagine the product did for them)."
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(PRODUCT_TITLE_MAX)
    .describe("The product the game is about, e.g. 'Checkout app'."),
  question: z
    .string()
    .trim()
    .max(PRODUCT_QUESTION_MAX)
    .optional()
    .describe("A look-back's question. Default from the template, naming the product and the day."),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe(
      "A look-back's day in the future, YYYY-MM-DD: a real day after today (an impossible or past day is refused). Default a year from today; pass the user's local date."
    ),
});

/**
 * Today where the person is: in the tab, its own day; over MCP the earliest
 * day anywhere (UTC-12), so a day after today in the person's own time zone
 * is never refused (PastDay does the same the other way, with UTC+14).
 */
const todayFor = (inBrowser: boolean) =>
  inBrowser
    ? todayLocalISO()
    : new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);

async function startGame(
  store: GamesStore,
  params: z.infer<typeof startGameParams>,
  inBrowser: boolean
) {
  if (params.kind === "future" && params.date !== undefined) {
    const problem = lookBackDayProblem(params.date, todayFor(inBrowser));
    // A refusal reads as one in Amr's chat: `started: false` with its reason.
    if (problem) return { started: false as const, reason: problem };
  }
  const date = params.kind === "future" ? (params.date ?? aYearOn(todayLocalISO())) : undefined;
  const game = newProductGame(params.kind, {
    title: params.title,
    ...(params.question ? { question: params.question } : {}),
    ...(date ? { date } : {}),
    now: new Date().toISOString(),
  });
  await store.put(game);
  // The page opens it, or says so while a live room is open on another game.
  if (inBrowser) productGameStarted(game.id);
  return { started: true as const, gameId: game.id };
}

registry.register({
  id: "tool.buy_a_feature.start_product_game",
  toolId: "tool.buy_a_feature",
  name: "start_product_game",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a product game beside Buy-a-Feature, open and empty: a feature tree, a box game or a future look-back. Params: {kind: tree|box|future, title (the product, ≤200), question? (a look-back's, ≤280), date? (a look-back's day in the future, YYYY-MM-DD: a real day after today)}. Returns {started: true, gameId}, or {started: false, reason} when a look-back's date isn't a calendar day or isn't after today. Fill it with add_product_game_items (and set_box for a box game). On the page it opens, or, while a live room is open on another game, waits in the games list.",
  paramsSchema: startGameParams,
  handler: (params) => startGame(browserGames, params, true),
  mcpHandler: (params, ctx) => startGame(serverGames(ctx.userId), params, false),
});

/* ── add_product_game_items ─────────────────────────────────────────── */

type GameRefusal = "not_found" | "example" | "finished" | "wrong_kind" | "full" | "too_large";

/** The game to write, or why not. */
async function writableGame(
  store: GamesStore,
  id: string
): Promise<{ game: ProductGame } | { reason: GameRefusal }> {
  const game = readProductGame(await store.get(id));
  if (!game) return { reason: "not_found" };
  if (isExampleId(game.id)) return { reason: "example" };
  if (game.status === "finished") return { reason: "finished" };
  return { game };
}

/** A changed game stamped as putGame writes it. */
const stampedGame = (game: ProductGame): ProductGame => ({
  ...game,
  updatedAt: new Date().toISOString(),
});

/** Whether a changed game still fits its row once stamped (putGame refuses one that doesn't). */
const gameFits = (game: ProductGame) => jsonBytes(stampedGame(game)) <= ENTITY_ROW_MAX_BYTES;

/** Write a changed game, stamped, unless it would pass the row's size. */
async function putGame(store: GamesStore, game: ProductGame): Promise<boolean> {
  if (!gameFits(game)) return false;
  await store.put(stampedGame(game));
  return true;
}

const ItemParam = z.object({
  text: z.string().trim().min(1).max(PRODUCT_ANSWER_MAX),
  ring: z
    .enum(TREE_RINGS)
    .nullable()
    .optional()
    .describe("A tree's leaf: the ring it goes on (omit or null: Not placed yet)."),
  branch: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe("A tree's leaf: its branch, by id or label (default the first branch)."),
  box: z.string().min(1).max(64).optional().describe("A box game's point: the box's id."),
  side: z
    .enum(["front", "back"])
    .optional()
    .describe(
      "A box game's point: the front (the big reasons) or the back (the details). Default front."
    ),
});

const addItemsParams = z.object({
  gameId: z.string().min(1).describe("The game's id (see list_product_games)."),
  items: z.array(ItemParam).min(1).max(10),
});

/** Whether an item names a field the game's kind doesn't take. */
function wrongKind(kind: ProductGame["kind"], i: z.infer<typeof ItemParam>): boolean {
  const ringed = (i.ring !== undefined && i.ring !== null) || i.branch !== undefined;
  const boxed = i.box !== undefined || i.side !== undefined;
  if (kind === "tree") return boxed;
  if (kind === "box") return ringed;
  return ringed || boxed;
}

type AddItemsInput = z.infer<typeof addItemsParams>;

/**
 * The game with add_product_game_items' items in, the ids of those that
 * went in (in the order asked) and why any didn't, or why none could
 * (`refused`). Shared with its confirm line, so the card reads the rules
 * the write does.
 */
function planItems(
  found: Awaited<ReturnType<typeof writableGame>>,
  params: AddItemsInput
): { game: ProductGame; ids: string[]; reason?: GameRefusal } | { refused: GameRefusal } {
  if (!("game" in found)) return { refused: found.reason };
  let game = found.game;
  if (params.items.some((i) => wrongKind(game.kind, i))) return { refused: "wrong_kind" };
  const ids: string[] = [];
  let reason: GameRefusal | undefined;
  if (game.kind === "tree") {
    for (const item of params.items) {
      const r = addLeaves(game, [item.text], { ring: item.ring ?? null, branch: item.branch });
      if (r.added.length > 0) {
        game = r.game;
        ids.push(...r.added);
      } else if (r.refused) {
        reason = r.refused.startsWith("There's no branch") ? "not_found" : "full";
      }
    }
  } else if (game.kind === "box") {
    for (const item of params.items) {
      const boxes = game.boxes ?? [];
      const box = item.box
        ? boxes.find((b) => b.id === item.box)
        : boxes.length === 1
          ? boxes[0]
          : undefined;
      if (!box) {
        reason = "not_found";
        continue;
      }
      const side: BoxSide = item.side ?? "front";
      const cur = box.sections[side] ?? [];
      const text = cutLine(item.text, BOX_SECTION_MAX[side]);
      if (!text || cur.some((p) => lineKey(p.text) === lineKey(text))) continue;
      if (cur.length >= BOX_SECTIONS[side].max) {
        reason = "full";
        continue;
      }
      const id = newPointId();
      const r = setBoxSection(game, box.id, side, [...cur, { id, text }]);
      if (r.refused) continue;
      game = r.game;
      ids.push(id);
    }
  } else {
    const r = addAnswers(
      game,
      params.items.map((i) => i.text)
    );
    game = r.game;
    ids.push(...r.added);
    if (r.refused) reason = "full";
  }
  if (ids.length > 0 && !gameFits(game)) return { refused: "too_large" };
  // Nothing in, for a reason (no such box, a full side): a refusal too.
  if (ids.length === 0 && reason) return { refused: reason };
  return { game, ids, ...(reason ? { reason } : {}) };
}

async function addItems(store: GamesStore, params: AddItemsInput) {
  const all = params.items.length;
  const plan = planItems(await writableGame(store, params.gameId), params);
  // A refusal reads as one in Amr's chat: `added: false` with its reason.
  if ("refused" in plan) return { added: false, skipped: all, reason: plan.refused };
  const { reason } = plan;
  const added = plan.ids.length;
  if (added > 0 && !(await putGame(store, plan.game))) {
    return { added: false, skipped: all, reason: "too_large" as GameRefusal };
  }
  return { added, skipped: all - added, ...(reason ? { reason } : {}) };
}

/** What a game's items are called, by its kind. */
const ITEMS_WORD: Readonly<Record<ProductGame["kind"], string>> = {
  tree: "Leaves",
  box: "Points",
  future: "Answers",
};

/**
 * add_product_game_items' confirm card line: the game by its kind's name
 * and its title ("Feature tree: “Checkout app”"), then the first items
 * that go in, quoted: leaves, a box's points or a look-back's answers. It
 * reads add_product_game_items' own plan ("Nothing new to add" when every
 * item is already there); null, for the arguments read one by one, when it
 * would refuse.
 */
async function addItemsDetail(params: AddItemsInput): Promise<string | null> {
  const plan = planItems(await writableGame(browserGames, params.gameId), params);
  if ("refused" in plan) return null;
  const text = new Map(gameItems(plan.game).map((i) => [i.id, i.text]));
  const texts = plan.ids.map((id) => text.get(id) ?? "");
  return detailLine([
    [PRODUCT_GAME_NAMES[plan.game.kind], quotedWords(plan.game.title)],
    texts.length > 0 ? [ITEMS_WORD[plan.game.kind], quotedList(texts)] : ["Nothing new to add", ""],
  ]);
}

registry.register({
  id: "tool.buy_a_feature.add_product_game_items",
  toolId: "tool.buy_a_feature",
  name: "add_product_game_items",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: addItemsDetail,
  description:
    "Add items to an open product game. Params: {gameId, items: {text (≤280), ring?, branch?, box?, side?}[] (1–10)}. A tree takes leaves: ring roots|trunk|near|later|someday|off, or none for Not placed yet; branch by id or label (default the first); text cut to 200. A box game takes points: box (its id; may be left out when there is one box) and side front (at most 5) or back (at most 8); text cut to 200. A look-back takes answers (text only). Blank and repeated lines are skipped. Returns {added (a count), skipped, reason?}, or {added: false, skipped, reason} when nothing could go in for a reason: not_found (no such game, box or branch), example (example games can't change), finished (reopen it on the page first), wrong_kind (a field the game's kind doesn't take), full (a tree holds 120 leaves, a look-back 60 answers, a side its points), too_large (the row would be too big to save).",
  paramsSchema: addItemsParams,
  handler: (params) => addItems(browserGames, params),
  mcpHandler: (params, ctx) => addItems(serverGames(ctx.userId), params),
});

/* ── move_leaf ──────────────────────────────────────────────────────── */

const moveLeafParams = z.object({
  gameId: z.string().min(1).describe("The tree's id."),
  leafId: z.string().min(1).describe("The leaf's id (list_product_games items)."),
  ring: z
    .enum(TREE_RINGS)
    .nullable()
    .describe(
      "The ring it goes to; off takes it off the tree (it keeps the ring it was on); null: Not placed yet."
    ),
  branch: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe("Its branch, by id or label (default the one it is on, else the first)."),
});

const placeOf = (game: ProductGame, leafId: string) => {
  const leaf = (game.leaves ?? []).find((l) => l.id === leafId);
  return leaf ? { ring: leafRing(leaf), branch: branchOf(game, leaf) } : null;
};

type MoveLeafInput = z.infer<typeof moveLeafParams>;

/**
 * The tree as it is and with the leaf moved, and the leaf, or why not (a
 * GameRefusal, or the board's reason in words). Shared with its confirm
 * line, so the card reads the rules the write does.
 */
function planMoveLeaf(
  found: Awaited<ReturnType<typeof writableGame>>,
  params: MoveLeafInput
): { game: ProductGame; next: ProductGame; leaf: ProductTreeLeaf } | { reason: string } {
  if (!("game" in found)) return { reason: found.reason };
  const game = found.game;
  if (game.kind !== "tree") return { reason: "wrong_kind" satisfies GameRefusal };
  const leaf = (game.leaves ?? []).find((l) => l.id === params.leafId);
  if (!leaf) return { reason: "not_found" satisfies GameRefusal };
  const r = moveLeaf(game, params.leafId, params.ring, params.branch);
  if (r.refused) return { reason: r.refused };
  if (r.game !== game && !gameFits(r.game)) return { reason: "too_large" satisfies GameRefusal };
  return { game, next: r.game, leaf };
}

async function moveLeafAction(store: GamesStore, params: MoveLeafInput) {
  const plan = planMoveLeaf(await writableGame(store, params.gameId), params);
  if ("reason" in plan) return { moved: false, reason: plan.reason };
  const { game, next } = plan;
  if (next !== game && !(await putGame(store, next))) {
    return { moved: false, reason: "too_large" as GameRefusal };
  }
  return { moved: true, from: placeOf(game, params.leafId), to: placeOf(next, params.leafId) };
}

/**
 * move_leaf's confirm card line, in the tree's words: the leaf by its
 * words, the ring it goes to as the board labels it ("Near", "Taken off",
 * or "Not placed yet" for the tray), and its branch by its label, never
 * the branch's id. It reads move_leaf's own plan; null, for the arguments
 * read one by one, when move_leaf would refuse.
 */
async function moveLeafDetail(params: MoveLeafInput): Promise<string | null> {
  const plan = planMoveLeaf(await writableGame(browserGames, params.gameId), params);
  if ("reason" in plan) return null;
  const leaf = (plan.next.leaves ?? []).find((l) => l.id === params.leafId) ?? plan.leaf;
  const ring = leafRing(leaf);
  const branch = branchOf(plan.next, leaf);
  const fields: DetailField[] = [
    ["Leaf", quotedWords(plan.leaf.text)],
    ring ? ["Ring", TREE_RING_LABELS[ring]] : [TREE_TRAY_LABEL, ""],
  ];
  if (branch) fields.push(["Branch", quotedWords(branch)]);
  return detailLine(fields);
}

registry.register({
  id: "tool.buy_a_feature.move_leaf",
  toolId: "tool.buy_a_feature",
  name: "move_leaf",
  category: "write",
  requiresConfirmation: false,
  confirmDetail: moveLeafDetail,
  description:
    "Move a leaf on an open feature tree. Params: {gameId, leafId, ring: roots|trunk|near|later|someday|off|null (null: Not placed yet), branch? (id or label)}. A leaf moved off a ring keeps the ring it was on (the page shows 'Taken off, was Near'). Returns {moved: true, from: {ring, branch}, to: {ring, branch}} or {moved: false, reason} (not_found, example, finished, wrong_kind, too_large, or the board's reason in words).",
  paramsSchema: moveLeafParams,
  handler: (params) => moveLeafAction(browserGames, params),
  mcpHandler: (params, ctx) => moveLeafAction(serverGames(ctx.userId), params),
});

/* ── set_box ────────────────────────────────────────────────────────── */

const setBoxParams = z.object({
  gameId: z.string().min(1).describe("The box game's id."),
  box: z.object({
    id: z.string().min(1).max(64).optional().describe("A box to change; omit to add a team's box."),
    team: z.string().trim().min(1).max(BOX_TEAM_MAX).describe("The team that made the box."),
    name: z
      .string()
      .trim()
      .max(BOX_SECTION_MAX.name)
      .describe("The product's name on the box (empty: none yet)."),
    tagline: z.string().trim().max(BOX_SECTION_MAX.tagline).optional(),
    picture: z
      .string()
      .trim()
      .max(BOX_SECTION_MAX.picture)
      .optional()
      .describe("What's on the front, in words."),
  }),
});

async function setBoxAction(store: GamesStore, params: z.infer<typeof setBoxParams>) {
  const found = await writableGame(store, params.gameId);
  if (!("game" in found)) return { set: false, reason: found.reason };
  if (found.game.kind !== "box") return { set: false, reason: "wrong_kind" as GameRefusal };
  const r = setBox(found.game, params.box);
  if (r.refused || !r.boxId) return { set: false, reason: r.refused ?? "not_found" };
  if (!(await putGame(store, r.game))) return { set: false, reason: "too_large" as GameRefusal };
  return { set: true, boxId: r.boxId };
}

registry.register({
  id: "tool.buy_a_feature.set_box",
  toolId: "tool.buy_a_feature",
  name: "set_box",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add a team's box to an open box game, or change one. Params: {gameId, box: {id? (omit to add one), team (≤60, one box a team), name (≤80), tagline? (≤140), picture? (≤200, what's on the front)}}. An empty name, tagline or picture clears it; the points stay (add them with add_product_game_items). Returns {set: true, boxId} or {set: false, reason}: full (a game holds 8 boxes), not_found, example, finished, wrong_kind, too_large, or why the team's name can't be used.",
  paramsSchema: setBoxParams,
  handler: (params) => setBoxAction(browserGames, params),
  mcpHandler: (params, ctx) => setBoxAction(serverGames(ctx.userId), params),
});
