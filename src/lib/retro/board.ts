/**
 * Retro boards and the sprints they look back on, shared by the Retro page,
 * the Sprint Cockpit, the retro hand-offs and the tool.retro.* agent
 * actions, so they agree on which retro belongs to which sprint.
 *
 * A board names its sprint in `sprintId`. Boards from before retros were
 * per sprint don't, and are placed by date instead: the current board
 * belongs to a sprint while today is in that sprint's retro window, an
 * archived board to the sprint whose window holds its archive day.
 */

import type { RetroBoard, Sprint } from "@/lib/stores/workspace-types";
import type { RetroFormat } from "@/lib/constants/retro-formats";
import { isExampleId } from "@/lib/utils/example-id";
import { hasSyntheticDates, localDay } from "@/lib/sprints/series";
import { addDays, dayOf, daysBetween } from "@/lib/impediments/model";
import { isOverallRetro, readTeams } from "./overall-format";

/** The current board's id. MUST match RB_ID in src/app/(tools)/retro/retro-client.tsx. */
export const RETRO_CURRENT_ID = "retro:current";

/** Days after a sprint's last day in which its retro can still be held or archived. */
export const RETRO_GRACE_DAYS = 7;

/** How long a card's text can be, on the board, from a hand-off or an agent. */
export const RETRO_CARD_MAX = 500;

/** Votes each person has: the board's "Votes each" setting. */
export type RetroVotes = NonNullable<RetroBoard["votesPerPerson"]>;

/** The choices for "Votes each", fewest first. */
export const RETRO_VOTE_OPTIONS: readonly RetroVotes[] = [3, 5, 8];

/** Votes each person has on a board that doesn't say (every board from before the setting). */
export const DEFAULT_RETRO_VOTES: RetroVotes = 3;

/** Whether `v` is one of the "Votes each" choices. */
export function isRetroVotes(v: unknown): v is RetroVotes {
  return typeof v === "number" && (RETRO_VOTE_OPTIONS as readonly number[]).includes(v);
}

/** Votes each person has on `board`: its setting, else the default. */
export function retroVotes(board: { votesPerPerson?: unknown } | null | undefined): RetroVotes {
  const v = board?.votesPerPerson;
  return isRetroVotes(v) ? v : DEFAULT_RETRO_VOTES;
}

// The local calendar day of a timestamp, shared with the flow charts.
export { localDay };

/** The days `sprint`'s retro can fall in: its first day to a week after its last. */
export function retroWindow(
  sprint: Pick<Sprint, "startDate" | "endDate">
): { start: string; end: string } | null {
  if (hasSyntheticDates(sprint)) return null;
  const start = dayOf(sprint.startDate);
  const end = dayOf(sprint.endDate);
  if (!start || !end) return null;
  return { start, end: addDays(end, RETRO_GRACE_DAYS) };
}

/** Of `candidates` whose retro windows hold `day`, the one that ended nearest to it. */
function nearestRetroSprint(day: string, candidates: readonly Sprint[]): Sprint | undefined {
  let best: { sprint: Sprint; distance: number; ended: boolean } | null = null;
  for (const s of candidates) {
    const w = retroWindow(s);
    if (!w || day < w.start || day > w.end) continue;
    const end = dayOf(s.endDate) as string;
    const distance = Math.abs(daysBetween(end, day));
    const ended = end <= day;
    if (!best || distance < best.distance || (distance === best.distance && ended && !best.ended)) {
      best = { sprint: s, distance, ended };
    }
  }
  return best?.sprint;
}

/**
 * The sprint a retro held (or archived) on `day` looks back on: of the
 * sprints whose retro windows hold the day, the one that ended nearest to
 * it, so a retro two days into the next sprint is still the last one's. A
 * tie goes to the sprint that had already ended. Cancelled and example
 * sprints are left out: a new board is never tagged with one.
 */
export function retroSprintFor(day: string, sprints: readonly Sprint[]): Sprint | undefined {
  return nearestRetroSprint(
    day,
    sprints.filter((s) => s.status !== "cancelled" && !isExampleId(s.id))
  );
}

/** The sprint a board names, if it names one. */
export function boardSprintId(board: Pick<RetroBoard, "sprintId">): string | undefined {
  return typeof board.sprintId === "string" && board.sprintId ? board.sprintId : undefined;
}

/** Whether an archived board is `sprint`'s retro, by the sprint it names or its archive day. */
export function isArchivedRetroOf(
  board: RetroBoard,
  sprint: Sprint,
  sprints: readonly Sprint[]
): boolean {
  const tagged = boardSprintId(board);
  if (tagged) return tagged === sprint.id;
  const day = localDay(board.archivedAt);
  if (!day) return false;
  // `sprint` always competes (the cockpit asks about example sprints too).
  const others = sprints.filter((s) => s.id !== sprint.id && s.status !== "cancelled");
  return nearestRetroSprint(day, [sprint, ...others])?.id === sprint.id;
}

/** Whether a board holds anything of the team's (example cards don't count). */
export function hasOwnCards(board: Pick<RetroBoard, "cards">): boolean {
  return board.cards.some((c) => !isExampleId(c.id));
}

export interface SprintRetro {
  /** The current board, when it has the team's cards and is this sprint's retro in progress. */
  current?: RetroBoard;
  /** This sprint's archived retro (the latest, if several). */
  archived?: RetroBoard;
}

/**
 * `sprint`'s retro. The current board is its retro in progress when it
 * names the sprint, or, naming none, while today is in the sprint's window
 * (any day for a sprint without dates), so an old sprint doesn't claim
 * today's board. A board with only example cards isn't anyone's retro, and
 * an overall retro (lib/retro/overall-format) is never a team's sprint
 * retro: not in the cockpit, not in `nextRetroSprint`, not in
 * tool.retro.start.
 */
export function retroFor(
  boards: readonly RetroBoard[],
  sprint: Sprint,
  sprints: readonly Sprint[],
  today: string
): SprintRetro {
  const out: SprintRetro = {};
  const window = retroWindow(sprint);
  for (const board of boards) {
    if (isOverallRetro(board)) continue;
    const tagged = boardSprintId(board);
    if (!board.archivedAt) {
      if (board.id !== RETRO_CURRENT_ID || !hasOwnCards(board)) continue;
      const mine = tagged
        ? tagged === sprint.id
        : !window || (today >= window.start && today <= window.end);
      if (mine) out.current = board;
      continue;
    }
    if (!isArchivedRetroOf(board, sprint, sprints)) continue;
    if (!out.archived || board.archivedAt > (out.archived.archivedAt ?? "")) out.archived = board;
  }
  return out;
}

/**
 * The sprint a new board looks back on when nobody names one: the sprint
 * whose retro window holds `today`, of those whose retro isn't archived yet
 * (the cockpit's rule), so the week after a sprint's retro was archived the
 * next board is the next sprint's, not a second one for the same sprint.
 * The Retro page's format picker and tool.retro.start / list_state share it.
 */
export function nextRetroSprint(
  boards: readonly RetroBoard[],
  sprints: readonly Sprint[],
  today: string
): Sprint | undefined {
  const due = sprints.filter((s) => !retroFor(boards, s, sprints, today).archived);
  return retroSprintFor(today, due);
}

/**
 * The newest archived board, which a new retro follows (its actions can be
 * carried over). A team's retro never follows an overall one, so by
 * default overall retros are left out; with `overall: true` only they
 * count, for the next overall retro.
 */
export function newestArchivedRetro(
  boards: readonly RetroBoard[],
  { overall = false }: { overall?: boolean } = {}
): RetroBoard | undefined {
  let best: RetroBoard | undefined;
  for (const b of boards) {
    if (typeof b.archivedAt !== "string") continue;
    if (isOverallRetro(b) !== overall) continue;
    if (!best || b.archivedAt > (best.archivedAt ?? "")) best = b;
  }
  return best;
}

/**
 * A new, empty current board in `format`, following `previousRetroId` (the
 * newest archive, usually), looking back on `sprintId` and with
 * `votesPerPerson` votes each when given. An overall retro takes its
 * `teams` instead of a sprint (kept only when they are valid teams). The
 * Retro page's format picker, the retro hand-offs and agents start boards
 * through this one builder.
 */
export function blankRetroBoard(
  format: RetroFormat,
  opts: {
    previousRetroId?: string;
    sprintId?: string;
    votesPerPerson?: RetroVotes;
    teams?: readonly string[];
  } = {}
): RetroBoard {
  const teams = opts.teams ? readTeams(opts.teams) : null;
  return {
    id: RETRO_CURRENT_ID,
    format,
    phase: "write",
    cards: [],
    userVotes: 0,
    timerSeconds: 300,
    timerRunning: false,
    discussingIndex: 0,
    ...(opts.previousRetroId ? { previousRetroId: opts.previousRetroId } : {}),
    ...(opts.sprintId ? { sprintId: opts.sprintId } : {}),
    ...(isRetroVotes(opts.votesPerPerson) ? { votesPerPerson: opts.votesPerPerson } : {}),
    ...(teams ? { teams } : {}),
  };
}
