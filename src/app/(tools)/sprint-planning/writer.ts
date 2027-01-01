/**
 * Where Sprint Planning's changes go. The page writes the shared sprint and
 * stories; the example plan writes an in-memory copy, so a visitor can tick
 * stories in, fill to capacity and carry over without one fake story or
 * sprint reaching the workspace (fake finished sprints would feed velocity,
 * the dashboard and agents).
 *
 * Both writers read the stories at the moment they write (never a render's
 * copy that may be stale), as lib/sprints/store.ts does.
 *
 * A retro action added to the sprint keeps a link to its story on the retro
 * card (`setActionLinks`): the live writer records it on the team's retro
 * board, the example's on its own copy of one.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type {
  HandoffLink,
  RetroBoard,
  Sprint,
  Story,
  StoryStatus,
} from "@/lib/stores/workspace-types";
import { setStoryStatus, updateSprint } from "@/lib/sprints/store";
import { withStoryStatus } from "@/lib/sprints/story-status";
import { deleteStoryKeepingUndo } from "@/lib/stories/delete";
import { storageInUse } from "@/lib/stores/storage-room";
import { putBack } from "@/lib/utils/put-back";
import { undoNote } from "@/lib/utils/undo-note";
import { sameJson } from "@/lib/sync/merge-changes";

/** Capture the saved versions, including the store's timestamps. A later
 * estimate, assignment or sprint close puts a story beyond this Undo. */
export function undoOfCreated(writer: PlanningWriter, created: readonly Story[]): () => boolean {
  const ids = new Set(created.map((s) => s.id));
  const saved = writer.stories().filter((s) => ids.has(s.id));
  return () => {
    const now = new Map(writer.stories().map((s) => [s.id, s]));
    const remove: string[] = [];
    let kept = 0;
    for (const story of saved) {
      const current = now.get(story.id);
      if (!current) continue;
      const status = current.sprintId ? writer.sprint(current.sprintId)?.status : undefined;
      if (status === "completed" || status === "cancelled" || !sameJson(current, story)) kept++;
      else remove.push(story.id);
    }
    if (remove.length) writer.removeStories(remove);
    if (kept)
      undoNote(
        `Kept ${kept} ${kept === 1 ? "story" : "stories"} edited since or in a closed sprint.`
      );
    return kept === 0;
  };
}

export interface PlanningWriter {
  /** The stories as stored right now. */
  stories(): Story[];
  upsertStory(story: Story): void;
  /**
   * Write several stories in one write (a paste, an import, the points a
   * Jira import changes). Each write saves the whole workspace again, so
   * 200 stories one at a time is 200 saves of everything, and a frozen page
   * on a phone.
   */
  upsertStories(stories: readonly Story[]): void;
  /**
   * How much of this browser's storage the toolkit uses now, counted the
   * strict way (lib/stores/storage-room.ts), so a big import can check it
   * fits before it is written. Null when this writer keeps nothing in
   * storage (the example).
   */
  storageUsed(): number | null;
  /** Take back the stories this page just made (the Undo of a paste or an import), in one write. */
  removeStories(ids: readonly string[]): void;
  /**
   * Delete a story the user chose to delete. Returns how to put it back
   * exactly, in its place in the stored order (null: there is no such story).
   */
  deleteStory(id: string): (() => void) | null;
  /** Move a story to `status`, stamping its flow times (`setStoryStatus`). */
  setStatus(id: string, status: StoryStatus): void;
  updateSprint(id: string, patch: Partial<Omit<Sprint, "id">>): void;
  /** The sprint as stored right now. */
  sprint(id: string): Sprint | undefined;
  /**
   * Change where a retro action was sent: the links on its card, on the
   * board that holds it (the story it became in this plan, or that story's
   * Undo). A board or card that is gone is left alone.
   */
  setActionLinks(
    boardId: string,
    cardId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ): void;
}

/** `board` with one card's links changed; null when the card isn't on it. */
function withCardLinks(
  board: RetroBoard,
  cardId: string,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): RetroBoard | null {
  if (!board.cards.some((c) => c.id === cardId)) return null;
  return {
    ...board,
    cards: board.cards.map((c) => (c.id === cardId ? { ...c, sentTo: update(c.sentTo) } : c)),
  };
}

/** The shared workspace: what the cockpit, Burndown and agents read. */
export const liveWriter: PlanningWriter = {
  stories: () => useWorkspaceStore.getState().stories,
  upsertStory: (story) => useWorkspaceStore.getState().upsertStory(story),
  // Stamped and cleaned as a single upsert is (the store's batch does both).
  upsertStories: (stories) => useWorkspaceStore.getState().bulkUpsertStories([...stories]),
  // The site's storage, with the workspace as the store holds it now.
  storageUsed: () => storageInUse(useWorkspaceStore.getState()),
  // With the Canvas links to each cleared, as the store clears them for one.
  removeStories: (ids) => useWorkspaceStore.getState().removeStories(ids),
  // With the Canvas cards pinned to it, which the Undo re-links.
  deleteStory: (id) => deleteStoryKeepingUndo(id),
  setStatus: (id, status) => {
    setStoryStatus(id, status);
  },
  updateSprint: (id, patch) => {
    updateSprint(id, patch);
  },
  sprint: (id) => useWorkspaceStore.getState().sprints.find((s) => s.id === id),
  setActionLinks: (boardId, cardId, update) => {
    const { retroBoards, upsertRetroBoard } = useWorkspaceStore.getState();
    const board = (retroBoards ?? []).find((b) => b.id === boardId);
    const next = board ? withCardLinks(board, cardId, update) : null;
    if (next) upsertRetroBoard(next);
  },
};

export interface ExamplePlanningState {
  sprints: Sprint[];
  stories: Story[];
  /** The example's last retro, whose actions the plan can take in. */
  retroBoards: RetroBoard[];
}

export type ExampleStore = StoreApi<ExamplePlanningState>;

/** An in-memory copy of the example, alive while the preview is open. */
export function createExampleStore(
  initial: Pick<ExamplePlanningState, "sprints" | "stories"> & { retroBoards?: RetroBoard[] }
): ExampleStore {
  return createStore<ExamplePlanningState>(() => ({
    sprints: initial.sprints.map((s) => ({ ...s })),
    stories: initial.stories.map((s) => ({ ...s })),
    retroBoards: (initial.retroBoards ?? []).map((b) => ({ ...b, cards: [...b.cards] })),
  }));
}

const replaceById = <T extends { id: string }>(list: readonly T[], item: T): T[] =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

/** The example's writer: same stamps as the live one, nothing leaves memory. */
export function exampleWriter(store: ExampleStore): PlanningWriter {
  return {
    stories: () => store.getState().stories,
    upsertStory: (story) => store.setState((s) => ({ stories: replaceById(s.stories, story) })),
    upsertStories: (stories) =>
      store.setState((s) => ({
        stories: stories.reduce<Story[]>((list, story) => replaceById(list, story), s.stories),
      })),
    // Nothing of the example reaches storage.
    storageUsed: () => null,
    removeStories: (ids) =>
      store.setState((s) => ({ stories: s.stories.filter((x) => !ids.includes(x.id)) })),
    deleteStory: (id) => {
      const index = store.getState().stories.findIndex((x) => x.id === id);
      if (index < 0) return null;
      const story = store.getState().stories[index];
      store.setState((s) => ({ stories: s.stories.filter((x) => x.id !== id) }));
      return () =>
        store.setState((s) => {
          if (s.stories.some((x) => x.id === id)) return s;
          const stories = [...s.stories];
          stories.splice(Math.min(index, stories.length), 0, story);
          return { stories };
        });
    },
    setStatus: (id, status) =>
      store.setState((s) => ({
        stories: s.stories.map((x) => (x.id === id ? withStoryStatus(x, status) : x)),
      })),
    updateSprint: (id, patch) =>
      store.setState((s) => ({
        sprints: s.sprints.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      })),
    sprint: (id) => store.getState().sprints.find((s) => s.id === id),
    setActionLinks: (boardId, cardId, update) =>
      store.setState((s) => ({
        retroBoards: s.retroBoards.map((b) =>
          b.id === boardId ? (withCardLinks(b, cardId, update) ?? b) : b
        ),
      })),
  };
}

/**
 * Put a story in `sprintId` (none: the backlog) with `status`. The status
 * change goes through `setStatus`, so started and done times are stamped
 * the way the board and the agents stamp them.
 */
export function placeStory(
  writer: PlanningWriter,
  id: string,
  sprintId: string | undefined,
  status: StoryStatus
): void {
  const current = writer.stories().find((s) => s.id === id);
  if (!current) return;
  if (current.sprintId !== sprintId) {
    const next: Story = { ...current };
    if (sprintId) next.sprintId = sprintId;
    else delete next.sprintId;
    writer.upsertStory(next);
  }
  writer.setStatus(id, status);
}

/**
 * The Undo of a move of stories. Call it right after the move, with the
 * stories as they were before it: it notes how the move left them. The Undo
 * then puts each story back where it was (its sprint, its status and the
 * stamps that go with them) and leaves what was changed on it since: a new
 * title, points, criteria. A story moved again since stays where it is, and
 * so does one whose old sprint was removed since (put back in it, no sprint
 * and no backlog would show it); a message says so. One deleted since stays
 * deleted.
 */
export function undoOfMove(writer: PlanningWriter, before: readonly Story[]): () => void {
  const byId = () => new Map(writer.stories().map((s) => [s.id, s]));
  const saved = byId();
  const hadSprint = new Set(before.map((s) => s.sprintId).filter((id) => id && writer.sprint(id)));
  return () => {
    const now = byId();
    const back: Story[] = [];
    let moved = 0;
    let homeless = 0;
    for (const was of before) {
      const story = now.get(was.id);
      const left = saved.get(was.id);
      if (!story || !left) continue;
      if (story.sprintId !== left.sprintId || story.status !== left.status) {
        // Moved back by hand already: it is where Undo would put it.
        if (story.sprintId !== was.sprintId || story.status !== was.status) moved++;
      } else if (was.sprintId && hadSprint.has(was.sprintId) && !writer.sprint(was.sprintId))
        homeless++;
      else back.push(putBack(story, was, left));
    }
    if (back.length > 0) writer.upsertStories(back);
    if (moved > 0) {
      undoNote(`Not undone for ${moved} ${moved === 1 ? "story" : "stories"}: moved again since.`);
    }
    if (homeless > 0) {
      undoNote(
        homeless === 1
          ? "Not undone for 1 story: the sprint it was in was removed since."
          : `Not undone for ${homeless} stories: the sprint they were in was removed since.`
      );
    }
  };
}
