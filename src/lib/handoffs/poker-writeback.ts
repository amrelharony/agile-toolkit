/**
 * Planning Poker's side of the queue: pull queued stories into a session,
 * and write an accepted estimate back to where the story came from.
 *
 * Trust: the write-back looks the story up in THIS browser's own queue, by
 * the session story id the host stamped when it pulled the story in. The
 * session payload (which guests also send) is only used for that id and the
 * accepted value; the target card comes from the queue entry. A guest's
 * browser has no such entry, and a forged or unknown id matches nothing, so
 * both do nothing.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PokerEstimate, PokerQueueItem, StoryMap } from "@/lib/stores/workspace-types";
import {
  POKER_DESCRIPTION_MAX,
  POKER_TITLE_MAX,
  currentPokerLog,
  updatePokerLog,
} from "./targets/poker-queue";
import { STORY_MAP_ID } from "@/lib/stores/workspace-types";

/** MUST match SM_ID in story-mapper-client.tsx and actions/tools/story-mapper.ts. */
export { STORY_MAP_ID };

/** The session's own cap on stories. */
const MAX_SESSION_STORIES = 500;

/** A story as the Planning Poker session holds it. */
export interface QueuedSessionStory {
  id: string;
  title: string;
  description?: string;
  finalEstimate: null;
}

/**
 * Queue items not in the session yet: never pulled in, or pulled into a
 * session that has since ended (their story id isn't in `sessionStoryIds`).
 * An item an estimate-without-a-meeting round holds (its story id is in
 * `held`, lib/estimation/async-rounds `heldStoryIds`) isn't pending either:
 * pulling it into a session would stamp it again and break that round's
 * write-back.
 */
export function pendingQueueItems(
  queue: readonly PokerQueueItem[] | undefined,
  sessionStoryIds: readonly string[] = [],
  held: readonly string[] = []
): PokerQueueItem[] {
  const taken = new Set([...sessionStoryIds, ...held]);
  return (queue ?? []).filter((q) => !q.sessionStoryId || !taken.has(q.sessionStoryId));
}

/**
 * Turn the pending queue items into session stories, and stamp each queue
 * item with the story id it became (the write-back's only key). At most
 * `room` stories, so a session never passes its 500-story limit. Items an
 * async round holds (`held`) stay where they are.
 */
export function takeQueuedStories(
  sessionStoryIds: readonly string[] = [],
  room = MAX_SESSION_STORIES - sessionStoryIds.length,
  held: readonly string[] = []
): QueuedSessionStory[] {
  const pending = pendingQueueItems(currentPokerLog()?.queue, sessionStoryIds, held).slice(
    0,
    Math.max(0, room)
  );
  return stampQueued(pending);
}

/**
 * Only the chosen queue items (by queue item id) as session stories,
 * stamped as `takeQueuedStories` stamps them: an estimate-without-a-meeting
 * round takes the stories the host ticked and leaves the rest queued.
 * Unknown ids are skipped; the stories come back in queue order.
 */
export function takeQueuedStoriesById(queueIds: readonly string[]): QueuedSessionStory[] {
  const wanted = new Set(queueIds);
  return stampQueued((currentPokerLog()?.queue ?? []).filter((q) => wanted.has(q.id)));
}

/** Session stories for `items`, each one's id stamped on its queue item. */
function stampQueued(items: readonly PokerQueueItem[]): QueuedSessionStory[] {
  if (items.length === 0) return [];
  const stamped = new Map<string, string>();
  const stories = items.map((q) => {
    const id = crypto.randomUUID();
    stamped.set(q.id, id);
    const title = q.title.trim().slice(0, POKER_TITLE_MAX) || "Untitled story";
    const description = q.description?.slice(0, POKER_DESCRIPTION_MAX) || undefined;
    return { id, title, ...(description ? { description } : {}), finalEstimate: null };
  });
  updatePokerLog((doc) => ({
    ...doc,
    queue: (doc.queue ?? []).map((q) =>
      stamped.has(q.id) ? { ...q, sessionStoryId: stamped.get(q.id) } : q
    ),
  }));
  return stories;
}

/**
 * Why an accepted estimate didn't land where its story came from:
 * "not-points" (a workspace story's points take a plain number, like 3 or
 * 0.5, so a T-shirt size, a word card or a "½" is only logged),
 * "source-gone" (the card or story was deleted), or "other-tool" (it came
 * from a tool Planning Poker
 * doesn't write estimates to: only a story-map card or a workspace story
 * takes one; an agent can queue from any tool).
 */
export type WriteBackMiss = "not-points" | "source-gone" | "other-tool";

/**
 * A miss, and for "not-points" the points the story already had and keeps
 * (sized while it waited in the queue, or queued by an agent), so the page
 * says it keeps them rather than that it still needs some.
 */
interface Missed {
  reason: WriteBackMiss;
  keptPoints?: number;
}

/**
 * What the page adds when a value isn't points. `Number()` reads the value,
 * so "3" and "0.5" are points but "½", "M", "?" and "∞" aren't: "½" is a
 * number to a person, hence the example of how to write it.
 */
export const POINTS_HINT = "A story's points take a plain number, like 3 or 0.5.";

/** The points a story kept, as the page names them: "1 point", "5 points". */
export function keptPointsLabel(points: number): string {
  return `${points} ${points === 1 ? "point" : "points"}`;
}

/** Set `estimate` on a story-map card. False when the card is gone. */
function setStoryMapEstimate(cardId: string, estimate: string): boolean {
  const map: StoryMap | undefined = (useWorkspaceStore.getState().storyMaps ?? []).find(
    (m) => m.id === STORY_MAP_ID
  );
  if (!map) return false;
  let found = false;
  const slices = map.slices.map((sl) => {
    let changed = false;
    const cards = Object.fromEntries(
      Object.entries(sl.cards).map(([stepId, list]) => [
        stepId,
        list.map((c) => {
          if (c.id !== cardId) return c;
          found = true;
          changed = true;
          return { ...c, estimate };
        }),
      ])
    );
    return changed ? { ...sl, cards } : sl;
  });
  if (!found) return false;
  useWorkspaceStore.getState().upsertStoryMap({ ...map, slices });
  return true;
}

/**
 * Set `points` on a workspace story (Sprint Planning queues these). Only a
 * plain number (`POINTS_HINT`) can become points; a T-shirt size or "½" is
 * logged but not written. Why not, when it isn't: the story is gone, or the
 * value isn't a plain number (with the points the story had, if any, which
 * it keeps).
 */
function setStoryPoints(storyId: string, estimate: string): Missed | undefined {
  const story = useWorkspaceStore.getState().stories.find((st) => st.id === storyId);
  if (!story) return { reason: "source-gone" };
  const n = Number(estimate);
  if (!Number.isFinite(n) || n < 0) {
    const had = story.points;
    return typeof had === "number" && Number.isFinite(had)
      ? { reason: "not-points", keptPoints: had }
      : { reason: "not-points" };
  }
  useWorkspaceStore.getState().upsertStory({ ...story, points: n });
  return undefined;
}

export interface WriteBackInput {
  /** The session story the host accepted an estimate for. */
  sessionStoryId: string;
  value: string;
  scaleType: string;
  votes?: string[];
}

export interface WriteBackResult {
  /** The queue entry the story came from; null when nothing matched. */
  item: PokerQueueItem | null;
  /** Whether the estimate landed on the source card. */
  written: boolean;
  /**
   * Why it didn't, when the story came from the queue (`item` set) but the
   * estimate wasn't written: the page says so, since the entry still leaves
   * the queue.
   */
  reason?: WriteBackMiss;
  /**
   * With "not-points": the points the workspace story already had, which it
   * keeps. Absent when it has none (it still needs some).
   */
  keptPoints?: number;
}

/**
 * The host accepted `value` for a session story. When that story came from
 * this browser's queue: write the estimate to the source card, log it (under
 * the queue item's id, with its sourceRef and the session story's id) and
 * take it off the queue, written or not (`reason` says why not). Anything
 * else is ignored.
 */
export function writeBackPokerEstimate({
  sessionStoryId,
  value,
  scaleType,
  votes,
}: WriteBackInput): WriteBackResult {
  const none: WriteBackResult = { item: null, written: false };
  if (typeof sessionStoryId !== "string" || !sessionStoryId) return none;
  const estimate = typeof value === "string" ? value.trim() : "";
  if (!estimate || estimate.length > 32) return none;
  const item = currentPokerLog()?.queue?.find((q) => q.sessionStoryId === sessionStoryId);
  if (!item) return none;

  const missed: Missed | undefined =
    item.sourceRef.tool === "story-mapper"
      ? setStoryMapEstimate(item.sourceRef.id, estimate)
        ? undefined
        : { reason: "source-gone" }
      : item.sourceRef.tool === "story"
        ? setStoryPoints(item.sourceRef.id, estimate)
        : { reason: "other-tool" };

  const logged: PokerEstimate = {
    id: item.id,
    storyTitle: item.title,
    finalEstimate: estimate,
    scaleType,
    ...(votes && votes.length > 0 ? { votes: votes.slice(0, 100) } : {}),
    decidedAt: new Date().toISOString(),
    sourceRef: item.sourceRef,
    // The queue entry goes now: this keeps which session story it was.
    sessionStoryId,
  };
  updatePokerLog((doc) => ({
    ...doc,
    estimates: [...(doc.estimates ?? []).filter((e) => e.id !== item.id), logged],
    queue: (doc.queue ?? []).filter((q) => q.id !== item.id),
  }));
  return missed ? { item, written: false, ...missed } : { item, written: true };
}
