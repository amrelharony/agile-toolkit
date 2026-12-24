/**
 * Saves a history import, and takes it back. One write of the stories
 * whatever the size of the file (each write persists the whole workspace).
 */

import { nanoid } from "nanoid";
import { newSprintId } from "@/lib/sprints/store";
import { withRefinedPutBack } from "@/lib/sprints/story-status";
import { storedBytes } from "@/lib/stores/storage-room";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import type { HistoryRecords } from "./plan";

/** New ids in the shape the rest of the app gives them. */
export const newHistoryId = (kind: "story" | "sprint") =>
  kind === "sprint" ? newSprintId() : `story_${nanoid(8)}`;

/** What the import adds to this browser's storage, near enough: what it changes is small. */
export function historyBytes(records: Pick<HistoryRecords, "sprints" | "stories">): number {
  return (
    storedBytes(JSON.stringify(records.stories)) + storedBytes(JSON.stringify(records.sprints))
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields an import can change on a story already here. */
const CHANGED = [
  "status",
  "startedAt",
  "doneAt",
  "blocked",
  "blockLog",
  "statusHistory",
  "points",
  "importedPoints",
  "sprintId",
  "sprintHistory",
] as const satisfies readonly (keyof Story)[];

/** The fields an import can change on a sprint already here. */
const SPRINT_CHANGED = ["status", "pointsCompleted"] as const satisfies readonly (keyof Sprint)[];

/** `now` with what the import wrote on it put back as it `was`, where nobody has changed it since. */
function putBack<T extends object>(now: T, wrote: T, was: T, fields: readonly (keyof T)[]): T {
  const next = { ...now };
  for (const field of fields) {
    if (!same(now[field], wrote[field])) continue;
    if (was[field] === undefined) delete next[field];
    else next[field] = was[field];
  }
  return next;
}

/**
 * Save `records` and return what takes them back: the new stories and
 * sprints go, and each changed story or sprint gets back what the import
 * changed on it. A field changed again since keeps its newer value. A new
 * sprint something was put into since stays, so that work isn't pushed out
 * of it.
 */
export function saveHistory(records: HistoryRecords): () => void {
  const added = new Set(records.stories.map((s) => s.id));
  for (const s of records.before) added.delete(s.id);
  const ws = useWorkspaceStore.getState();
  for (const sprint of records.sprints) ws.upsertSprint(sprint);
  for (const { after } of records.changed) ws.upsertSprint(after);
  ws.bulkUpsertStories(records.stories);
  const saved = new Map(
    useWorkspaceStore
      .getState()
      .stories.filter((s) => records.before.some((b) => b.id === s.id))
      .map((s) => [s.id, s])
  );

  return () => {
    const store = useWorkspaceStore.getState();
    if (added.size > 0) store.removeStories(Array.from(added));
    const now = new Map(useWorkspaceStore.getState().stories.map((s) => [s.id, s]));
    const back = records.before.flatMap((was) => {
      const current = now.get(was.id);
      const wrote = saved.get(was.id);
      if (!current || !wrote) return [];
      const next = putBack(current, wrote, was, CHANGED);
      return [withRefinedPutBack(next, wrote.refinedAt, was.refinedAt)];
    });
    if (back.length > 0) useWorkspaceStore.getState().bulkUpsertStories(back);
    for (const { before, after } of records.changed) {
      const { sprints, upsertSprint } = useWorkspaceStore.getState();
      const current = sprints.find((s) => s.id === before.id);
      if (current) upsertSprint(putBack(current, after, before, SPRINT_CHANGED));
    }
    const used = new Set(useWorkspaceStore.getState().stories.map((s) => s.sprintId));
    for (const sprint of records.sprints) {
      if (!used.has(sprint.id)) useWorkspaceStore.getState().removeSprint(sprint.id);
    }
  };
}

/** Save past sprints and return what takes them back. */
export function savePastSprints(sprints: readonly Sprint[]): () => void {
  return saveHistory({ sprints: [...sprints], stories: [], before: [], changed: [] });
}
