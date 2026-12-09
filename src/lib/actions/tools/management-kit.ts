/**
 * Management Kit — tool-local actions.
 *
 * Category: Performance & Career (tools plan, phase 3)
 *
 * Agent surface: tool.management_kit.*
 * Backing CRUD : workspace.delegation_board.* and workspace.team_value_set.*
 *                (create, list, update, delete). Delegation boards are
 *                "dlg_…", kind DELEGATION_BOARD_KIND.
 *
 *   1. list_state   — every delegation board with its decision areas, each
 *                     one's agreed level, check-again day (and whether it is
 *                     overdue), last round's totals and where it was sent;
 *                     the motivators' team views and, from 3 personal sorts,
 *                     their merged order; the team value sets with their
 *                     shortlists, agreed values and lines and, from 3
 *                     values sorts with a top five, how many top fives
 *                     hold each value. Example rows are listed and marked,
 *                     and left out of every count.
 *   2. create_board — a new board, with up to 20 decision areas.
 *   3. add_areas    — more decision areas on a board, within its 40.
 *   4. set_level    — agree an area's level (or clear it), and its
 *                     check-again day.
 *
 * Personal motivator and values sorts say what matters to one person, and
 * Amr is a model: they have no CRUD, and no verb returns a name, a
 * teammate's id or one person's order or piles, only how many there are
 * and, from 3 sorts, the team's merged view (as the page shows it). The
 * merged view and the counts are left out while a team view or set saved
 * from the sorts is close enough that the two would give one person's sort
 * away. Team views and value sets are team data. Merit Money saves
 * nothing, so there is nothing of it to read.
 *
 * Every write reads the board through lib/management-kit's reader, stamps
 * updatedAt as the page does, checks the row's size before it grows, and
 * refuses example boards ("example"). Sending to the Working Agreement and
 * live rounds stay on the page. An area's sentTo lists only routes whose
 * target is still there (the rule still in the agreement), as the page's
 * menu reads it. Nothing here reaches other people: every verb is the
 * visitor's own data. The page logs history, not these verbs.
 */

import { z } from "zod";
import { registry } from "../registry";
import {
  countWords,
  dateWords,
  detailLine,
  quotedList,
  quotedWords,
  type DetailField,
} from "../confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import {
  DELEGATION_BOARD_KIND,
  MANAGEMENT_KIT_MAX,
  MOTIVATOR_SORT_KIND,
  TEAM_VALUE_SET_KIND,
  TOOL_TEXT_MAX,
  VALUES_SORT_KIND,
  type DelegationArea,
  type DelegationBoard,
  type DelegationLevel,
  type HandoffLink,
  type HandoffRouteId,
  type MotivatorSort,
  type TeamValueSet,
} from "@/lib/stores/workspace-types";
import { levelDef, motivatorDef } from "@/lib/management-kit/decks";
import {
  mergeMotivatorSorts,
  mergedBesideTeamViews,
  rankedShortlist,
  splitSorts,
  teamOrder,
  topFiveCounts,
  topFiveCountsBesideSets,
  valueMeaning,
  valueName,
} from "@/lib/management-kit/sorts";
import {
  BOARD_DEFAULTS,
  addAreas,
  agreedCount,
  isCalendarDay,
  isOverdue,
  newAreaId,
  newBoard,
  newBoardId,
  fitsBoardRow,
  readDelegationBoards,
  readMotivatorSorts,
  readTeamValueSets,
  readValuesSorts,
  spreadOf,
  talkAbout,
  validateBoard,
  withLevel,
} from "@/lib/management-kit/model";
import { WA_ID, WA_KIND, normalizeAgreement } from "@/lib/working-agreement/model";
import { isExampleId } from "@/lib/utils/example-id";

const ws = () => useWorkspaceStore.getState();
const nowIso = () => new Date().toISOString();

/** Today in this runtime's own day (the browser's; the server's clock on MCP). */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Where the verbs read and write: the browser's store, or the user's rows on the server. */
interface Store {
  boards: () => Promise<unknown[]>;
  board: (id: string) => Promise<unknown | null>;
  put: (b: DelegationBoard) => Promise<void>;
  motivatorSorts: () => Promise<unknown[]>;
  valuesSorts: () => Promise<unknown[]>;
  valueSets: () => Promise<unknown[]>;
  /** The Working Agreement's rule ids, as its hand-off route finds them. */
  ruleIds: () => Promise<string[]>;
}

/** The agreement's rule ids, read as its route reads them (none when there is none). */
const ruleIdsOf = (raw: unknown): string[] =>
  raw ? normalizeAgreement(raw).rules.map((r) => r.id) : [];

const browserStore: Store = {
  boards: async () => ws().delegationBoards ?? [],
  board: async (id) => (ws().delegationBoards ?? []).find((b) => b?.id === id) ?? null,
  put: async (b) => ws().upsertDelegationBoard(b),
  motivatorSorts: async () => ws().motivatorSorts ?? [],
  valuesSorts: async () => ws().valuesSorts ?? [],
  valueSets: async () => ws().teamValueSets ?? [],
  ruleIds: async () => ruleIdsOf((ws().workingAgreements ?? []).find((d) => d.id === WA_ID)),
};

const serverStore = (userId: string): Store => ({
  boards: () => serverListEntities<DelegationBoard>(userId, DELEGATION_BOARD_KIND),
  board: (id) => serverGetEntity<DelegationBoard>(userId, DELEGATION_BOARD_KIND, id),
  put: async (b) => {
    await serverUpsertEntity<DelegationBoard>(userId, DELEGATION_BOARD_KIND, b);
  },
  motivatorSorts: () => serverListEntities(userId, MOTIVATOR_SORT_KIND),
  valuesSorts: () => serverListEntities(userId, VALUES_SORT_KIND),
  valueSets: () => serverListEntities(userId, TEAM_VALUE_SET_KIND),
  ruleIds: async () => ruleIdsOf(await serverGetEntity(userId, WA_KIND, WA_ID)),
});

const real = <T extends { id: string }>(rows: readonly T[]) =>
  rows.filter((r) => !isExampleId(r.id));

/** The routes an area was sent on whose target is still there: a rule deleted since can be sent again. */
const liveRoutes = (a: DelegationArea, rules: ReadonlySet<string>): HandoffRouteId[] =>
  (a.sentTo ?? [])
    .filter((l) => l.route === "agreement-rule" && rules.has(l.targetId))
    .map((l) => l.route);

function areaSummary(a: DelegationArea, day: string, rules: ReadonlySet<string>) {
  const def = a.level ? levelDef(a.level) : null;
  const round = a.lastRound;
  return {
    id: a.id,
    text: a.text,
    situation: a.situation ?? null,
    level: a.level ?? null,
    levelName: def?.label ?? null,
    levelMeaning: def?.meaning ?? null,
    agreedAt: a.agreedAt ?? null,
    reviewBy: a.reviewBy ?? null,
    overdue: isOverdue(a, day),
    note: a.note ?? null,
    lastRound: round
      ? {
          responses: round.responses,
          counts: round.counts,
          spread: spreadOf(round.counts),
          talkAbout: talkAbout(round.counts),
          at: round.at,
          source: round.source,
        }
      : null,
    sentTo: liveRoutes(a, rules),
  };
}

async function listState(store: Store) {
  const [rawBoards, rawMot, rawVals, rawSets, ruleIds] = await Promise.all([
    store.boards(),
    store.motivatorSorts(),
    store.valuesSorts(),
    store.valueSets(),
    store.ruleIds(),
  ]);
  const rules = new Set(ruleIds);
  const day = today();
  const boards = readDelegationBoards(rawBoards).sort((a, b) =>
    (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")
  );
  const realBoards = real(boards);
  return {
    totals: {
      boards: realBoards.length,
      areas: realBoards.reduce((n, b) => n + b.areas.length, 0),
      agreed: realBoards.reduce((n, b) => n + agreedCount(b), 0),
      overdue: realBoards.reduce((n, b) => n + b.areas.filter((a) => isOverdue(a, day)).length, 0),
    },
    boards: boards.map((b) => ({
      id: b.id,
      example: isExampleId(b.id),
      title: b.title,
      note: b.note ?? null,
      leader: b.leader,
      team: b.team,
      total: b.areas.length,
      agreed: agreedCount(b),
      areas: b.areas.map((a) => areaSummary(a, day, rules)),
      updatedAt: b.updatedAt,
    })),
    motivators: motivatorsState(readMotivatorSorts(rawMot)),
    values: valuesState(readValuesSorts(rawVals), readTeamValueSets(rawSets), rules),
  };
}

/** A card's title by id ("Mastery"). */
const motivatorTitle = (id: MotivatorSort["order"][number]) => motivatorDef(id).title;

/**
 * The motivators: how many personal sorts there are (never one of them),
 * the merged view from 3 up, and the team views (team data). The merged
 * view is left out while a team view saved from the sorts is close enough
 * that the two together would give one person's order away.
 */
function motivatorsState(sorts: MotivatorSort[]) {
  const { personal, team } = splitSorts(sorts);
  const merged = mergedBesideTeamViews(mergeMotivatorSorts(personal), team);
  return {
    personalSorts: real(personal).length,
    merged: merged
      ? {
          sorts: merged.sorts,
          order: merged.order.map((id) => ({
            id,
            title: motivatorTitle(id),
            averagePlace: merged.averagePlace[id],
          })),
        }
      : null,
    teamViews: team.map((s) => ({
      id: s.id,
      example: isExampleId(s.id),
      date: s.date,
      source: s.source ?? null,
      ballots: s.ballots ?? null,
      order: teamOrder(s).map((x) => ({
        id: x.id,
        title: motivatorTitle(x.id),
        averagePlace: x.averagePlace,
      })),
      change: s.change ?? null,
      changeBallots: s.changeBallots ?? null,
      changeCounts: s.changeCounts
        ? Object.fromEntries(
            Object.entries(s.changeCounts).map(([id, c]) => [
              id,
              { less: c[0], same: c[1], more: c[2] },
            ])
          )
        : null,
    })),
  };
}

/** Whether a line's rule is still in the Working Agreement. */
const sentLive = (links: readonly HandoffLink[] | undefined, rules: ReadonlySet<string>) =>
  (links ?? []).some((l) => l.route === "agreement-rule" && rules.has(l.targetId));

/**
 * The values: how many personal sorts there are, how many top fives hold
 * each deck value from 3 sorts with a top five up, and the team value sets
 * (team data). The counts are left out while a set's counts made from the
 * sorts are close enough that the two would give one person's top five away.
 */
function valuesState(
  sorts: ReturnType<typeof readValuesSorts>,
  sets: TeamValueSet[],
  rules: ReadonlySet<string>
) {
  const tally = topFiveCountsBesideSets(topFiveCounts(sorts), sets);
  return {
    personalSorts: real(sorts).length,
    topFiveCounts: tally ? { sorts: tally.sorts, counts: tally.counts } : null,
    sets: [...sets]
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
      .map((s) => ({
        id: s.id,
        example: isExampleId(s.id),
        title: s.title,
        note: s.note ?? null,
        date: s.date,
        source: s.source ?? null,
        ballots: s.ballots ?? null,
        shortlist: rankedShortlist(s).map((x) => ({
          id: x.id,
          name: valueName(x.id, s.custom),
          meaning: valueMeaning(x.id, s.custom) || null,
          points: s.points?.[x.id] ?? null,
          count: s.counts?.[x.id] ?? null,
        })),
        agreed: s.agreed.map((id) => ({ id, name: valueName(id, s.custom) })),
        agreedAt: s.agreedAt ?? null,
        lines: (s.lines ?? []).map((l) => ({
          id: l.id,
          valueId: l.valueId,
          value: valueName(l.valueId, s.custom),
          text: l.text,
          sent: sentLive(l.sentTo, rules),
        })),
      })),
  };
}

/** The board to write, or why not. */
async function writable(
  store: Store,
  id: string
): Promise<{ board: DelegationBoard } | { reason: "not_found" | "example" }> {
  const [b] = readDelegationBoards([await store.board(id)]);
  if (!b) return { reason: "not_found" };
  if (isExampleId(b.id)) return { reason: "example" };
  return { board: b };
}

// ──────── tool.management_kit.list_state ────────
registry.register({
  id: "tool.management_kit.list_state",
  toolId: "tool.management_kit",
  name: "list_state",
  category: "read",
  description:
    "Summarise the Management Kit, newest change first. Delegation boards list who decides what: each decision area's agreed level of say, 1 (the leader decides alone) to 7 (entirely the team's call). Returns {totals: {boards, areas, agreed, overdue} (examples left out), boards: {id, example (true for an example from Load example), title, note|null, leader, team (role labels), total, agreed, areas: {id, text, situation|null, level (1–7)|null, levelName|null, levelMeaning|null, agreedAt|null, reviewBy (YYYY-MM-DD, the day to check it again by)|null, overdue, note|null, lastRound: {responses, counts (7, how many picked each level, 1 first), spread: {low, high}|null, talkAbout (the picks spanned three levels or more), at, source ('room'|'facilitator')}|null, sentTo (the routes it was sent on whose target is still there; an area whose rule was deleted can be sent again)}[], updatedAt}[], motivators: {personalSorts (how many), merged: {sorts, order: {id, title, averagePlace}[] (most important first)}|null (only from 3 personal sorts, without names; null too while a team view made from the sorts is 1 or 2 sorts away, or as many but changed, as the two would give one person's order away), teamViews: {id, example, date, source ('room'|'facilitator'|'sorts'), ballots, order: {id, title, averagePlace}[], change|null, changeBallots|null, changeCounts: {<motivator id>: {less, same, more}}|null}[]}, values: {personalSorts (how many), topFiveCounts: {sorts, counts: {<value id>: how many top fives hold it}}|null (only from 3 sorts with a top five; null too while a set's counts made from the sorts are 1 or 2 sorts away, or as many but changed), sets: {id, example, title, note|null, date, source ('room'|'facilitator'|'sorts'|'hands')|null, ballots|null, shortlist: {id, name, meaning|null, points|null, count|null}[] (most first), agreed: {id, name}[], agreedAt|null, lines: {id, valueId, value, text, sent (its rule is still in the Working Agreement)}[]}[]}}. Personal sorts are counts only: never a name or one person's order. Edit or delete a board with workspace.delegation_board.*, team value sets with workspace.team_value_set.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

const CreateBoardParams = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(TOOL_TEXT_MAX.short)
    .describe("What the board is called, such as 'Checkout squad and its manager'."),
  note: z
    .string()
    .trim()
    .max(MANAGEMENT_KIT_MAX.boardNote)
    .optional()
    .describe("What the board is for."),
  leader: z
    .string()
    .trim()
    .max(MANAGEMENT_KIT_MAX.party)
    .optional()
    .describe("The leader's role, such as 'Product Owner' (default 'Manager')."),
  team: z
    .string()
    .trim()
    .max(MANAGEMENT_KIT_MAX.party)
    .optional()
    .describe("The team's role label (default 'Team')."),
  areas: z
    .array(z.string().trim().min(1).max(TOOL_TEXT_MAX.short))
    .max(20)
    .optional()
    .describe("Decision areas to start with, each a short phrase such as 'The release date'."),
});

async function createBoard(store: Store, params: z.infer<typeof CreateBoardParams>) {
  const checked = validateBoard({
    title: params.title,
    note: params.note ?? "",
    leader: params.leader || BOARD_DEFAULTS.leader,
    team: params.team || BOARD_DEFAULTS.team,
  });
  if (!checked.ok) {
    return { created: false as const, reason: Object.values(checked.errors).join(" ") };
  }
  const now = nowIso();
  const blank = newBoard(checked.values, newBoardId(), now);
  const { board, added } = addAreas(
    blank,
    (params.areas ?? []).map((text) => ({ text })),
    newAreaId,
    now
  );
  await store.put(board);
  return { created: true as const, boardId: board.id, areas: added.length };
}

// ──────── tool.management_kit.create_board ────────
registry.register({
  id: "tool.management_kit.create_board",
  toolId: "tool.management_kit",
  name: "create_board",
  category: "write",
  requiresConfirmation: false,
  description:
    "Start a delegation board: who decides what between a leader and a team, with up to 20 decision areas to begin (a repeated one is skipped). Leader and team are role labels, never people's names. Returns {created: true, boardId, areas (how many were added)} or {created: false, reason}. Add more with add_areas; the team picks each level on the page.",
  paramsSchema: CreateBoardParams,
  handler: (params) => createBoard(browserStore, params),
  mcpHandler: (params, ctx) => createBoard(serverStore(ctx.userId), params),
});

const AddAreasParams = z.object({
  boardId: z.string().min(1).describe("The board's id (see list_state)."),
  areas: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .min(1)
          .max(TOOL_TEXT_MAX.short)
          .describe("The decision area, a short phrase."),
        situation: z
          .string()
          .trim()
          .max(MANAGEMENT_KIT_MAX.situation)
          .optional()
          .describe("A concrete case to play the round on."),
      })
    )
    .min(1)
    .max(20),
});

type AddReason = "not_found" | "example" | "full" | "too_big" | "nothing_new";

type AddAreasInput = z.infer<typeof AddAreasParams>;

/**
 * The board add_areas saves, or why not: the board as it is, and the areas
 * added to it (a repeated one or one past its 40 left out). Shared with its
 * confirm line, so the card reads the rules the write does.
 */
async function planAddAreas(store: Store, params: AddAreasInput) {
  const found = await writable(store, params.boardId);
  if (!("board" in found)) return { added: false as const, reason: found.reason as AddReason };
  const b = found.board;
  if (b.areas.length >= MANAGEMENT_KIT_MAX.areas) {
    return { added: false as const, reason: "full" as AddReason };
  }
  const result = addAreas(b, params.areas, newAreaId, nowIso());
  if (result.added.length === 0) {
    return {
      added: false as const,
      reason: (result.full > 0 ? "full" : "nothing_new") as AddReason,
    };
  }
  if (!fitsBoardRow(result.board)) return { added: false as const, reason: "too_big" as AddReason };
  return { board: b, result };
}

/**
 * add_areas' confirm card line: the board by its title, the areas it adds
 * by their words, and how many are left out ("Board: “Checkout squad” ·
 * Areas: “Which tools we use”, “Who we hire” · 1 area skipped"). It reads
 * add_areas' own plan; null, for the arguments read one by one, when
 * add_areas would refuse.
 */
async function addAreasDetail(params: AddAreasInput): Promise<string | null> {
  const plan = await planAddAreas(browserStore, params);
  if ("reason" in plan) return null;
  const skipped = params.areas.length - plan.result.added.length;
  const fields: DetailField[] = [
    ["Board", quotedWords(plan.board.title)],
    ["Areas", quotedList(plan.result.added.map((a) => a.text))],
  ];
  if (skipped > 0) fields.push(["", `${countWords(skipped, "area")} skipped`]);
  return detailLine(fields);
}

async function addAreasVerb(store: Store, params: AddAreasInput) {
  const plan = await planAddAreas(store, params);
  if ("reason" in plan) return plan;
  const { result } = plan;
  await store.put(result.board);
  return {
    added: true as const,
    count: result.added.length,
    skipped: params.areas.length - result.added.length,
  };
}

// ──────── tool.management_kit.add_areas ────────
registry.register({
  id: "tool.management_kit.add_areas",
  toolId: "tool.management_kit",
  name: "add_areas",
  category: "write",
  requiresConfirmation: false,
  description:
    "Add decision areas to a delegation board, up to its 40; an area it already has is skipped. Never sets a level: the team picks those. Returns {added: true, count, skipped}, or {added: false, reason: 'not_found' | 'example' (example boards aren't changed) | 'full' | 'too_big' | 'nothing_new' (every area was already there)}.",
  paramsSchema: AddAreasParams,
  confirmDetail: addAreasDetail,
  handler: (params) => addAreasVerb(browserStore, params),
  mcpHandler: (params, ctx) => addAreasVerb(serverStore(ctx.userId), params),
});

const SetLevelParams = z.object({
  boardId: z.string().min(1).describe("The board's id (see list_state)."),
  areaId: z.string().min(1).describe("The decision area's id (see list_state)."),
  level: z
    .union([z.literal([1, 2, 3, 4, 5, 6, 7]), z.null()])
    .describe(
      "The agreed level, 1 (the leader decides alone) to 7 (entirely the team's call), or null to clear it."
    ),
  reviewBy: z
    .string()
    .nullable()
    .optional()
    .describe("The day to check it again by, YYYY-MM-DD, or null to remove it."),
});

type SetReason = "not_found" | "example" | "bad_date" | "too_big";

type SetLevelInput = z.infer<typeof SetLevelParams>;

/**
 * The board set_level saves, or why not: the area as it is, and the board
 * with its level and check-again day set. Shared with its confirm line, so
 * the card reads the rules the write does.
 */
async function planSetLevel(store: Store, params: SetLevelInput) {
  const found = await writable(store, params.boardId);
  if (!("board" in found)) return { set: false as const, reason: found.reason as SetReason };
  const b = found.board;
  const area = b.areas.find((a) => a.id === params.areaId);
  if (!area) return { set: false as const, reason: "not_found" as SetReason };
  if (typeof params.reviewBy === "string" && !isCalendarDay(params.reviewBy)) {
    return { set: false as const, reason: "bad_date" as SetReason };
  }
  const level = params.level as DelegationLevel | null;
  const next = withLevel(b, params.areaId, level, nowIso(), params.reviewBy);
  if (!fitsBoardRow(next)) return { set: false as const, reason: "too_big" as SetReason };
  return { area, next };
}

async function setLevel(store: Store, params: SetLevelInput) {
  const plan = await planSetLevel(store, params);
  if ("reason" in plan) return plan;
  const { next } = plan;
  await store.put(next);
  const area = next.areas.find((a) => a.id === params.areaId);
  return {
    set: true as const,
    level: area?.level ?? null,
    levelName: area?.level ? levelDef(area.level).label : null,
    reviewBy: area?.reviewBy ?? null,
  };
}

/**
 * set_level's confirm card line: the decision area by its words, the level
 * by its label as the page and set_level's levelName give it ("Level: 4
 * Agree: one decision, made jointly"), never its number alone, and the
 * check-again day; a null level reads "Clears the level" (its day goes with
 * it), a null day "Clears the check-again day". It reads set_level's own
 * plan; null, for the arguments read one by one, when set_level would
 * refuse.
 */
async function setLevelDetail(params: SetLevelInput): Promise<string | null> {
  const plan = await planSetLevel(browserStore, params);
  if ("reason" in plan) return null;
  const now = plan.next.areas.find((a) => a.id === params.areaId);
  const fields: DetailField[] = [["Area", quotedWords(plan.area.text)]];
  if (!now?.level) fields.push(["Clears the level", ""]);
  else {
    fields.push(["Level", levelDef(now.level).label]);
    if (params.reviewBy !== undefined) {
      const day = now.reviewBy ? dateWords(now.reviewBy) : null;
      fields.push(day ? ["Check again by", day] : ["Clears the check-again day", ""]);
    }
  }
  return detailLine(fields);
}

// ──────── tool.management_kit.set_level ────────
registry.register({
  id: "tool.management_kit.set_level",
  toolId: "tool.management_kit",
  name: "set_level",
  category: "write",
  requiresConfirmation: false,
  description:
    "Agree a decision area's level of say once the team has (1 the leader decides alone … 7 entirely the team's call), with the day to check it again by; level null clears it. The level before goes into the area's history, as the page keeps it. Returns {set: true, level, levelName, reviewBy}, or {set: false, reason: 'not_found' | 'example' (example boards aren't changed) | 'bad_date' (reviewBy isn't a day on the calendar) | 'too_big'}.",
  paramsSchema: SetLevelParams,
  confirmDetail: setLevelDetail,
  handler: (params) => setLevel(browserStore, params),
  mcpHandler: (params, ctx) => setLevel(serverStore(ctx.userId), params),
});
