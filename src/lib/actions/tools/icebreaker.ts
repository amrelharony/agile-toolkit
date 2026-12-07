/**
 * Ice Breaker — tool-local actions.
 *
 * Category: Ceremonies (the tools plan's phase 3, P3.9)
 * Agent surface: tool.icebreaker.*
 * Backing stores, read through their own normalisers:
 *   - the settings store `agile-toolkit:icebreaker` (favourites, uses, hide
 *     recent; lib/icebreaker/settings), read only;
 *   - the games store `agile-toolkit:icebreaker-games` (the team's
 *     line-ups, statements, bingo and drawing lists, escape results;
 *     lib/icebreaker/games-state), which `add_lines` writes;
 *   - the team's Would You Rather pairs: quiz banks with toolId
 *     "icebreaker" (workspace rows, `readQuizBanks`), read only here and
 *     written through workspace.quiz_bank.*.
 *
 *   1. list_state — favourites, the newest uses, the pair lists (counts) and
 *                   the team's other lists, the escape results (counts).
 *   2. suggest    — up to 5 activities that fit, with a link that opens
 *                   the activity or a game's setup (never starts one).
 *   3. add_lines  — add line-ups, statements, bingo words or drawing words.
 *
 * No room verb and no link verb: live rounds start only from the page (the
 * page also hosts the quiz room's own verbs), and nothing here reads a
 * room, a teller's statements or a game's names, which stay in the tab.
 * Every verb is open to a visitor's Amr: it acts on their own browser's
 * lists only. The page logs history, not these verbs.
 *
 * In the browser the verbs read and write the tool stores (rehydrated
 * first, so a write never replaces what was saved); over MCP they read the
 * synced copies with `serverGetUserStateBlob` and the workspace rows with
 * `serverListEntities`, and `add_lines` writes with `serverPatchUserStateBlob`,
 * running the same planner on the saved blob.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  serverGetUserStateBlob,
  serverListEntities,
  serverPatchUserStateBlob,
} from "../server-store";
import { icebreakers, type IceBreaker } from "@/lib/constants/icebreakers";
import {
  NO_FILTERS,
  filterIcebreakers,
  type Category,
  type Energy,
  type IcebreakerFilters,
} from "@/app/(tools)/icebreaker/filter";
import { MAX_HEADCOUNT, MIN_HEADCOUNT, peopleLabel } from "@/app/(tools)/icebreaker/sizes";
import {
  ICEBREAKER_SETTINGS_STORE_KEY,
  normalizeSettings,
  type IcebreakerSettings,
} from "@/lib/icebreaker/settings";
import { hydrateIcebreakerSettings, readIcebreakerSettings } from "@/lib/icebreaker/settings-store";
import {
  GAME_LISTS,
  ICEBREAKER_GAMES_STORE_KEY,
  ICEBREAKER_GAME_LIMITS as L,
  escapeLocksOpened,
  normalizeIcebreakerGames,
  planAddLines,
  type AddLinesPlan,
  type GameLineInput,
  type IcebreakerGamesState,
} from "@/lib/icebreaker/games-state";
import {
  hydrateIcebreakerGames,
  readIcebreakerGames,
  updateIcebreakerGames,
} from "@/lib/icebreaker/games-store";
import { PLAYABLE_BUILT, gameOfActivity, type IcebreakerGame } from "@/lib/icebreaker/games";
import { readQuizBanks } from "@/lib/quiz/bank";
import { QUIZ_BANK_KIND, type QuizBank } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

const TOOL = "tool.icebreaker";

/** What each verb that reads or writes the tool stores says about the MCP path. */
const MCP_NOTE =
  "Over MCP it is saved to the synced lists and an open /icebreaker page picks it up, unless that tab has a change of its own not saved yet, which then wins.";

/* ── Reading the three stores on either transport ─────────────────────── */

interface IcebreakerView {
  settings: IcebreakerSettings;
  games: IcebreakerGamesState;
  banks: QuizBank[];
}

async function browserView(): Promise<IcebreakerView> {
  await Promise.all([hydrateIcebreakerSettings(), hydrateIcebreakerGames()]);
  return {
    settings: readIcebreakerSettings(),
    games: readIcebreakerGames(),
    banks: readQuizBanks(useWorkspaceStore.getState().quizBanks ?? [], "icebreaker"),
  };
}

async function serverView(userId: string): Promise<IcebreakerView> {
  const [settings, games, banks] = await Promise.all([
    serverGetUserStateBlob(userId, ICEBREAKER_SETTINGS_STORE_KEY),
    serverGetUserStateBlob(userId, ICEBREAKER_GAMES_STORE_KEY),
    serverListEntities<QuizBank>(userId, QUIZ_BANK_KIND),
  ]);
  return {
    settings: normalizeSettings(settings),
    games: normalizeIcebreakerGames(games),
    banks: readQuizBanks(banks, "icebreaker"),
  };
}

const byId = new Map(icebreakers.map((ib) => [ib.id, ib]));

/** The first lines of a list, as Amr reads them back. */
const firstLines = (lines: string[]) => lines.slice(0, 5);

/* ── list_state ─────────────────────────────────────────────────────── */

function listState({ settings, games, banks }: IcebreakerView) {
  const uses = settings.used.filter((u) => !isExampleId(u.id));
  return {
    favourites: settings.favorites.map((id) => ({ id, name: byId.get(id)?.name ?? id })),
    recentUses: uses.slice(0, 20).map((u) => ({
      name: byId.get(u.icebreakerId)?.name ?? u.icebreakerId,
      day: todayLocalISO(new Date(u.usedAt)),
    })),
    hideRecent: settings.hideRecent,
    pairLists: banks
      .filter((b) => !isExampleId(b.id))
      .map((b) => ({
        id: b.id,
        title: b.title,
        pairs: b.questions.length,
        unchecked: b.questions.filter((q) => q.checked === false).length,
      })),
    lineups: {
      count: games.lineups.length,
      first: firstLines(games.lineups.map((x) => `${x.a} / ${x.b}`)),
    },
    statements: {
      count: games.statements.length,
      first: firstLines(games.statements.map((x) => x.text)),
    },
    bingoLists: games.bingoLists.map((b) => ({
      name: b.name,
      count: b.words.length,
      first: firstLines(b.words),
    })),
    drawWords: {
      count: games.drawWords.length,
      first: firstLines(games.drawWords.map((x) => x.text)),
    },
    escapeResults: games.escapeResults.map((r) => ({
      chainId: r.chainId,
      mode: r.mode,
      players: r.players,
      seconds: r.seconds,
      hints: r.hints,
      locksOpened: escapeLocksOpened(r),
      day: todayLocalISO(new Date(r.at)),
    })),
  };
}

registry.register({
  id: `${TOOL}.list_state`,
  toolId: TOOL,
  name: "list_state",
  category: "read",
  description:
    "What the Ice Breaker holds: {favourites: {id, name}[], recentUses (the newest 20: {name, day}), hideRecent, pairLists (the team's Would You Rather pair lists, quiz banks with toolId 'icebreaker': {id, title, pairs, unchecked (added by Amr, waiting for the page's Mark as checked)}[]), lineups and statements (Team Spectrum) and drawWords: {count, first (the first 5)}, bingoLists: {name, count, first}[], escapeResults ({chainId, mode, players, seconds, hints, locksOpened, day}[], counts only)}. Never a game's names or statements: those stay in the browser tab.",
  paramsSchema: z.object({}),
  handler: async () => listState(await browserView()),
  mcpHandler: async (_p, ctx) => listState(await serverView(ctx.userId)),
});

/* ── suggest ────────────────────────────────────────────────────────── */

const ENERGIES = ["low", "medium", "high"] as const satisfies readonly Energy[];
const CATEGORIES = [
  "question",
  "activity",
  "game",
  "creative",
  "agile",
] as const satisfies readonly Category[];

const suggestParams = z.object({
  people: z
    .number()
    .int()
    .min(MIN_HEADCOUNT)
    .max(MAX_HEADCOUNT)
    .optional()
    .describe("How many will play; absent: any size."),
  maxMinutes: z.number().int().min(1).max(60).optional().describe("At most this many minutes."),
  energy: z.enum(ENERGIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  playableOnly: z
    .boolean()
    .optional()
    .describe("Only the activities the page can play here (Play it here)."),
});

/** At most this many activities a suggestion names. */
export const SUGGEST_MAX = 5;

interface Suggestion {
  id: string;
  name: string;
  minutes: number;
  people: string;
  game?: IcebreakerGame;
  favourite: boolean;
  /** Opens the activity, or the game's setup: never starts a game or records a use. */
  path: string;
}

function suggest(view: IcebreakerView, params: z.infer<typeof suggestParams>, now: Date) {
  const filters: IcebreakerFilters = {
    ...NO_FILTERS,
    people: params.people ?? null,
    maxMinutes: params.maxMinutes ?? null,
    energy: params.energy ?? null,
    category: params.category ?? null,
    hideRecent: view.settings.hideRecent,
  };
  const { matches, hiddenRecent } = filterIcebreakers(icebreakers, filters, view.settings, now);
  const fav = new Set(view.settings.favorites);
  const fits = matches.filter((ib) => !params.playableOnly || gameOfActivity(ib.id));
  // Favourites first, then the catalog's order.
  const ordered = [...fits.filter((ib) => fav.has(ib.id)), ...fits.filter((ib) => !fav.has(ib.id))];
  const activities: Suggestion[] = ordered.slice(0, SUGGEST_MAX).map((ib: IceBreaker) => {
    const game = gameOfActivity(ib.id);
    return {
      id: ib.id,
      name: ib.name,
      minutes: ib.timeMinutes,
      people: peopleLabel(ib),
      ...(game ? { game } : {}),
      favourite: fav.has(ib.id),
      path: game ? `/icebreaker?play=${game}` : `/icebreaker?activity=${ib.id}`,
    };
  });
  return { activities, matching: fits.length, hiddenRecent: hiddenRecent.length };
}

registry.register({
  id: `${TOOL}.suggest`,
  toolId: TOOL,
  name: "suggest",
  category: "read",
  description: `Suggest up to ${SUGGEST_MAX} Ice Breaker activities that fit, favourites first, leaving out the ones used in the last two weeks when the page hides them. Params: {people? (${MIN_HEADCOUNT}-${MAX_HEADCOUNT}), maxMinutes?, energy? (low|medium|high), category? (question|activity|game|creative|agile), playableOnly? (only the ones the page can play here: ${PLAYABLE_BUILT.join(", ")})}. Returns {activities: {id, name, minutes, people, game?, favourite, path}[], matching, hiddenRecent}. A path opens the activity (/icebreaker?activity=<id>) or a game's setup (/icebreaker?play=<game>); it never starts a game or records a use.`,
  paramsSchema: suggestParams,
  handler: async (params) => suggest(await browserView(), params, new Date()),
  mcpHandler: async (params, ctx) => suggest(await serverView(ctx.userId), params, new Date()),
});

/* ── add_lines ──────────────────────────────────────────────────────── */

const lineSchema = z.union([
  z.string().max(200),
  z.object({ a: z.string().max(80), b: z.string().max(80) }),
]);

const addLinesParams = z.object({
  list: z
    .enum(GAME_LISTS)
    .describe(
      "lineup (Team Spectrum's two ends), statement (Team Spectrum's statements to agree with), bingo (a bingo word list) or draw (words to draw)."
    ),
  lines: z
    .array(lineSchema)
    .min(1)
    .max(L.addLines)
    .describe("The lines: text, or {a, b} with the two ends for a line-up."),
  listName: z
    .string()
    .max(L.bingoName)
    .optional()
    .describe("bingo only: the list the words go in, or a new list's name (it needs 9 words)."),
});

type AddLinesOut =
  | { added: false; reason: string }
  | {
      added: number;
      skipped: { line: string; why: string }[];
      list: (typeof GAME_LISTS)[number];
      bingoList?: string;
    };

function planFor(state: IcebreakerGamesState, params: z.infer<typeof addLinesParams>) {
  return planAddLines(state, params.list, params.lines as GameLineInput[], {
    listName: params.listName,
  });
}

function answer(
  plan: AddLinesPlan,
  params: z.infer<typeof addLinesParams>
): Exclude<AddLinesOut, { added: false }> {
  const bingo = plan.bingoListId
    ? plan.next.bingoLists.find((b) => b.id === plan.bingoListId)?.name
    : undefined;
  return {
    added: plan.added,
    skipped: plan.skipped,
    list: params.list,
    ...(bingo ? { bingoList: bingo } : {}),
  };
}

/** Said when the saved lists are past the size the server may grow them to. */
const TOO_LARGE =
  "The saved game lists are too big to change from here. Remove some lines on /icebreaker, then ask again.";

registry.register({
  id: `${TOOL}.add_lines`,
  toolId: TOOL,
  name: "add_lines",
  category: "write",
  description: `Add lines to one of the Ice Breaker's own game lists: Team Spectrum line-ups ({a, b}, each end up to ${L.lineupEnd} characters; at most ${L.lineups}) or statements (up to ${L.statement}; at most ${L.statements}), a bingo word list (words up to ${L.bingoWord}, ${L.bingoWordsMin}-${L.bingoWords} a list, at most ${L.bingoLists} lists) or drawing words (up to ${L.drawWord}; at most ${L.drawWords}). Params: {list, lines (1-${L.addLines}), listName? (bingo)}. A line already in the list (ignoring case), empty, too long or past a full list is skipped and reported. Returns {added (how many), skipped: {line, why}[], list, bingoList?} or {added: false, reason} when nothing new would go in, the list is full, a new bingo list has too few words or the lists would be too big. Would You Rather pairs go in a quiz bank with toolId 'icebreaker' through workspace.quiz_bank.*, and wait for the page's Mark as checked. ${MCP_NOTE}`,
  paramsSchema: addLinesParams,
  handler: async (params): Promise<AddLinesOut> => {
    await hydrateIcebreakerGames();
    const plan = planFor(readIcebreakerGames(), params);
    if ("refused" in plan) return { added: false, reason: plan.refused };
    updateIcebreakerGames(() => plan.next);
    return answer(plan, params);
  },
  mcpHandler: async (params, ctx): Promise<AddLinesOut> => {
    let out: AddLinesOut = { added: false, reason: "Nothing was added." };
    const result = await serverPatchUserStateBlob(ctx.userId, ICEBREAKER_GAMES_STORE_KEY, (raw) => {
      const plan = planFor(normalizeIcebreakerGames(raw), params);
      if ("refused" in plan) {
        out = { added: false, reason: plan.refused };
        return null;
      }
      out = answer(plan, params);
      return normalizeIcebreakerGames(plan.next);
    });
    if (!result.written && result.reason === "too_large")
      return { added: false, reason: TOO_LARGE };
    return out;
  },
});
