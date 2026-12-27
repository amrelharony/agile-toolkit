/**
 * Closing a sprint from the cockpit: the sprint becomes "Done" with its
 * completed points, and its unfinished stories go where the close dialog
 * said, as one change with one Undo. Stories move the way Sprint Planning
 * moves them (its writer), so their flow stamps agree, and each move is
 * recorded as a carry-over in the story's sprint history.
 *
 * The close dialog's finished step can then record the team's answer to
 * "Did we meet the sprint goal?" as part of the same close (`answerGoal`):
 * the one Undo takes the answer back with the sprint and its stories.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, SprintGoal, SprintGoalOutcome, Story } from "@/lib/stores/workspace-types";
import { goalDocId } from "@/lib/sprints/goal-doc";
import { createSprint, setStorySprint, updateSprint } from "@/lib/sprints/store";
import type { CarryOverPlan } from "@/components/sprints/close-sprint-dialog";
import { liveWriter, placeStory, undoOfMove } from "@/app/(tools)/sprint-planning/writer";
import { viewGoal } from "@/app/(tools)/sprint-goal/doc";
import { withOutcome, withoutOutcome, type OutcomeValues } from "@/app/(tools)/sprint-goal/outcome";
import { putBack, sameStored } from "@/lib/utils/put-back";
import { keptNote, undoNote } from "@/lib/utils/undo-note";

export interface ClosedSprint {
  /** The sprint as saved. */
  sprint: Sprint;
  /** The sprint the unfinished stories moved into, if they did. */
  movedTo?: Sprint;
  /** The next sprint, when closing created it. */
  created?: Sprint;
  /** Unfinished stories that left the sprint (0 when they wait in Sprint Planning). */
  moved: number;
  /** Done stories sent back to the backlog for missing the Definition of Done. */
  sentBack: number;
  /**
   * Record the team's answer to "Did we meet the sprint goal?" as part of
   * this close, on the sprint's goal document (the field the Sprint Goal
   * page writes). `revert` takes it back with the rest. Nothing happens
   * once the close was undone, or if the sprint is gone.
   */
  answerGoal: (values: OutcomeValues) => void;
  /**
   * Put the sprint, its stories and any created sprint back as they were,
   * and take back a goal answer this close recorded. What was changed since
   * the close stays (`undoOfMove`, `putBack`).
   */
  revert: () => void;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What happens to the stories the close moves, in words, for its toast. */
export function carryOverLine(plan: CarryOverPlan | undefined): string | undefined {
  const back = plan?.sendBack?.length ?? 0;
  const lines = [
    unfinishedLine(plan),
    back > 0
      ? `${plural(back, "done story", "done stories")} went back to the backlog to meet the Definition of Done.`
      : undefined,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join(" ") : undefined;
}

/** Where the unfinished stories go, in words. */
function unfinishedLine(plan: CarryOverPlan | undefined): string | undefined {
  const n = plan?.stories.length ?? 0;
  if (!plan || n === 0) return undefined;
  const stories = plural(n, "unfinished story", "unfinished stories");
  switch (plan.target) {
    case "next":
      return plan.nextSprint
        ? `${stories} moved to ${plan.nextSprint.name}.`
        : `${stories} moved to a new sprint, ${plan.newSprint?.name ?? "the next one"}.`;
    case "backlog":
      return `${stories} went back to the backlog.`;
    case "later":
      return `${stories} wait in Sprint Planning.`;
  }
}

/**
 * Close sprint `id` with `pointsCompleted` and carry its unfinished stories
 * over as `plan` says. The stories are read from the store as they are now
 * (one done since the dialog opened stays put). "Next sprint" uses the
 * planned sprint if it still exists, else creates the new one. Done stories
 * the plan sends back (`sendBack`) leave the sprint for the backlog, not
 * done any more. Returns null when the sprint is gone.
 */
export function closeSprint(
  id: string,
  pointsCompleted: number,
  plan?: CarryOverPlan
): ClosedSprint | null {
  const ws = useWorkspaceStore.getState();
  const before = ws.sprints.find((s) => s.id === id);
  if (!before) return null;
  const listed = new Set((plan?.stories ?? []).map((s) => s.id));
  const stories: Story[] = ws.stories.filter(
    (s) => listed.has(s.id) && s.sprintId === id && s.status !== "done"
  );
  const returned = new Set((plan?.sendBack ?? []).map((s) => s.id));
  const undone = ws.stories.filter(
    (s) => returned.has(s.id) && s.sprintId === id && s.status === "done"
  );

  const sprint = updateSprint(id, { status: "completed", pointsCompleted }) ?? before;
  let movedTo: Sprint | undefined;
  let created: Sprint | undefined;
  if (plan?.target === "next" && stories.length > 0) {
    const planned = plan.nextSprint;
    movedTo = planned ? ws.sprints.find((s) => s.id === planned.id) : undefined;
    if (!movedTo && plan.newSprint) movedTo = created = createSprint(plan.newSprint);
    if (movedTo) {
      for (const s of stories) {
        // Recorded as a carry-over, so the trends can tell it from a descope.
        setStorySprint(s.id, movedTo.id, { carriedOver: true });
        placeStory(liveWriter, s.id, movedTo.id, s.status === "backlog" ? "todo" : s.status);
      }
    }
  } else if (plan?.target === "backlog") {
    for (const s of stories) {
      setStorySprint(s.id, undefined, { carriedOver: true });
      placeStory(liveWriter, s.id, undefined, "backlog");
    }
  }
  const moved = movedTo || plan?.target === "backlog" ? stories.length : 0;
  for (const s of undone) {
    setStorySprint(s.id, undefined, { carriedOver: true });
    placeStory(liveWriter, s.id, undefined, "backlog");
  }
  // As the store holds them now, for the Undo to tell what was changed since.
  const stored = (sprintId: string | undefined) =>
    useWorkspaceStore.getState().sprints.find((s) => s.id === sprintId);
  const savedSprint = stored(id) ?? sprint;
  const savedNext = stored(created?.id);
  const undoMove = undoOfMove(liveWriter, [...(moved > 0 ? stories : []), ...undone]);

  let reverted = false;
  // The answer the goal held before this close recorded one (usually none),
  // whether the goal document existed then or was made for the answer, and
  // the document as the answer last wrote it.
  let answered: {
    before: SprintGoalOutcome | undefined;
    existed: boolean;
    written: SprintGoal;
  } | null = null;

  return {
    sprint,
    ...(movedTo ? { movedTo } : {}),
    ...(created ? { created } : {}),
    moved,
    sentBack: undone.length,
    answerGoal: (values) => {
      if (reverted) return;
      const now = useWorkspaceStore.getState();
      const current = now.sprints.find((s) => s.id === id);
      if (!current) return;
      // As the Sprint Goal page writes it: a sprint without a goal document
      // gets one, goal statement included.
      const { doc, stored } = viewGoal(now.sprintGoals ?? [], current);
      const written = withOutcome(doc, values);
      answered = answered
        ? { ...answered, written }
        : { before: doc.outcome, existed: stored, written };
      now.upsertSprintGoal(written);
    },
    revert: () => {
      reverted = true;
      // Removed since: its stories have nowhere to go back to.
      const open = stored(id);
      if (!open) {
        undoNote(`Not undone: ${before.name} was removed since.`);
        return;
      }
      undoMove();
      const now = useWorkspaceStore.getState();
      if (answered) {
        const docId = goalDocId(id);
        const doc = (now.sprintGoals ?? []).find((d) => d.id === docId);
        // A document made only to hold the answer goes with it, unless it was
        // edited since (the Sprint Goal page): then, like one that was there,
        // it keeps the edits and gets its earlier answer back. An answer
        // given since (another tab, an agent) stays.
        if (doc && !answered.existed && sameStored(doc, answered.written)) {
          now.removeSprintGoal(docId);
        } else if (doc && sameStored(doc.outcome, answered.written.outcome)) {
          now.upsertSprintGoal(withoutOutcome(doc, answered.before));
        } else if (doc) {
          undoNote(`Kept the answer on ${before.name}'s goal: it changed again since.`);
        }
      }
      // The next sprint this close made goes, unless it was planned into since.
      const next = stored(created?.id);
      const used = now.stories.some((s) => s.sprintId === next?.id);
      if (next && !used && sameStored(next, savedNext)) now.removeSprint(next.id);
      // What was changed on the sprint since the close stays.
      now.upsertSprint(putBack(open, before, savedSprint, undefined, keptNote(before.name)));
    },
  };
}
