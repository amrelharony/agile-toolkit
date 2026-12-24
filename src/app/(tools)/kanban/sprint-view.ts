/**
 * The Sprint board's logic: the selected sprint's stories laid out by
 * status, how long each has sat in its column, WIP-limit nudges, the
 * header's verdict and how a move is undone. Pure, so the board, its
 * Markdown export and the tests agree.
 */

import type {
  DodCriterion,
  KanbanColumnId,
  Sprint,
  Story,
  StoryStatus,
} from "@/lib/stores/workspace-types";
import { completionPct } from "@/lib/sprints/metrics";
import type { StoryProgress } from "@/lib/sprints/progress";
import { checkedOf, heldTo, meetsDod, type DodCriteria, type HeldSprint } from "@/lib/dod/model";
import { fmt } from "@/lib/charts/chart-text";
import { DAY_MS } from "./flow-view";

export type SprintColumnId = "todo" | "in_progress" | "review" | "done";

export interface SprintColumn {
  id: SprintColumnId;
  label: string;
  /** The status a story moved here gets. */
  status: StoryStatus;
  /** The Flow board column whose WIP limit this one shares. */
  wipKey: KanbanColumnId;
}

/**
 * Four columns over `Story.status`. A sprint story still marked "backlog"
 * (planned in but not started) waits in To do; moving a story to To do
 * writes "todo". The limits are the Flow board's, with Ready standing in
 * for To do, so a team sets its WIP limits once. To do is the sprint's
 * queue, though: its count shows against the limit, but only the columns
 * of work in progress nudge (see `sprintBreaches`).
 */
export const SPRINT_COLUMNS: readonly SprintColumn[] = [
  { id: "todo", label: "To do", status: "todo", wipKey: "ready" },
  { id: "in_progress", label: "In progress", status: "in_progress", wipKey: "in_progress" },
  { id: "review", label: "Review", status: "review", wipKey: "review" },
  { id: "done", label: "Done", status: "done", wipKey: "done" },
];

export const SPRINT_COLUMN_LABEL = Object.fromEntries(
  SPRINT_COLUMNS.map((c) => [c.id, c.label])
) as Record<SprintColumnId, string>;

export function sprintColumn(id: SprintColumnId): SprintColumn {
  return SPRINT_COLUMNS.find((c) => c.id === id) ?? SPRINT_COLUMNS[0];
}

export function isSprintColumnId(value: unknown): value is SprintColumnId {
  return SPRINT_COLUMNS.some((c) => c.id === value);
}

/** The column a status shows in. An unknown status (a newer build, a hand edit) waits in To do. */
export function sprintColumnOf(status: StoryStatus | string): SprintColumnId {
  return status === "in_progress" || status === "review" || status === "done" ? status : "todo";
}

/**
 * A completed or cancelled sprint. Its board is a record of what the
 * sprint delivered (its velocity, review and burndown read it), so it opens
 * read-only: moving a done story out would clear its done time, as Sprint
 * Planning refuses to plan into a closed sprint for the same reason.
 */
export function isClosedSprint(sprint: Partial<Pick<Sprint, "status">>): boolean {
  return sprint.status === "completed" || sprint.status === "cancelled";
}

/** Why a closed sprint's board can't be changed, for the note above it. */
export function closedBoardNote(sprint: Pick<Sprint, "name" | "status">): string {
  const state = sprint.status === "cancelled" ? "cancelled" : "completed";
  return `${sprint.name} is ${state}, so its board is read-only: moving its stories now would change what the sprint delivered. Pick an open sprint to keep working.`;
}

/** The sprint's stories by column, each column in stored order. */
export function storiesByColumn(
  stories: readonly Story[],
  sprintId: string
): Record<SprintColumnId, Story[]> {
  const out: Record<SprintColumnId, Story[]> = { todo: [], in_progress: [], review: [], done: [] };
  for (const story of stories) {
    if (story.sprintId === sprintId) out[sprintColumnOf(story.status)].push(story);
  }
  return out;
}

const valid = (iso: string | undefined): iso is string =>
  typeof iso === "string" && Number.isFinite(Date.parse(iso));

/**
 * When the story entered the column it is in, or null when nothing says.
 * From the status history when its last entry is the current status.
 * Never walked back over an earlier "backlog" entry, although a backlog
 * story waits in To do too: Sprint Planning writes "backlog" when it moves
 * a story out of the sprint and "todo" when it plans it back in, so the
 * time before is product backlog, not this sprint's To do. Otherwise, for
 * a story moved before the history was kept or edited by hand: when work
 * started (In progress, Review) or when it was done.
 */
export function columnEnteredAt(story: Story): string | null {
  const col = sprintColumnOf(story.status);
  const history = story.statusHistory ?? [];
  const last = history[history.length - 1];
  if (last && last.status === story.status && valid(last.at)) return last.seen ? null : last.at;
  if (col === "done") return valid(story.doneAt) ? story.doneAt : null;
  if (col === "in_progress" || col === "review") {
    return valid(story.startedAt) ? story.startedAt : null;
  }
  return null;
}

/** Whole days the story has been in its column (0 on the day it moved), or null when unknown. */
export function daysInColumn(story: Story, now: Date): number | null {
  const at = columnEnteredAt(story);
  if (at === null) return null;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / DAY_MS));
}

export interface SprintBreach {
  column: SprintColumnId;
  label: string;
  count: number;
  limit: number;
}

/** Whether a column over its limit nudges: only the work in progress does (see below). */
export const nudges = (col: SprintColumnId) => col === "in_progress" || col === "review";

/**
 * Columns of work in progress (In progress, Review) holding more stories
 * than their limit. To do is the sprint's queue and Done is finished, so
 * neither nudges: To do shares the Flow board's Ready limit (5 unless the
 * team changed it), and a sprint planned with more stories than that would
 * have warned from day one, before anyone started anything.
 */
export function sprintBreaches(
  byColumn: Record<SprintColumnId, readonly Story[]>,
  wipLimits: Partial<Record<KanbanColumnId, number>>
): SprintBreach[] {
  return SPRINT_COLUMNS.flatMap(({ id, label, wipKey }) => {
    if (!nudges(id)) return [];
    const limit = wipLimits[wipKey] ?? 0;
    const count = byColumn[id].length;
    return limit > 0 && count > limit ? [{ column: id, label, count, limit }] : [];
  });
}

const stories = (n: number) => `${n} ${n === 1 ? "story" : "stories"}`;

/**
 * "In progress has 5 stories, limit 3: finish something before starting
 * more." A nudge, never a block: the move has already happened.
 */
export function wipNudge(b: SprintBreach): string {
  return `${b.label} has ${stories(b.count)}, limit ${b.limit}: finish something before starting more.`;
}

/**
 * "DoD not met: Code reviewed and Tests pass in CI are still open." A
 * nudge, never a block: a story moved to Done with required criteria
 * unticked is done, and the DoD page counts it as missing them.
 */
export function dodNudge(open: readonly string[]): string {
  const names =
    open.length <= 1
      ? open.join("")
      : `${open.slice(0, -1).join(", ")} and ${open[open.length - 1]}`;
  return `DoD not met: ${names} ${open.length === 1 ? "is" : "are"} still open.`;
}

/**
 * "Moved “Pay by card” to Review." plus the nudge when the move went over
 * the limit, and for a move to Done, the DoD criteria still open.
 */
export function moveMessage(
  title: string,
  to: SprintColumnId,
  breach?: SprintBreach,
  dodOpen?: readonly string[]
): string {
  const moved = `Moved “${title.trim() || "story"}” to ${SPRINT_COLUMN_LABEL[to]}.`;
  const parts = [moved];
  if (breach) parts.push(wipNudge(breach));
  if (to === "done" && dodOpen && dodOpen.length > 0) parts.push(dodNudge(dodOpen));
  return parts.join(" ");
}

/**
 * The done stories that miss a required criterion of the Definition of
 * Done, ticked on their cards (`meetsDod` from lib/dod/model, against the
 * criteria as they are today; on a closed sprint's board, those that applied
 * when each was done: `heldTo`). None when nothing is required.
 */
export function doneMissingDod(
  done: readonly Story[],
  dod: DodCriteria,
  sprint: HeldSprint = {}
): Story[] {
  return done.filter((s) => s.status === "done" && meetsDod(s, heldTo(s, dod, sprint)) === false);
}

/** The criteria on a story's card: those `doneMissingDod` holds it to, and any it ticked. */
export function cardCriteria(
  story: Story,
  dod: readonly DodCriterion[],
  sprint: HeldSprint
): DodCriterion[] {
  const held = heldTo(story, { items: dod }, sprint).items;
  const ticked = checkedOf(story);
  return dod.filter((c) => held.includes(c) || ticked.has(c.id));
}

const pointsText = (n: number) => `${fmt(n)} ${n === 1 ? "point" : "points"}`;

/**
 * The header's one sentence: how far the sprint has come, then the one
 * thing that most needs the team's attention (blocked stories, a column
 * over its limit, a story in work for too long (`late`, lib/kanban/late),
 * done stories that miss the Definition of Done, unestimated stories,
 * nothing started). `dodMissing` is how many done
 * stories miss a required DoD criterion (`doneMissingDod`); a sprint with
 * every story done still says so. A closed sprint's board is read-only, its
 * DoD checklists included, so there the caveat says how the sprint ended,
 * in the past tense: no "first" or "yet" for something nobody can do on it
 * any more.
 */
export function sprintBoardVerdict(
  sprint: Pick<Sprint, "name"> & Partial<Pick<Sprint, "status">>,
  progress: StoryProgress,
  breaches: readonly SprintBreach[],
  dodMissing = 0,
  late: string | null = null
): string {
  const { count, doneCount, scope, done } = progress;
  const closed = isClosedSprint(sprint);
  if (count === 0) {
    return closed
      ? `${sprint.name} ended with no stories.`
      : `No stories are planned into ${sprint.name} yet.`;
  }
  if (doneCount === count) {
    const short =
      dodMissing === 0
        ? ""
        : closed
          ? `, but ${dodMissing} didn't meet the DoD`
          : `, but ${dodMissing} ${dodMissing === 1 ? "doesn't" : "don't"} meet the DoD yet`;
    return `Every story in ${sprint.name} is done${scope > 0 ? `: ${pointsText(scope)}` : ""}${short}.`;
  }
  const pct = completionPct(done, scope);
  const base =
    scope > 0 && pct !== null
      ? `${fmt(done)} of ${pointsText(scope)} done (${pct}%)`
      : `${doneCount} of ${stories(count)} done`;
  const started = progress.byStatus.in_progress.count + progress.byStatus.review.count;
  const flowing = breaches[0];
  let caveat = "";
  if (progress.blocked > 0) {
    const n = progress.blocked;
    caveat = closed
      ? `; ${stories(n)} ${n === 1 ? "was" : "were"} still blocked`
      : `; ${stories(n)} ${n === 1 ? "is" : "are"} blocked, so unblock ${n === 1 ? "it" : "them"} first`;
  } else if (flowing) {
    caveat = closed
      ? `; ${flowing.label} ended over its WIP limit`
      : `; ${flowing.label} is over its WIP limit, so finish something before starting more`;
  } else if (late && !closed) {
    caveat = `; ${late}, so ask what it is waiting for`;
  } else if (dodMissing > 0) {
    const n = dodMissing;
    caveat = closed
      ? `; ${n} done ${n === 1 ? "story" : "stories"} didn't meet the DoD`
      : `; ${n} done ${n === 1 ? "story doesn't" : "stories don't"} meet the DoD yet`;
  } else if (progress.unestimated > 0) {
    const n = progress.unestimated;
    caveat = closed
      ? `; ${stories(n)} had no estimate`
      : `; ${stories(n)} ${n === 1 ? "has" : "have"} no estimate yet`;
  } else if (started === 0 && doneCount === 0) {
    caveat = closed ? "; nothing was started" : "; nothing has been started yet";
  }
  return `${base}${caveat}.`;
}

/** Fields a move writes (through `withStoryStatus`), which an Undo puts back. */
const FLOW_KEYS = ["status", "startedAt", "doneAt", "statusHistory"] as const;

/**
 * Whether the story's latest change is still the move from `before` to
 * `movedTo`: its newest history entry is that move, right after the
 * history as it was. The status alone can't tell: To do → In progress →
 * Review → In progress ends where the first move did.
 */
function isLatestMove(current: Story, before: Story, movedTo: StoryStatus): boolean {
  if (current.status !== movedTo) return false;
  const now = current.statusHistory ?? [];
  const was = before.statusHistory ?? [];
  const last = now[now.length - 1];
  if (!last || last.status !== movedTo || last.from !== before.status) return false;
  const wasLast = was[was.length - 1];
  if (!wasLast) return now.length === 1;
  const prior = now[now.length - 2];
  return prior !== undefined && prior.at === wasLast.at && prior.status === wasLast.status;
}

/**
 * `current` with the move to `movedTo` undone: status, flow stamps and
 * history as they were in `before`, and every other field (an owner or a
 * blocked flag set since) as it is now. The flag comes back only when the
 * move itself cleared it, by going to Done, and with it the blocked spells
 * as they were, so the spell the move closed is open again (the store keeps
 * a log the write sets itself). Not through `FLOW_KEYS`: a spell opened
 * after a move to Review stays. Null when the story has moved again since,
 * so Undo never drags it back over a newer move.
 */
export function revertMove(current: Story, before: Story, movedTo: StoryStatus): Story | null {
  if (!isLatestMove(current, before, movedTo)) return null;
  const next: Story = { ...current };
  const target = next as unknown as Record<string, unknown>;
  for (const key of FLOW_KEYS) {
    if (before[key] === undefined) delete target[key];
    else target[key] = before[key];
  }
  if (movedTo === "done" && before.blocked) {
    next.blocked = true;
    if (before.blockLog === undefined) delete next.blockLog;
    else next.blockLog = before.blockLog;
  }
  return next;
}
