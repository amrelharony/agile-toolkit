/**
 * Retrospective — tool-local actions.
 *
 * Category: Ceremonies (squad S3 — team retrospective board)
 *
 * Agent surface: tool.retro.*
 * Backing CRUD : workspace.retro_board.* (auto-generated). The current
 *                board is one RetroBoard under a fixed id (retro:current);
 *                past retros are archived copies (retro:<time>).
 *
 *   1. list_state — board phase with the page's step name and hint
 *                   (lib/retro/phases), the cards counted as the page draws
 *                   them (lib/retro/cards: the header's count, grouped and
 *                   never-drawn cards, each column's badge), vote totals,
 *                   action items, example cards, and the top-voted cards in
 *                   one read; the sprint
 *                   the board looks back on (with no board, the one start
 *                   would) and, for it, the facts the page opens with
 *                   (lib/retro/facts) and the one format they call for
 *                   (lib/retro/suggest); plus the previous retro's action
 *                   items (previousActions), with whether each was carried
 *                   over, done, and where it was sent.
 *   2. start      — start the current board in a format, or in 2 to 6 columns
 *                   of the agent's own (a custom format, lib/retro/custom-
 *                   format), with 3, 5 or 8 votes each, looking back on a
 *                   sprint (when not given, `nextRetroSprint`: the one whose
 *                   retro window holds today, of those whose retro isn't
 *                   archived yet), as the page's format picker does.
 *   3. set_sprint — say which sprint the current board looks back on.
 *   4. set_votes  — the current board's Votes each (3, 5 or 8).
 *   5. add_card   — append a card to a column (the verb an agent uses to
 *                   seed a board).
 *   6. surprise_me — a random plan for the next retro (lib/retro/surprise):
 *                   a format the last three retros didn't use, an opening
 *                   and a closing activity. Reads only.
 *
 * Entity kind is "workspace:retroBoard" (camelCase via kindFromToolId),
 * matching the browser sync engine so MCP-written cards round-trip.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import type {
  HandoffLink,
  Impediment,
  KanbanBoard,
  Kudos,
  MoodEntry,
  MoodPulse,
  RetroBoard,
  RetroCard,
  Sprint,
  SprintGoal,
  Story,
} from "@/lib/stores/workspace-types";
import { MOOD_PULSE_KIND } from "@/lib/stores/workspace-types";
import { retroFormats, type RetroFormat } from "@/lib/constants/retro-formats";
import { todayIso } from "@/lib/sprints/series";
import {
  RETRO_CARD_MAX,
  RETRO_CURRENT_ID,
  RETRO_VOTE_OPTIONS,
  blankRetroBoard,
  boardSprintId,
  newestArchivedRetro,
  nextRetroSprint,
  retroVotes,
  type RetroVotes,
} from "@/lib/retro/board";
import {
  CUSTOM_COLUMNS_MAX,
  CUSTOM_COLUMNS_MIN,
  customFormatFrom,
  newCustomFormatId,
  validateCustomFormat,
} from "@/lib/retro/custom-format";
import {
  drawnCards,
  isGrouped,
  retroCardCounts,
  voteCount,
  type RetroColumnCount,
} from "@/lib/retro/cards";
import { detailLine, quotedWords } from "../confirm-words";
import { PHASE_STEPS, phaseDescription, phaseLabel, phaseStep } from "@/lib/retro/phases";
import { retroFacts } from "@/lib/retro/facts";
import { targetDoneIn } from "@/lib/retro/actions";
import { sprintOver, suggestFormat } from "@/lib/retro/suggest";
import {
  formatsFromBoards,
  recentFormatIds,
  surpriseCandidates,
  surprisePlan,
  type RetroActivity,
} from "@/lib/retro/surprise";
import { createRng } from "@/lib/utils/random";
import { hasExampleItems } from "@/lib/utils/example-id";

const KIND_RETRO = "workspace:retroBoard";

const ws = () => useWorkspaceStore.getState();

/** What the retro actions read and write, in the browser or on the server. */
interface RetroStore {
  getBoard: (id: string) => Promise<RetroBoard | null>;
  listBoards: () => Promise<RetroBoard[]>;
  putBoard: (board: RetroBoard) => Promise<void>;
  listSprints: () => Promise<Sprint[]>;
  /** The rest of what the facts read. */
  factsInput: () => Promise<{
    stories: Story[];
    goals: SprintGoal[];
    impediments: Impediment[];
    moodEntries: MoodEntry[];
    moodPulses: MoodPulse[];
    kudos: Kudos[];
    /** Read only to tell whether a retro action sent to the Flow board is done. */
    kanbanBoards: KanbanBoard[];
  }>;
}

const browserStore: RetroStore = {
  getBoard: async (id) => (ws().retroBoards ?? []).find((b) => b.id === id) ?? null,
  listBoards: async () => ws().retroBoards ?? [],
  putBoard: async (board) => ws().upsertRetroBoard(board),
  listSprints: async () => ws().sprints ?? [],
  factsInput: async () => {
    const s = ws();
    return {
      stories: s.stories ?? [],
      goals: s.sprintGoals ?? [],
      impediments: s.impediments ?? [],
      moodEntries: s.moodEntries ?? [],
      moodPulses: s.moodPulses ?? [],
      kudos: s.kudos ?? [],
      kanbanBoards: s.kanbanBoards ?? [],
    };
  },
};

const serverStore = (userId: string): RetroStore => ({
  getBoard: (id) => serverGetEntity<RetroBoard>(userId, KIND_RETRO, id),
  listBoards: () => serverListEntities<RetroBoard>(userId, KIND_RETRO),
  putBoard: async (board) => {
    await serverUpsertEntity<RetroBoard>(userId, KIND_RETRO, board);
  },
  listSprints: () => serverListEntities<Sprint>(userId, "workspace:sprint"),
  factsInput: async () => {
    const [stories, goals, impediments, moodEntries, moodPulses, kudos, kanbanBoards] =
      await Promise.all([
        serverListEntities<Story>(userId, "workspace:story"),
        serverListEntities<SprintGoal>(userId, "workspace:sprintGoal"),
        serverListEntities<Impediment>(userId, "workspace:impediment"),
        serverListEntities<MoodEntry>(userId, "workspace:moodEntry"),
        serverListEntities<MoodPulse>(userId, MOOD_PULSE_KIND),
        serverListEntities<Kudos>(userId, "workspace:kudos"),
        serverListEntities<KanbanBoard>(userId, "workspace:kanbanBoard"),
      ]);
    return { stories, goals, impediments, moodEntries, moodPulses, kudos, kanbanBoards };
  },
});

/**
 * The most undrawn cards list_state names, and how much of each one's text.
 * A board whose format changed can hold many; the cap keeps them from
 * pushing the rest of the result past the visitor chat's cut of a result.
 */
const UNDRAWN_LIST_MAX = 10;
const UNDRAWN_TEXT_MAX = 100;

/** A card's text cut to `max` characters, by code points, so an emoji is never cut in half. */
function cut(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length > max
    ? `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`
    : text;
}

/** The column's name on the board, or null for a key its format doesn't have. */
function columnLabel(board: RetroBoard, columnKey: string): string | null {
  return (board.format?.columns ?? []).find((c) => c.key === columnKey)?.label ?? null;
}

type TopVoted = {
  id: string;
  text: string;
  votes: number;
  columnKey: string;
  label: string | null;
  /** The card it is drawn under; null for a card at the top of its column. */
  groupedWith: string | null;
  /** False for a card stored but never drawn (one of `undrawn`). */
  drawn: boolean;
};
type Undrawn = { id: string; text: string; columnKey: string };

/**
 * Build the board summary. Shared by browser + MCP paths. The counts and the
 * phase come first: the visitor chat keeps the start of a long result.
 */
function summarize(board: RetroBoard | null) {
  if (!board) {
    return {
      exists: false,
      formatId: null,
      columns: [] as { key: string; label: string }[],
      votesPerPerson: null,
      phase: null,
      phaseLabel: null,
      phaseStep: null,
      phaseSteps: PHASE_STEPS,
      phaseHint: null,
      sprintId: null,
      totalCards: 0,
      topLevelCards: 0,
      groupedCards: 0,
      undrawnCards: 0,
      totalVotes: 0,
      actionItems: 0,
      example: false,
      exampleCards: 0,
      byColumn: [] as RetroColumnCount[],
      undrawn: [] as Undrawn[],
      topVoted: [] as TopVoted[],
    };
  }
  const cards = board.cards ?? [];
  // The page header's count and the columns' badges, by the page's own rule.
  const counts = retroCardCounts(board);
  // Votes and actions over the cards the page draws, as its verdict and its
  // header count them.
  const drawn = drawnCards(board);
  // topVoted ranks every card; the page's verdict names a leader only among
  // the drawn top-level ones, so each entry says which kind it is.
  const undrawnSet = new Set<RetroCard>(counts.undrawnCards);
  return {
    exists: true,
    formatId: board.format?.id ?? null,
    formatName: board.format?.name,
    columns: (board.format?.columns ?? []).map((c) => ({ key: c.key, label: c.label })),
    votesPerPerson: retroVotes(board),
    phase: board.phase,
    phaseLabel: phaseLabel(board.phase),
    phaseStep: phaseStep(board.phase),
    phaseSteps: PHASE_STEPS,
    phaseHint: phaseLabel(board.phase) ? phaseDescription(board.phase, retroVotes(board)) : null,
    sprintId: boardSprintId(board) ?? null,
    totalCards: cards.length,
    topLevelCards: counts.topLevel,
    groupedCards: counts.grouped,
    undrawnCards: counts.undrawn,
    totalVotes: drawn.reduce((acc, c) => acc + voteCount(c.votes), 0),
    actionItems: drawn.filter((c) => c.isActionItem).length,
    example: counts.example > 0,
    exampleCards: counts.example,
    byColumn: counts.byColumn,
    undrawn: counts.undrawnCards.slice(0, UNDRAWN_LIST_MAX).map(
      (c): Undrawn => ({
        id: c.id,
        text: cut(String(c.text ?? ""), UNDRAWN_TEXT_MAX),
        columnKey: c.columnKey,
      })
    ),
    // Ranked and counted by voteCount, as totalVotes and the page's Discuss order read votes.
    topVoted: [...cards]
      .sort((a, b) => voteCount(b.votes) - voteCount(a.votes))
      .slice(0, 5)
      .map(
        (c): TopVoted => ({
          id: c.id,
          text: c.text,
          votes: voteCount(c.votes),
          columnKey: c.columnKey,
          label: columnLabel(board, c.columnKey),
          groupedWith: isGrouped(c) ? c.groupedWith : null,
          drawn: !undrawnSet.has(c),
        })
      ),
  };
}

/** One of the previous retro's action items, as list_state reports it. */
interface PreviousAction {
  id: string;
  text: string;
  assignee: string;
  /** The retro it came from (an archived board id). */
  retroId: string;
  /** Copied onto the current board as an action item. */
  carriedOver: boolean;
  /** Marked done on the card. */
  done: boolean;
  /** Where it was sent (an impediment, a Kanban card). */
  sentTo: HandoffLink[];
}

/** The retro the current board follows (previousRetroId), else the newest archive. */
function previousRetro(boards: readonly RetroBoard[], previousRetroId?: string): RetroBoard | null {
  const found = previousRetroId ? boards.find((b) => b.id === previousRetroId) : undefined;
  return (found?.archivedAt ? found : newestArchivedRetro(boards)) ?? null;
}

function previousActions(board: RetroBoard | null, previous: RetroBoard | null): PreviousAction[] {
  if (!previous) return [];
  const carried = new Set((board?.cards ?? []).map((c) => c.carriedFrom).filter(Boolean));
  return (previous.cards ?? [])
    .filter((c) => c.isActionItem)
    .map((c) => ({
      id: c.id,
      text: c.text,
      assignee: c.assignee,
      retroId: previous.id,
      carriedOver: carried.has(c.id),
      done: c.done === true,
      sentTo: c.sentTo ?? [],
    }));
}

async function listState(store: RetroStore, params: { sprintId?: string }) {
  const boards = await store.listBoards();
  const board = boards.find((b) => b.id === RETRO_CURRENT_ID && !b.archivedAt) ?? null;
  const previous = previousRetro(boards, board?.previousRetroId);
  const today = todayIso();
  // The sprint asked about, else the board's, else (with no board) the one
  // `start` would look back on, as the page's format picker reads it.
  const named = params.sprintId ?? (board ? boardSprintId(board) : undefined);
  let facts = null;
  let ended = false;
  if (named || !board) {
    const sprints = await store.listSprints();
    const sprint = named
      ? sprints.find((s) => s.id === named)
      : nextRetroSprint(boards, sprints, today);
    if (sprint) {
      const { kanbanBoards, ...input } = await store.factsInput();
      facts = retroFacts({
        sprint,
        sprints,
        retroBoards: boards,
        today,
        ...input,
        // An action counts as done once its impediment, Flow card or story
        // is finished, as the Retro page's facts count it.
        targetDone: targetDoneIn({
          impediments: input.impediments,
          kanbanBoards,
          stories: input.stories,
        }),
      });
      ended = sprintOver(sprint, today);
    }
  }
  return {
    ...summarize(board),
    // A board holding example cards is the example on the page, which shows
    // no last-retro panel for it: the example has no previous retro.
    previousActions: board && hasExampleItems(board.cards) ? [] : previousActions(board, previous),
    facts,
    suggestedFormat: suggestFormat(facts, { ended }),
  };
}

/** The name a custom format gets when the agent gives none. */
const CUSTOM_NAME_DEFAULT = "Custom";

async function start(store: RetroStore, params: StartParams) {
  const current = await store.getBoard(RETRO_CURRENT_ID);
  if (current && !current.archivedAt) {
    return { started: false, reason: "already_started" as const, id: RETRO_CURRENT_ID };
  }
  if (params.columns && params.formatId) {
    return { started: false, reason: "format_or_columns" as const };
  }
  let format: RetroFormat | undefined;
  if (params.columns) {
    // Checked as the page's Custom form checks it: 2 to 6 named, distinct columns.
    const checked = validateCustomFormat({
      name: params.name ?? CUSTOM_NAME_DEFAULT,
      columns: params.columns,
    });
    if (!checked.ok) {
      return { started: false, reason: "invalid_columns" as const, errors: checked.errors };
    }
    format = customFormatFrom(checked.values, newCustomFormatId());
  } else {
    format = params.formatId ? retroFormats.find((f) => f.id === params.formatId) : retroFormats[0];
  }
  if (!format) {
    return {
      started: false,
      reason: "unknown_format" as const,
      formats: retroFormats.map((f) => f.id),
    };
  }
  const sprints = await store.listSprints();
  if (params.sprintId && !sprints.some((s) => s.id === params.sprintId)) {
    return { started: false, reason: "unknown_sprint" as const };
  }
  const boards = await store.listBoards();
  const sprintId = params.sprintId ?? nextRetroSprint(boards, sprints, todayIso())?.id;
  const previous = newestArchivedRetro(boards);
  await store.putBoard(
    blankRetroBoard(format, {
      ...(previous ? { previousRetroId: previous.id } : {}),
      ...(sprintId ? { sprintId } : {}),
      ...(params.votesPerPerson ? { votesPerPerson: params.votesPerPerson } : {}),
    })
  );
  return {
    started: true,
    id: RETRO_CURRENT_ID,
    sprintId: sprintId ?? null,
    formatId: format.id,
    columns: format.columns.map((c) => ({ key: c.key, label: c.label })),
    votesPerPerson: params.votesPerPerson ?? retroVotes(null),
  };
}

async function setVotes(store: RetroStore, params: { votesPerPerson: RetroVotes }) {
  const board = await store.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return { updated: false, reason: "no_retro" as const };
  await store.putBoard({ ...board, votesPerPerson: params.votesPerPerson });
  return { updated: true, votesPerPerson: params.votesPerPerson };
}

async function setSprint(store: RetroStore, params: { sprintId: string | null }) {
  const board = await store.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return { updated: false, reason: "no_retro" as const };
  if (params.sprintId === null) {
    const { sprintId, ...rest } = board;
    void sprintId;
    await store.putBoard(rest);
    return { updated: true };
  }
  const sprints = await store.listSprints();
  if (!sprints.some((s) => s.id === params.sprintId)) {
    return { updated: false, reason: "unknown_sprint" as const };
  }
  await store.putBoard({ ...board, sprintId: params.sprintId });
  return { updated: true };
}

async function addCard(store: RetroStore, params: { columnKey: string; text: string }) {
  const board = await store.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return { added: false, reason: "no_retro" as const };
  const columns = (board.format?.columns ?? []).map((c) => ({ key: c.key, label: c.label }));
  if (columns.length > 0 && !columns.some((c) => c.key === params.columnKey)) {
    return { added: false, reason: "unknown_column" as const, columns };
  }
  const text = params.text.trim().slice(0, RETRO_CARD_MAX);
  if (!text) return { added: false, reason: "empty_text" as const };
  const card = newCard(params.columnKey, text);
  const next = { ...board, cards: [...board.cards, card] };
  await store.putBoard(next);
  // The column as the page names it, and the header's count with the new
  // card, so Amr can say where it went and how many the reader now sees.
  return {
    added: true,
    id: card.id,
    columnLabel: columnLabel(board, params.columnKey),
    topLevelCards: retroCardCounts(next).topLevel,
  };
}

/**
 * add_card's confirm line, in the page's words: the column by the name the
 * board gives it (a custom column's own name, not its key) and the text,
 * quoted and cut as the card quotes any argument (confirm-words).
 * Null, so the card falls back to the arguments, when there is no current
 * board or the key isn't one of its columns (add_card then refuses).
 */
async function addCardDetail(params: { columnKey: string; text: string }): Promise<string | null> {
  const board = await browserStore.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return null;
  const label = columnLabel(board, params.columnKey);
  if (!label) return null;
  return detailLine([
    ["Column", label],
    ["Text", quotedWords(params.text)],
  ]);
}

type StartParams = {
  formatId?: string;
  name?: string;
  columns?: string[];
  sprintId?: string;
  votesPerPerson?: RetroVotes;
};

/**
 * The format `start` would use for `params`, by name, with a custom
 * format's columns; null when it would refuse them (both kinds, columns the
 * page's Custom form refuses, an unknown format). Mints nothing.
 */
function startFormat(params: StartParams): { name: string; columns: string[] | null } | null {
  if (params.columns && params.formatId) return null;
  if (params.columns) {
    const checked = validateCustomFormat({
      name: params.name ?? CUSTOM_NAME_DEFAULT,
      columns: params.columns,
    });
    return checked.ok ? { name: checked.values.name, columns: checked.values.columns } : null;
  }
  const format = params.formatId
    ? retroFormats.find((f) => f.id === params.formatId)
    : retroFormats[0];
  return format ? { name: format.name, columns: null } : null;
}

/** start's confirm question and button: "Start a Sailboat retro", or with a custom format's own name. */
function startLabel(params: StartParams): string {
  const format = startFormat(params);
  if (!format) return "";
  const article = /^[aeiou]/i.test(format.name) ? "an" : "a";
  return `Start ${article} ${format.name} retro`;
}

/** start's confirm line: a custom format's columns, and the votes each person gets. */
function startDetail(params: StartParams): string | null {
  const format = startFormat(params);
  if (!format) return null;
  const votes = `Votes each: ${params.votesPerPerson ?? retroVotes(null)}`;
  return format.columns ? `Columns: ${format.columns.join(", ")} · ${votes}` : votes;
}

const SprintIdParam = z.string().min(1).describe("The sprint (Sprint.id) the retro looks back on.");

const VotesParam = z
  .union([z.literal(3), z.literal(5), z.literal(8)])
  .describe("Votes each person has (the page's Votes each): 3, 5 or 8.");

// ──────── tool.retro.list_state ────────
registry.register({
  id: "tool.retro.list_state",
  toolId: "tool.retro",
  name: "list_state",
  category: "read",
  // The visitor chat keeps only a description's first 1024 characters, so
  // what Amr must know to read the board as the page shows it comes first.
  description:
    "Read the current retro board as the page shows it. Read it again before stating a count or the phase: both change as the reader works. topLevelCards is the card count in the page header; groupedCards sit under another card; undrawnCards are never drawn; totalCards counts all. Phases run Write > Vote > Discuss > Actions (phase: write | vote | discuss | actions; phaseLabel, phaseStep of phaseSteps; phaseHint is the page's hint line). Actions is the last step; there is no finished phase. Cards can be added in any phase, and actionItems > 0 does not mean Actions (actions carried over count too). previousActions are the last retro's actions; the page shows them only in Write. example: true means it holds Load an example cards (exampleCards counts them): previousActions is then empty, and facts are not the page's (it shows a sample sprint). byColumn lists every column in order, count as its badge shows. topVoted ranks any card; the page names a leader only among drawn cards with groupedWith null. Returns {exists, formatId | null (a custom format's starts with 'custom-'), formatName, columns: {key, label}[] (the board's columns in order; add_card takes a key), votesPerPerson: 3 | 5 | 8 | null (the board's Votes each; null with no board), phase | null, phaseLabel | null, phaseStep: 1-4 | null, phaseSteps: 4, phaseHint | null, sprintId (the sprint it looks back on) | null, totalCards, topLevelCards, groupedCards, undrawnCards, totalVotes, actionItems (both over drawn cards, as the page counts them), example, exampleCards (cards from Load an example; Clear example removes only them), byColumn: {columnKey, label | null, count (grouped cards too), grouped, orphan?: true (a key the format doesn't have; its cards are not drawn)}[], undrawn: {id, text, columnKey}[] (the first 10), topVoted: {id, text, votes, columnKey, label, groupedWith (the card it sits under) | null, drawn}[] (≤5, grouped and undrawn cards too), previousActions: {id, text, assignee, retroId, carriedOver, done, sentTo: {route, targetId, at}[]}[] (the previous retro's action items), facts: null | {sprintName, goal, goalOutcome, committed, completed, sayDo, burndown: {shape: none|steady|late, lateShare, sentence} | null, impediments: {raised, resolvedInSprint, stillOpen, escalated}, mood: {average | null, checkIns (named check-ins plus anonymous pulse answers), people, anonymous? (pulse answers, when there are some)}, followThrough (the previous retro's actions: agreed, done (ticked, or the impediment, Kanban card or story it was sent to is finished), carried, open, rate) | null, kudos: {toName, fromName, message, sentAt}[]}, suggestedFormat: null | {formatId: mad-sad-glad|sailboat|daki, reason} (a hint for the next retro from the facts: low mood, then a missed goal, then unfinished work once the sprint is over; the page shows it in the format picker and never picks for the team)}. facts are for sprintId when given, else the board's sprint, else with no board the sprint tool.retro.start would look back on (facts.sprintId names it).",
  paramsSchema: z.object({ sprintId: SprintIdParam.optional() }),
  handler: async (params) => listState(browserStore, params),
  mcpHandler: async (params, ctx) => listState(serverStore(ctx.userId), params),
});

// ──────── tool.retro.start ────────
registry.register({
  id: "tool.retro.start",
  toolId: "tool.retro",
  name: "start",
  category: "write",
  requiresConfirmation: false,
  // The card names the format and the votes each, as the picker shows them.
  confirmLabel: startLabel,
  confirmDetail: startDetail,
  description: `Start the current retro board, as the page's format picker does: formatId ${retroFormats
    .map((f) => f.id)
    .join(
      " | "
    )} (default the first), or columns: ${CUSTOM_COLUMNS_MIN} to ${CUSTOM_COLUMNS_MAX} names of your own (a custom format called name, default 'Custom'; each name up to 40 characters and different from the others; not added to the page's saved Custom formats), never both. votesPerPerson ${RETRO_VOTE_OPTIONS.join(" | ")} (default 3). Looks back on sprintId (default: the sprint whose retro window holds today, of those whose retro isn't archived yet), following the newest archived retro. Returns {started: true, id, sprintId | null, formatId, columns: {key, label}[], votesPerPerson}, or {started: false, reason: 'already_started' | 'format_or_columns' | 'invalid_columns' (with errors by field: name, columns, column0…) | 'unknown_format' | 'unknown_sprint'}.`,
  paramsSchema: z.object({
    formatId: z.string().min(1).optional(),
    name: z.string().optional().describe("A custom format's name (with columns)."),
    columns: z
      .array(z.string())
      .optional()
      .describe("A custom format's column names, in order (instead of formatId)."),
    sprintId: SprintIdParam.optional(),
    votesPerPerson: VotesParam.optional(),
  }),
  handler: async (params) => start(browserStore, params),
  mcpHandler: async (params, ctx) => start(serverStore(ctx.userId), params),
});

// ──────── tool.retro.set_sprint ────────
registry.register({
  id: "tool.retro.set_sprint",
  toolId: "tool.retro",
  name: "set_sprint",
  category: "write",
  requiresConfirmation: false,
  description:
    "Say which sprint the current retro board looks back on (the cockpit and the facts then use it), or unlink it with sprintId: null (it is then placed by date). Returns {updated: true}, or {updated: false, reason: 'no_retro' | 'unknown_sprint'}.",
  paramsSchema: z.object({ sprintId: SprintIdParam.nullable() }),
  handler: async (params) => setSprint(browserStore, params),
  mcpHandler: async (params, ctx) => setSprint(serverStore(ctx.userId), params),
});

// ──────── tool.retro.set_votes ────────
registry.register({
  id: "tool.retro.set_votes",
  toolId: "tool.retro",
  name: "set_votes",
  category: "write",
  requiresConfirmation: false,
  description:
    "Set how many votes each person has on the current retro board (the page's Votes each): 3, 5 or 8. Votes already cast stay on their cards. Returns {updated: true, votesPerPerson}, or {updated: false, reason: 'no_retro'}.",
  paramsSchema: z.object({ votesPerPerson: VotesParam }),
  handler: async (params) => setVotes(browserStore, params),
  mcpHandler: async (params, ctx) => setVotes(serverStore(ctx.userId), params),
});

// ──────── tool.retro.add_card ────────
registry.register({
  id: "tool.retro.add_card",
  toolId: "tool.retro",
  name: "add_card",
  category: "write",
  requiresConfirmation: false,
  // The card names the column as the board does, not by its key.
  confirmDetail: addCardDetail,
  description: `Append a card to a column of the current retro board (text trimmed, at most ${RETRO_CARD_MAX} characters), in any phase. Returns {added: true, id, columnLabel (the column's name on the page), topLevelCards (the page header's card count, the new card included)}, or {added: false, reason: 'no_retro' (start one with tool.retro.start) | 'unknown_column' (with the board's columns: {key, label}[]) | 'empty_text'}.`,
  paramsSchema: z.object({
    columnKey: z
      .string()
      .min(1)
      .describe("A column's key, from list_state columns (the page shows its label)."),
    text: z.string().min(1),
  }),
  handler: async (params) => addCard(browserStore, params),
  mcpHandler: async (params, ctx) => addCard(serverStore(ctx.userId), params),
});

function newCard(columnKey: string, text: string): RetroCard {
  return {
    id: crypto.randomUUID(),
    columnKey,
    text,
    votes: 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
  };
}

// ──────── tool.retro.surprise_me ────────

/**
 * A random plan for the next retro, as the page's Surprise me makes one: a
 * format the last three retros didn't use (the built-in ones, and the
 * team's own as past retros kept them; this browser's saved formats are
 * the page's), an opening and a closing from the Ice Breaker. Reads only:
 * start the board with tool.retro.start.
 */
async function surpriseMe(store: RetroStore, seed?: string) {
  const boards = await store.listBoards();
  const formats = [...retroFormats, ...formatsFromBoards(boards)];
  const recent = recentFormatIds(boards);
  const plan = surprisePlan({
    formats,
    recent,
    ...(seed !== undefined ? { rng: createRng(seed) } : {}),
  });
  if (!plan) return { picked: false as const };
  const activity = (a: RetroActivity) => ({
    id: a.id,
    name: a.name,
    line: a.line,
    minutes: a.minutes,
  });
  return {
    picked: true as const,
    format: {
      id: plan.format.id,
      name: plan.format.name,
      builtIn: retroFormats.some((f) => f.id === plan.format.id),
      columns: plan.format.columns.map((c) => ({ key: c.key, label: c.label })),
    },
    opening: activity(plan.opening),
    closing: activity(plan.closing),
    avoided: recent,
    candidates: surpriseCandidates(formats, recent).length,
  };
}

registry.register({
  id: "tool.retro.surprise_me",
  toolId: "tool.retro",
  name: "surprise_me",
  category: "read",
  description:
    "Pick a surprise plan for the next retro, as the page's Surprise me does: a format none of the last three retros used (built-in ones plus custom formats past retros kept), an opening and a closing activity from the Ice Breaker. Nothing is saved; start the board with tool.retro.start (a custom format: pass its columns). Pass the same seed for the same pick. Returns {picked: true, format:{id,name,builtIn,columns:{key,label}[]}, opening:{id,name,line,minutes}, closing:{…}, avoided: format ids of the latest retros, candidates: how many formats it chose from}, or {picked: false}.",
  paramsSchema: z.object({
    seed: z.string().max(64).optional().describe("Optional: the same seed gives the same plan."),
  }),
  handler: async (params) => surpriseMe(browserStore, params.seed),
  mcpHandler: async (params, ctx) => surpriseMe(serverStore(ctx.userId), params.seed),
});
