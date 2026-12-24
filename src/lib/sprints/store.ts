/**
 * Writes to the shared sprints, their series and their stories' status. Each
 * helper reads the workspace at the moment it writes (never a React copy
 * that may be stale), so two tools open in the same tab can't overwrite each
 * other's day.
 */

import { nanoid } from "nanoid";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, SprintSeries, Story, StoryStatus } from "@/lib/stores/workspace-types";
import { seriesFor } from "./series";
import { withStoryBlocked, withStoryStatus, withStorySprint } from "./story-status";
import { withStoryDodCheck } from "@/lib/dod/model";

/**
 * Save `next` over `current` and return the story as the store keeps it,
 * read back after the write: the store stamps a story's writes itself (its
 * sprint moves, refinements and blocked spells), so the copy handed in is
 * not always what was saved. No write, and `current` back, when `next` is
 * `current`.
 */
function saveStory(current: Story, next: Story): Story {
  if (next === current) return current;
  useWorkspaceStore.getState().upsertStory(next);
  return useWorkspaceStore.getState().stories.find((s) => s.id === next.id) ?? next;
}

/**
 * Move a story to `status`, stamping when work started, when it was done and
 * the change history (./story-status.ts). The one writer of a story's status
 * in the app, so cycle time and flow charts can trust the stamps. Returns
 * the story as saved, or null if it doesn't exist; no write when the status
 * is unchanged.
 */
export function setStoryStatus(
  id: string,
  status: StoryStatus,
  at: string = new Date().toISOString()
): Story | null {
  const ws = useWorkspaceStore.getState();
  const current = ws.stories.find((s) => s.id === id);
  if (!current) return null;
  return saveStory(current, withStoryStatus(current, status, at));
}

/**
 * Move a story into `sprintId` (undefined: back to the backlog), recording
 * the move. The store records any change of a story's sprint by itself; use
 * this to mark a move as a carry-over (`carriedOver`), which only the
 * writer knows. Returns the story as saved, or null if it doesn't exist.
 */
export function setStorySprint(
  id: string,
  sprintId: string | undefined,
  {
    at = new Date().toISOString(),
    carriedOver = false,
  }: { at?: string; carriedOver?: boolean } = {}
): Story | null {
  const ws = useWorkspaceStore.getState();
  const current = ws.stories.find((s) => s.id === id);
  if (!current) return null;
  return saveStory(current, withStorySprint(current, sprintId, at, { carriedOver }));
}

/** Flag a story as blocked, or clear the flag. Returns the story as saved, or null. */
export function setStoryBlocked(id: string, blocked: boolean): Story | null {
  const ws = useWorkspaceStore.getState();
  const current = ws.stories.find((s) => s.id === id);
  if (!current) return null;
  return saveStory(current, withStoryBlocked(current, blocked));
}

/**
 * Tick (or untick) a Definition-of-Done criterion on a story's card
 * (lib/dod/model withStoryDodCheck). Returns the story as saved, or null if
 * it doesn't exist; no write when nothing changes.
 */
export function setStoryDodCheck(
  id: string,
  criterionId: string,
  checked: boolean,
  at: string = new Date().toISOString()
): Story | null {
  const ws = useWorkspaceStore.getState();
  const current = ws.stories.find((s) => s.id === id);
  if (!current) return null;
  return saveStory(current, withStoryDodCheck(current, criterionId, checked, at));
}

/** Apply `update` to the stored series for `sprintId` (or an empty one) and save it. */
export function updateSeries(
  sprintId: string,
  update: (series: SprintSeries) => SprintSeries
): SprintSeries {
  const ws = useWorkspaceStore.getState();
  const next = update(seriesFor(ws.sprintSeries, sprintId));
  ws.upsertSprintSeries({ ...next, id: sprintId });
  return next;
}

/** Patch a stored sprint. Returns the updated sprint, or null if it doesn't exist. */
export function updateSprint(id: string, patch: Partial<Omit<Sprint, "id">>): Sprint | null {
  const ws = useWorkspaceStore.getState();
  const current = ws.sprints.find((s) => s.id === id);
  if (!current) return null;
  const next = { ...current, ...patch };
  ws.upsertSprint(next);
  return next;
}

/** A new sprint id (same shape agents get from `workspace.sprint.create`). */
export function newSprintId(): string {
  return `sprint_${nanoid(8)}`;
}

/** Save a new sprint and return it. */
export function createSprint(fields: Omit<Sprint, "id"> & { id?: string }): Sprint {
  const sprint: Sprint = { ...fields, id: fields.id ?? newSprintId() };
  useWorkspaceStore.getState().upsertSprint(sprint);
  return sprint;
}

/** What a story's place in the flow is made of: what `removeSprint` changes and Undo puts back. */
const FLOW_FIELDS = [
  "sprintId",
  "status",
  "startedAt",
  "doneAt",
  "statusHistory",
  "sprintHistory",
] as const satisfies readonly (keyof Story)[];

/** `now` with its flow fields as `before` had them; anything else edited since stays. */
function withFlowPutBack(now: Story, before: Story): Story {
  const next: Story = { ...now };
  for (const key of FLOW_FIELDS) {
    if (before[key] === undefined) delete next[key as "sprintId"];
    else (next as unknown as Record<string, unknown>)[key] = before[key];
  }
  return next;
}

/**
 * Remove a sprint and its series together, returning a function that puts
 * everything back (for an Undo toast): the sprint, its series, the stories
 * planned into it as they were (their status, when work started and their
 * history included) and canvas cards pointing at it. A story or a card is
 * only restored if nothing moved it since.
 */
export function removeSprintWithSeries(id: string): (() => void) | null {
  const ws = useWorkspaceStore.getState();
  const sprint = ws.sprints.find((s) => s.id === id);
  if (!sprint) return null;
  const series = ws.sprintSeries?.find((s) => s.id === id);
  const planned = ws.stories.filter((s) => s.sprintId === id);
  const cardRefs = (ws.whiteboardObjects ?? [])
    .filter((o) => o.sourceRef?.tool === "sprint" && o.sourceRef.entityId === id)
    .map((o) => ({ id: o.id, sourceRef: o.sourceRef }));
  ws.removeSprint(id);
  return () => {
    const now = useWorkspaceStore.getState();
    now.upsertSprint(sprint);
    if (series) now.upsertSprintSeries(series);
    now.bulkUpsertStories(
      planned.flatMap((before) => {
        const story = now.stories.find((s) => s.id === before.id);
        const left = before.status === "done" ? "done" : "backlog";
        return story && !story.sprintId && story.status === left
          ? [withFlowPutBack(story, before)]
          : [];
      })
    );
    if (cardRefs.length > 0) {
      const at = new Date().toISOString();
      const objects = useWorkspaceStore.getState().whiteboardObjects ?? [];
      const relinked = cardRefs.flatMap(({ id: objectId, sourceRef }) => {
        const o = objects.find((x) => x.id === objectId);
        // version + updatedAt bump so peers accept the change (last write wins).
        return o && !o.sourceRef
          ? [{ ...o, sourceRef, version: o.version + 1, updatedAt: at }]
          : [];
      });
      if (relinked.length > 0) useWorkspaceStore.getState().upsertWhiteboardObjects(relinked);
    }
  };
}
