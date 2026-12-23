import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";

/** The Comments panel's two lists. */
export type CommentFilter = "open" | "resolved";

/** When a thread last had something said in it, ISO; "" with nothing said. */
export function lastSaid(t: WhiteboardCommentThread): string {
  return t.comments[t.comments.length - 1]?.at ?? "";
}

/** Settled: resolved, or on something since deleted. */
export function isClosed(
  t: Pick<WhiteboardCommentThread, "resolved" | "objectId">,
  objectsById: ReadonlyMap<string, unknown>
): boolean {
  return Boolean(t.resolved) || (t.objectId !== undefined && !objectsById.has(t.objectId));
}

/**
 * The Comments panel's list: the open or the resolved threads, the last
 * said first. With `author` (null: nobody known), only those this person
 * has written in.
 */
export function threadsFor(
  threads: readonly WhiteboardCommentThread[],
  objectsById: ReadonlyMap<string, unknown>,
  filter: CommentFilter,
  author?: string | null
): WhiteboardCommentThread[] {
  return threads
    .filter((t) => isClosed(t, objectsById) === (filter === "resolved"))
    .filter((t) => author === undefined || t.comments.some((c) => author && c.authorId === author))
    .sort((a, b) => lastSaid(b).localeCompare(lastSaid(a)));
}

/**
 * The threads whose pins are on the board: the open ones, the one being
 * read, and the settled ones while the panel lists them. A resolved
 * thread's pin would otherwise stay on the board for good.
 */
export function pinnedThreads(
  threads: readonly WhiteboardCommentThread[],
  objectsById: ReadonlyMap<string, unknown>,
  activeId: string | null,
  settledToo: boolean
): readonly WhiteboardCommentThread[] {
  if (settledToo) return threads;
  const kept = threads.filter((t) => !isClosed(t, objectsById) || t.id === activeId);
  return kept.length === threads.length ? threads : kept;
}

/** Resolves or reopens a thread as it is now: a reply that came in since `t` was read stays. */
export function setThreadResolved(t: WhiteboardCommentThread, resolved: boolean): void {
  const { whiteboardCommentThreads, upsertWhiteboardCommentThread } = useWorkspaceStore.getState();
  const live = whiteboardCommentThreads?.find((x) => x.id === t.id) ?? t;
  upsertWhiteboardCommentThread({ ...live, resolved });
}
