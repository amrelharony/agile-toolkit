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
 *                   seed a board); on an Emotional Seismograph board, with
 *                   the sprint day it happened.
 *   6. surprise_me — a random plan for the next retro (lib/retro/surprise):
 *                   a format the last three retros didn't use, an opening
 *                   and a closing activity. Reads only.
 *   7. set_card_day — an Emotional Seismograph card's sprint day (or none).
 *   8. set_card_team — an overall retro card's team: the team that raised
 *                   it, or on an action item the team that takes it (or
 *                   all of them); `start` begins an overall retro with its
 *                   teams (lib/retro/overall), `add_card` takes a team, and
 *                   list_state reports the teams and what more than one
 *                   of them raised.
 *
 * Entity kind is "workspace:retroBoard" (camelCase via kindFromToolId),
 * matching the browser sync engine so MCP-written cards round-trip.
 */

import { z } from "zod";
import { registry } from "../registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { isExampleId } from "@/lib/utils/example-id";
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
import { MOOD_PULSE_KIND, RETRO_CARD_DAY_MAX } from "@/lib/stores/workspace-types";
import {
  OVERALL_RETRO_FORMAT,
  retroFormats,
  type RetroFormat,
} from "@/lib/constants/retro-formats";
import {
  ALL_TEAMS,
  OVERALL_RETRO_FORMAT_ID,
  OVERALL_TEAMS_MAX,
  OVERALL_TEAMS_MIN,
  TEAM_NAME_MAX,
  boardTeams,
  isOverallExampleBoard,
  isOverallRetro,
  matchTeam,
  overallSummary,
  overallTeamsProblem,
  readTeams,
  teamLabel,
} from "@/lib/retro/overall";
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
  votesWithGroup,
  type RetroColumnCount,
} from "@/lib/retro/cards";
import { detailLine, quotedWords, type DetailField } from "../confirm-words";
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
import {
  BAND_LABEL,
  isSeismograph,
  momentCards,
  placedCards,
  seismographDays,
  seismographRead,
} from "@/lib/retro/seismograph";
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
  /** Its votes and those of the cards drawn under it: what the page ranks and names a leader by. */
  groupVotes: number;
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
  // A group counts only the cards the page draws in it.
  const withGroup = votesWithGroup(drawn);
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
    // On the overall example the page's Clear example takes the whole board,
    // the reader's own cards too (its teams are made up), not just these.
    ...(counts.example > 0 && isOverallExampleBoard(board)
      ? { exampleClearsBoard: true as const }
      : {}),
    byColumn: counts.byColumn,
    undrawn: counts.undrawnCards.slice(0, UNDRAWN_LIST_MAX).map(
      (c): Undrawn => ({
        id: c.id,
        text: cut(String(c.text ?? ""), UNDRAWN_TEXT_MAX),
        columnKey: c.columnKey,
      })
    ),
    // Ranked as the page's Discuss order: a card with the votes of the cards drawn under it.
    topVoted: [...cards]
      .sort((a, b) => withGroup(b) - withGroup(a) || voteCount(b.votes) - voteCount(a.votes))
      .slice(0, 5)
      .map(
        (c): TopVoted => ({
          id: c.id,
          text: c.text,
          votes: voteCount(c.votes),
          groupVotes: withGroup(c),
          columnKey: c.columnKey,
          label: columnLabel(board, c.columnKey),
          groupedWith: isGrouped(c) ? c.groupedWith : null,
          drawn: !undrawnSet.has(c),
        })
      ),
  };
}

/** The days a seismograph board draws: its sprint's (none on the example), Day 0–9 with none. */
function boardDays(board: RetroBoard, sprints: readonly Sprint[]) {
  const example = board.cards.some((c) => isExampleId(c.id));
  const sprintId = example ? undefined : boardSprintId(board);
  const sprint = sprintId ? sprints.find((s) => s.id === sprintId) : undefined;
  return seismographDays(sprint);
}

/**
 * Whether the board's chart draws `cardId` on its day, and the board's last
 * day: a team moment (not an action, a carried action, another tool's card,
 * or a card whose group charts by another card) on a day the board draws.
 * The sprints are read only when the board looks back on one.
 */
async function chartedOn(store: RetroStore, board: RetroBoard, cardId: string) {
  const sprints = boardSprintId(board) ? await store.listSprints() : [];
  const days = boardDays(board, sprints);
  const placement = placedCards(momentCards(board.cards), days);
  return {
    charted: placement.placed.some((m) => m.id === cardId),
    lastDay: days.length > 0 ? days[days.length - 1].day : 0,
  };
}

/**
 * An Emotional Seismograph board's chart as list_state reports it: its days
 * (from the board's sprint; Day 0–9 with none, and on the example), the
 * moments on a day and those with none, and the read. The read uses the
 * cards only, not the team's mood (the page adds that).
 */
function seismographSummary(board: RetroBoard | null, sprints: readonly Sprint[]) {
  if (!board || !isSeismograph(board)) return null;
  const days = boardDays(board, sprints);
  const placement = placedCards(momentCards(board.cards), days);
  return {
    days: days.map((d) => ({ day: d.day, date: d.date })),
    placed: placement.placed.map((m) => ({
      cardId: m.id,
      text: m.text,
      band: BAND_LABEL[m.band].toLowerCase(),
      day: m.day,
      votes: m.votes,
    })),
    unplaced: placement.unplaced.map((m) => ({
      cardId: m.id,
      text: m.text,
      band: BAND_LABEL[m.band].toLowerCase(),
      day: m.day ?? null,
      votes: m.votes,
    })),
    read: seismographRead(placement),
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

/**
 * The retro the current board follows (previousRetroId), else the newest
 * archive: an overall board follows the last overall retro, any other
 * board the team's own last retro.
 */
function previousRetro(
  boards: readonly RetroBoard[],
  previousRetroId: string | undefined,
  overall: boolean
): RetroBoard | null {
  const found = previousRetroId ? boards.find((b) => b.id === previousRetroId) : undefined;
  return (found?.archivedAt ? found : newestArchivedRetro(boards, { overall })) ?? null;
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
  const overall = board ? isOverallRetro(board) : false;
  const previous = previousRetro(boards, board?.previousRetroId, overall);
  const today = todayIso();
  // The sprint asked about, else the board's, else (with no board) the one
  // `start` would look back on, as the page's format picker reads it. An
  // overall retro looks back on no sprint.
  const named = params.sprintId ?? (board && !overall ? boardSprintId(board) : undefined);
  let facts = null;
  let ended = false;
  // A seismograph board draws its sprint's days, so it reads the sprints too.
  const needSprints = Boolean(named || !board || (board && isSeismograph(board)));
  const sprints = needSprints ? await store.listSprints() : [];
  if (named || !board) {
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
    ...(overall ? { sprintId: null } : {}),
    // A board holding example cards is the example on the page, which shows
    // no last-retro panel for it: the example has no previous retro.
    previousActions: board && hasExampleItems(board.cards) ? [] : previousActions(board, previous),
    facts,
    suggestedFormat: suggestFormat(facts, { ended }),
    seismograph: seismographSummary(board, sprints),
    overall: board ? overallSummary(board) : null,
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
  if (params.formatId === OVERALL_RETRO_FORMAT_ID) return startOverall(store, params);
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
      formats: [...retroFormats.map((f) => f.id), OVERALL_RETRO_FORMAT_ID],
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
    // Teams belong to an overall retro only.
    ...(params.teams ? { teamsIgnored: true } : {}),
  };
}

/**
 * An overall retro across teams, as the format picker's Overall retro card
 * starts one: 2 to 12 teams, following the last overall retro, looking
 * back on no sprint (a team's retro, never this, is a sprint's).
 */
async function startOverall(
  store: RetroStore,
  params: { sprintId?: string; votesPerPerson?: RetroVotes; teams?: string[] }
) {
  const raw = params.teams ?? [];
  if (raw.length < OVERALL_TEAMS_MIN) {
    return { started: false, reason: "teams_needed" as const };
  }
  const problem = overallTeamsProblem(raw);
  if (problem) return { started: false, reason: "invalid_teams" as const, problem };
  const boards = await store.listBoards();
  const previous = newestArchivedRetro(boards, { overall: true });
  const board = blankRetroBoard(OVERALL_RETRO_FORMAT, {
    ...(previous ? { previousRetroId: previous.id } : {}),
    ...(params.votesPerPerson ? { votesPerPerson: params.votesPerPerson } : {}),
    teams: raw,
  });
  await store.putBoard(board);
  return {
    started: true,
    id: RETRO_CURRENT_ID,
    sprintId: null,
    formatId: OVERALL_RETRO_FORMAT.id,
    columns: OVERALL_RETRO_FORMAT.columns.map((c) => ({ key: c.key, label: c.label })),
    votesPerPerson: params.votesPerPerson ?? retroVotes(null),
    teams: board.teams ?? [],
    ...(params.sprintId ? { sprintIgnored: true } : {}),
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
  // An overall retro is several teams', never one sprint's.
  if (params.sprintId !== null && isOverallRetro(board)) {
    return { updated: false, reason: "overall_retro" as const };
  }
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

async function addCard(
  store: RetroStore,
  params: { columnKey: string; text: string; day?: number; team?: string }
) {
  const board = await store.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return { added: false, reason: "no_retro" as const };
  const columns = (board.format?.columns ?? []).map((c) => ({ key: c.key, label: c.label }));
  if (columns.length > 0 && !columns.some((c) => c.key === params.columnKey)) {
    return { added: false, reason: "unknown_column" as const, columns };
  }
  const text = params.text.trim().slice(0, RETRO_CARD_MAX);
  if (!text) return { added: false, reason: "empty_text" as const };
  // Only an overall retro keeps a card's team, and only one of its teams:
  // the card isn't an action, so ALL_TEAMS isn't one.
  const teams = boardTeams(board);
  const team = params.team !== undefined && teams ? matchTeam(teams, params.team) : undefined;
  if (params.team !== undefined && teams && !team) {
    return { added: false, reason: "unknown_team" as const, teams };
  }
  // Only an Emotional Seismograph board keeps a card's day.
  const keepsDay = params.day !== undefined && isSeismograph(board);
  const card: RetroCard = {
    ...newCard(params.columnKey, text),
    ...(keepsDay ? { day: params.day } : {}),
    ...(team ? { team } : {}),
  };
  const next = { ...board, cards: [...board.cards, card] };
  await store.putBoard(next);
  // The column as the page names it, and the header's count with the new
  // card, so Amr can say where it went and how many the reader now sees.
  return {
    added: true,
    id: card.id,
    columnLabel: columnLabel(board, params.columnKey),
    topLevelCards: retroCardCounts(next).topLevel,
    ...(keepsDay ? await chartedOn(store, next, card.id) : {}),
    ...(params.day !== undefined && !keepsDay ? { dayIgnored: true } : {}),
    ...(team ? { team } : {}),
    ...(params.team !== undefined && !teams ? { teamIgnored: true } : {}),
  };
}

/**
 * What set_card_team would do: the card and the team it would get (as the
 * board spells it; ALL_TEAMS on an action item all teams take; null for
 * none), or why it refuses. Its confirm line reads the same plan.
 */
function planCardTeam(
  board: RetroBoard | null,
  params: { cardId: string; team: string | null }
):
  | { ok: true; board: RetroBoard; card: RetroCard; team: string | null }
  | {
      ok: false;
      reason: "no_retro" | "unknown_card" | "not_overall" | "not_action" | "unknown_team";
      teams?: string[];
    } {
  if (!board || board.archivedAt) return { ok: false, reason: "no_retro" };
  const card = board.cards.find((c) => c.id === params.cardId);
  if (!card) return { ok: false, reason: "unknown_card" };
  const teams = boardTeams(board);
  if (!teams) return { ok: false, reason: "not_overall" };
  if (params.team === ALL_TEAMS) {
    return card.isActionItem
      ? { ok: true, board, card, team: ALL_TEAMS }
      : { ok: false, reason: "not_action" };
  }
  if (params.team === null) return { ok: true, board, card, team: null };
  const match = matchTeam(teams, params.team);
  return match
    ? { ok: true, board, card, team: match }
    : { ok: false, reason: "unknown_team", teams };
}

/**
 * An overall retro card's team: one of the board's teams, ALL_TEAMS on an
 * action item (all teams take it), or null for none.
 */
async function setCardTeam(store: RetroStore, params: { cardId: string; team: string | null }) {
  const plan = planCardTeam(await store.getBoard(RETRO_CURRENT_ID), params);
  if (!plan.ok) {
    return plan.reason === "unknown_team"
      ? { set: false, reason: plan.reason, teams: plan.teams ?? [] }
      : { set: false, reason: plan.reason };
  }
  const { board, team } = plan;
  const cards = board.cards.map((c) => {
    if (c.id !== params.cardId) return c;
    const next = { ...c };
    if (team === null) delete next.team;
    else next.team = team;
    return next;
  });
  await store.putBoard({ ...board, cards });
  return { set: true, team };
}

/**
 * set_card_team's confirm line: the card by its text (its id is a UUID,
 * which a card never shows) and the team as the board tags it ("All teams"
 * for ALL_TEAMS), or "No team" when team is null. Null, so the card falls
 * back to the arguments, when set_card_team would refuse.
 */
async function setCardTeamDetail(params: {
  cardId: string;
  team: string | null;
}): Promise<string | null> {
  const plan = planCardTeam(await browserStore.getBoard(RETRO_CURRENT_ID), params);
  if (!plan.ok) return null;
  return detailLine([
    ["Card", quotedWords(String(plan.card.text ?? ""))],
    ["Team", plan.team === null ? "No team" : teamLabel(plan.team)],
  ]);
}

/**
 * add_card's confirm line, in the page's words: the column by the name the
 * board gives it (a custom column's own name, not its key) and the text,
 * quoted and cut as the card quotes any argument (confirm-words).
 * On an Emotional Seismograph board it names the day too, as the chart does
 * ("Day 3"); any other board ignores a day (add_card's dayIgnored), so the
 * card doesn't say one. On an overall retro it names the team as the board
 * spells it; any other board ignores a team (teamIgnored). Null, so the card
 * falls back to the arguments, when there is no current board, the key isn't
 * one of its columns or the team isn't one of its teams (add_card then
 * refuses).
 */
async function addCardDetail(params: {
  columnKey: string;
  text: string;
  day?: number;
  team?: string;
}): Promise<string | null> {
  const board = await browserStore.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return null;
  const label = columnLabel(board, params.columnKey);
  if (!label) return null;
  const fields: DetailField[] = [
    ["Column", label],
    ["Text", quotedWords(params.text)],
  ];
  if (params.day !== undefined && isSeismograph(board)) fields.push(["", `Day ${params.day}`]);
  const teams = boardTeams(board);
  if (params.team !== undefined && teams) {
    const team = matchTeam(teams, params.team);
    if (!team) return null;
    fields.push(["Team", team]);
  }
  return detailLine(fields);
}

/**
 * set_card_day's confirm line: the card by its text (its id is a UUID, which
 * a card never shows) and the day as the chart names it ("Day 3"), or "No
 * day" when day is null. Null, so the card falls back to the arguments, when
 * set_card_day would refuse (no current board, not a seismograph, no such card).
 */
async function setCardDayDetail(params: {
  cardId: string;
  day: number | null;
}): Promise<string | null> {
  const board = await browserStore.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt || !isSeismograph(board)) return null;
  const card = board.cards.find((c) => c.id === params.cardId);
  if (!card) return null;
  return detailLine([
    ["Card", quotedWords(String(card.text ?? ""))],
    ["", params.day === null ? "No day" : `Day ${params.day}`],
  ]);
}

type StartParams = {
  formatId?: string;
  name?: string;
  columns?: string[];
  sprintId?: string;
  votesPerPerson?: RetroVotes;
  teams?: string[];
};

/**
 * The format `start` would use for `params`, by name, with a custom
 * format's columns or an overall retro's teams (as the board keeps them);
 * null when it would refuse them (both kinds, columns the page's Custom form
 * refuses, too few or unfit teams, an unknown format). Mints nothing.
 */
function startFormat(
  params: StartParams
): { name: string; columns: string[] | null; teams?: string[] } | null {
  if (params.columns && params.formatId) return null;
  if (params.formatId === OVERALL_RETRO_FORMAT_ID) {
    const raw = params.teams ?? [];
    if (raw.length < OVERALL_TEAMS_MIN || overallTeamsProblem(raw)) return null;
    const teams = readTeams(raw);
    return teams ? { name: OVERALL_RETRO_FORMAT.name, columns: null, teams } : null;
  }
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

/**
 * start's confirm question and button: "Start a Sailboat retro", with a
 * custom format's own name, or "Start an overall retro" as the page's
 * button says.
 */
function startLabel(params: StartParams): string {
  const format = startFormat(params);
  if (!format) return "";
  if (format.teams) return "Start an overall retro";
  const article = /^[aeiou]/i.test(format.name) ? "an" : "a";
  return `Start ${article} ${format.name} retro`;
}

/**
 * start's confirm line: a custom format's columns or an overall retro's
 * teams, and the votes each person gets.
 */
function startDetail(params: StartParams): string | null {
  const format = startFormat(params);
  if (!format) return null;
  const votes = `Votes each: ${params.votesPerPerson ?? retroVotes(null)}`;
  if (format.teams) return `Teams: ${format.teams.join(", ")} · ${votes}`;
  return format.columns ? `Columns: ${format.columns.join(", ")} · ${votes}` : votes;
}

async function setCardDay(store: RetroStore, params: { cardId: string; day: number | null }) {
  const board = await store.getBoard(RETRO_CURRENT_ID);
  if (!board || board.archivedAt) return { updated: false, reason: "no_retro" as const };
  if (!isSeismograph(board)) return { updated: false, reason: "not_seismograph" as const };
  if (!board.cards.some((c) => c.id === params.cardId)) {
    return { updated: false, reason: "unknown_card" as const };
  }
  const cards = board.cards.map((c) => {
    if (c.id !== params.cardId) return c;
    const next = { ...c };
    if (params.day === null) delete next.day;
    else next.day = params.day;
    return next;
  });
  const next = { ...board, cards };
  await store.putBoard(next);
  return {
    updated: true,
    day: params.day,
    // No day, a day past the board's last, or a card the chart doesn't draw by its own day: false.
    ...(await chartedOn(store, next, params.cardId)),
  };
}

const CardDayParam = z
  .number()
  .int()
  .min(0)
  .max(RETRO_CARD_DAY_MAX)
  .describe(
    `The sprint day it happened, from 0 (the sprint's first day, as Burndown counts) to ${RETRO_CARD_DAY_MAX}.`
  );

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
    "Read the current retro board as the page shows it. Read it again before stating a count or the phase: the reader changes both. topLevelCards is the card count in the page header; groupedCards sit under another card; undrawnCards are never drawn; totalCards counts all. Phases run Write > Vote > Discuss > Actions (phase: write | vote | discuss | actions; phaseLabel, phaseStep of phaseSteps; phaseHint is the page's hint line). Actions is the last step; there is no finished phase. Cards can be added in any phase, and actionItems > 0 does not mean Actions (actions carried over count too). previousActions are the last retro's actions; the page shows them only in Write. example: true means it holds Load an example cards: previousActions is then empty, and facts are not the page's (a sample sprint; an overall board has none). byColumn lists every column in order, count as its badge shows unless Show cards from picks a team. topVoted: by groupVotes; the page names a leader only among drawn cards with groupedWith null. Returns {exists, formatId | null (a custom format's starts with 'custom-'), formatName, columns: {key, label}[] (the board's columns in order; add_card takes a key), votesPerPerson: 3 | 5 | 8 | null (the board's Votes each; null with no board), phase | null, phaseLabel | null, phaseStep: 1-4 | null, phaseSteps: 4, phaseHint | null, sprintId (the sprint it looks back on) | null, totalCards, topLevelCards, groupedCards, undrawnCards, totalVotes, actionItems (both over drawn cards, as the page counts them), example, exampleCards (cards from Load an example; Clear example removes only them, unless exampleClearsBoard), exampleClearsBoard?: true (the overall example, still with its made-up teams: the page's Clear example removes the whole board, cards added to it included; Undo brings it back), byColumn: {columnKey, label | null, count (grouped cards too), grouped, orphan?: true (a key the format doesn't have; its cards are not drawn)}[], undrawn: {id, text, columnKey}[] (the first 10), topVoted: {id, text, votes, groupVotes (its votes and those of the cards under it: what the page ranks and names a leader by), columnKey, label, groupedWith (the card it sits under) | null, drawn}[] (≤5), previousActions: {id, text, assignee, retroId, carriedOver, done, sentTo: {route, targetId, at}[]}[], facts: null | {sprintName, goal, goalOutcome, committed (the sprint's recorded commitment, else its stories' points), scope (its stories' points now), completed, ended (closed, or on or past its last day), sayDo (null until ended), burndown: {shape: none|steady|late, lateShare (both null until ended), sentence} | null (no pointed stories), impediments: {raised, resolvedInSprint, stillOpen, escalated}, mood: {average | null, checkIns (named check-ins plus anonymous pulse answers), people, anonymous? (pulse answers, when there are some)}, followThrough (the previous retro's actions: agreed, done (ticked, or the impediment, Kanban card or story it was sent to is finished), carried, open, rate) | null, kudos: {toName, fromName, message, sentAt}[]}, suggestedFormat: null | {formatId: mad-sad-glad|sailboat|daki, reason} (a hint for the next retro from the facts: low mood, then a missed goal, then unfinished work once the sprint is over; the page shows it in the format picker and never picks for the team), seismograph: null (not an Emotional Seismograph board) | {days: {day, date | null}[] (Day 0 is the sprint's first day; Day 0–9 with no sprint), placed: {cardId, text, band: high|steady|low, day, votes}[], unplaced: {cardId, text, band, day | null (a day past the sprint's last stays here), votes}[] (the team's own cards, one per group; action items, carried actions and cards from other tools don't chart), read: string[] (up to 3 plain lines from the cards only, not the team's mood)}, overall: null (not an overall retro) | {teams: string[], byTeam: {team: string | null ('*' = actions all teams take, null = cards with no team), cards}[], shared: {name, teams, cardIds}[] (what more than one team raised: a word cards of two or more teams share, each card in one theme; action items and cards with no team left out)}}. facts are for sprintId when given, else the board's sprint, else with no board the sprint tool.retro.start would look back on (facts.sprintId names it). An overall retro looks back on no sprint (sprintId null, no facts unless sprintId is given). On an overall retro, while the page's Show cards from filter picks a team, the columns and their badges show only the groups (a card and the cards under it) that hold one of that team's cards; list_state always counts every card, and overall.byTeam counts each team's own cards across the board.",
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
    )} (default the first), or columns: ${CUSTOM_COLUMNS_MIN} to ${CUSTOM_COLUMNS_MAX} names of your own (a custom format called name, default 'Custom'; each name up to 40 characters and different from the others; not added to the page's saved Custom formats), never both. votesPerPerson ${RETRO_VOTE_OPTIONS.join(" | ")} (default 3). Looks back on sprintId (default: the sprint whose retro window holds today, of those whose retro isn't archived yet), following the newest archived retro of the team's own. formatId '${OVERALL_RETRO_FORMAT_ID}' starts an overall retro across teams instead (columns ${OVERALL_RETRO_FORMAT.columns.map((c) => c.key).join(", ")}): it needs teams, ${OVERALL_TEAMS_MIN} to ${OVERALL_TEAMS_MAX} names (each up to ${TEAM_NAME_MAX} characters with a letter or digit, none twice ignoring case), looks back on no sprint (sprintIgnored: true when one was given) and follows the last overall retro. Returns {started: true, id, sprintId | null, formatId, columns: {key, label}[], votesPerPerson, teams? (an overall retro's), teamsIgnored?: true (teams given for another format)}, or {started: false, reason: 'already_started' | 'format_or_columns' | 'invalid_columns' (with errors by field: name, columns, column0…) | 'unknown_format' | 'unknown_sprint' | 'teams_needed' (an overall retro with fewer than ${OVERALL_TEAMS_MIN} teams) | 'invalid_teams' (with problem, one sentence)}.`,
  paramsSchema: z.object({
    formatId: z.string().min(1).optional(),
    name: z.string().optional().describe("A custom format's name (with columns)."),
    columns: z
      .array(z.string())
      .optional()
      .describe("A custom format's column names, in order (instead of formatId)."),
    sprintId: SprintIdParam.optional(),
    votesPerPerson: VotesParam.optional(),
    teams: z
      .array(z.string().max(200))
      .max(OVERALL_TEAMS_MAX)
      .optional()
      .describe(
        `An overall retro's teams (formatId '${OVERALL_RETRO_FORMAT_ID}'), ${OVERALL_TEAMS_MIN} to ${OVERALL_TEAMS_MAX} names.`
      ),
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
    "Say which sprint the current retro board looks back on (the cockpit and the facts then use it), or unlink it with sprintId: null (it is then placed by date). Returns {updated: true}, or {updated: false, reason: 'no_retro' | 'unknown_sprint' | 'overall_retro' (an overall retro across teams looks back on no sprint)}.",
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
  // The card names the column as the board does, not by its key, and an
  // overall retro's team as the board spells it.
  confirmDetail: addCardDetail,
  description: `Append a card to a column of the current retro board (text trimmed, at most ${RETRO_CARD_MAX} characters), in any phase. On an Emotional Seismograph board (formatId seismograph: columns highs, steady, lows) give day, the sprint day it happened. On an overall retro give team, the team that raised it (one of list_state's overall.teams, any case). Returns {added: true, id, columnLabel (the column's name on the page), topLevelCards (the page header's card count, the new card included), charted?, lastDay? (with a day on a seismograph board: whether the chart draws the card on it, false for a day past lastDay, the board's last day; the card keeps the day), dayIgnored?: true (day was given but this board isn't a seismograph), team? (as the board spells it), teamIgnored?: true (team was given but this board isn't an overall retro)}, or {added: false, reason: 'no_retro' (start one with tool.retro.start) | 'unknown_column' (with the board's columns: {key, label}[]) | 'empty_text' | 'unknown_team' (with the board's teams; '*' is for action items, through set_card_team)}.`,
  paramsSchema: z.object({
    columnKey: z
      .string()
      .min(1)
      .describe("A column's key, from list_state columns (the page shows its label)."),
    text: z.string().min(1),
    day: CardDayParam.optional(),
    team: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe("On an overall retro: the team that raised the card."),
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

// ──────── tool.retro.set_card_day ────────
registry.register({
  id: "tool.retro.set_card_day",
  toolId: "tool.retro",
  name: "set_card_day",
  category: "write",
  requiresConfirmation: false,
  // The card names the retro card by its text and the day as the chart does.
  confirmDetail: setCardDayDetail,
  description:
    "Place a card of the current Emotional Seismograph board on the sprint day it happened, or take its day away with day: null. Returns {updated: true, day, charted, lastDay (the board's last day: its sprint's last, Day 9 with no sprint)}, or {updated: false, reason: 'no_retro' | 'not_seismograph' | 'unknown_card'}. charted is true only when the chart draws the card on that day. It's false with day: null, with a day past lastDay (the card keeps it and list_state lists it under unplaced), and for a card the chart doesn't draw by its own day: an action item, a carried-over action, a card sent from another tool, or a card whose group charts by another card's day.",
  paramsSchema: z.object({
    cardId: z.string().min(1).describe("The card's id (see list_state)."),
    day: CardDayParam.nullable(),
  }),
  handler: async (params) => setCardDay(browserStore, params),
  mcpHandler: async (params, ctx) => setCardDay(serverStore(ctx.userId), params),
});

// ──────── tool.retro.set_card_team ────────
registry.register({
  id: "tool.retro.set_card_team",
  toolId: "tool.retro",
  name: "set_card_team",
  category: "write",
  requiresConfirmation: false,
  // The card names the retro card by its text and the team as the board tags it.
  confirmDetail: setCardTeamDetail,
  description: `Set a card's team on the current overall retro (formatId '${OVERALL_RETRO_FORMAT_ID}'): on any card the team that raised it, on an action item the team that takes it, or '${ALL_TEAMS}' when all teams take it (action items only); team: null clears it. A team is one of list_state's overall.teams, any case. Team tags stay on the board: a live room's phones never see them. Returns {set: true, team: string | null (as the board spells it)}, or {set: false, reason: 'no_retro' | 'unknown_card' | 'not_overall' (this board isn't an overall retro) | 'unknown_team' (with the board's teams) | 'not_action' ('${ALL_TEAMS}' on a card that isn't an action item)}.`,
  paramsSchema: z.object({
    cardId: z.string().min(1).describe("The card's id (see list_state)."),
    team: z
      .string()
      .min(1)
      .max(200)
      .nullable()
      .describe(
        `A team's name, '${ALL_TEAMS}' for all teams (action items only), or null for none.`
      ),
  }),
  handler: async (params) => setCardTeam(browserStore, params),
  mcpHandler: async (params, ctx) => setCardTeam(serverStore(ctx.userId), params),
});
