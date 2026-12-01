/**
 * Flow Games' data-aware next steps: after a game about flow, the team's
 * own flow. Pure: no store, no React, no "use client" module. Example rows
 * never count. At most two steps, in this order:
 *
 *   1. flow-games-over-limit: a Flow board's In progress or Review holds
 *      more cards than its limit (a limit above 0).
 *   2. flow-games-sprint-over-limit: otherwise, the active sprint's stories
 *      in progress or in review pass the same limits, as the Kanban page's
 *      sprint view counts them.
 *   3. flow-games-no-limit: otherwise, a board with cards in progress and
 *      no limit on In progress or Review (boards start with 3 and 2, so a
 *      team turned it off).
 *   4. flow-games-too-much-wip: with two people or more on the team, the
 *      active sprint has more stories in progress than people.
 *
 * The column labels are written here, as the Kanban page names them;
 * nothing is imported from its page.
 */

import type { KanbanColumnId, Sprint, Story, Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { sprintsNewestFirst } from "@/lib/sprints/series";
import { isExampleId } from "@/lib/utils/example-id";

/** What the rule reads from the workspace. */
export interface FlowGamesStepsInput {
  boards: Workspace["kanbanBoards"];
  stories: Workspace["stories"];
  sprints: Workspace["sprints"];
  members: Workspace["teamMembers"];
}

/** The columns that hold work in progress, as the Kanban page labels them. */
const WIP_COLUMNS: readonly { id: KanbanColumnId; label: string; status: Story["status"] }[] = [
  { id: "in_progress", label: "In progress", status: "in_progress" },
  { id: "review", label: "Review", status: "review" },
];
/** A board's limits when the team has no board yet (the Kanban page's defaults). */
const DEFAULT_LIMITS: Partial<Record<KanbanColumnId, number>> = { in_progress: 3, review: 2 };

const cards = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;
/** "1 story is", "6 stories are". */
const storiesAre = (n: number) => (n === 1 ? "1 story is" : `${n} stories are`);

type Board = NonNullable<Workspace["kanbanBoards"]>[number];

const realBoards = (boards: FlowGamesStepsInput["boards"]): Board[] =>
  (Array.isArray(boards) ? boards : []).filter(
    (b): b is Board =>
      !!b && typeof b === "object" && typeof b.id === "string" && !isExampleId(b.id)
  );

/** A board's cards in a column, its example cards left out. */
function held(board: Board, col: KanbanColumnId): number {
  return (Array.isArray(board.cards) ? board.cards : []).filter(
    (c) => c && c.column === col && !isExampleId(c.id)
  ).length;
}

const limitOf = (board: Board | undefined, col: KanbanColumnId): number => {
  const v = board?.wipLimits?.[col];
  return typeof v === "number" && Number.isFinite(v) ? v : (DEFAULT_LIMITS[col] ?? 0);
};

/** The sprint running now: the newest active one that isn't the example's. */
function activeSprint(sprints: FlowGamesStepsInput["sprints"]): Sprint | undefined {
  const real = (Array.isArray(sprints) ? sprints : []).filter(
    (s) => s && typeof s.id === "string" && !isExampleId(s.id)
  );
  return sprintsNewestFirst(real).find((s) => s.status === "active");
}

function overLimit(boards: readonly Board[]): NextStep | null {
  for (const board of boards) {
    for (const col of WIP_COLUMNS) {
      const limit = limitOf(board, col.id);
      const n = held(board, col.id);
      if (limit > 0 && n > limit) {
        return {
          id: "flow-games-over-limit",
          label: "Finish work before starting more",
          detail: `${col.label} holds ${cards(n)}, limit ${limit}.`,
          href: "/kanban",
        };
      }
    }
  }
  return null;
}

function sprintOverLimit(
  board: Board | undefined,
  sprint: Sprint | undefined,
  inSprint: readonly Story[]
): NextStep | null {
  if (!sprint) return null;
  for (const col of WIP_COLUMNS) {
    const limit = limitOf(board, col.id);
    const n = inSprint.filter((s) => s.status === col.status).length;
    if (limit > 0 && n > limit) {
      const where = col.id === "review" ? "in review" : "in progress";
      return {
        id: "flow-games-sprint-over-limit",
        label: "Finish work before starting more",
        detail: `${storiesAre(n)} ${where} in “${sprint.name}”, limit ${limit}.`,
        href: "/kanban",
      };
    }
  }
  return null;
}

function noLimit(boards: readonly Board[]): NextStep | null {
  for (const board of boards) {
    for (const col of WIP_COLUMNS) {
      const n = held(board, col.id);
      if (n > 0 && limitOf(board, col.id) <= 0) {
        return {
          id: "flow-games-no-limit",
          label: "Set WIP limits on your Kanban board",
          detail: `${col.label} has no limit and holds ${cards(n)}.`,
          href: "/kanban",
        };
      }
    }
  }
  return null;
}

/** Its next steps: at most two. */
export function flowGamesSteps(s: FlowGamesStepsInput): NextStep[] {
  const boards = realBoards(s.boards);
  const sprint = activeSprint(s.sprints);
  const inSprint = sprint
    ? (Array.isArray(s.stories) ? s.stories : []).filter(
        (st) => st && st.sprintId === sprint.id && !isExampleId(st.id)
      )
    : [];
  const steps: NextStep[] = [];
  const first =
    overLimit(boards) ?? sprintOverLimit(boards[0], sprint, inSprint) ?? noLimit(boards);
  if (first) steps.push(first);

  const people = (Array.isArray(s.members) ? s.members : []).filter(
    (m) => m && typeof m.id === "string" && !isExampleId(m.id)
  ).length;
  const wip = inSprint.filter((st) => st.status === "in_progress" || st.status === "review").length;
  if (sprint && people >= 2 && wip > people) {
    steps.push({
      id: "flow-games-too-much-wip",
      label: "See how work flows in Flow Insights",
      detail: `${storiesAre(wip)} in progress for ${people} people in “${sprint.name}”.`,
      href: "/flow-insights",
    });
  }
  return steps.slice(0, 2);
}
