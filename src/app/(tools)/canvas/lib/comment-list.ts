import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";

/** The Comments panel's two lists. */
export type CommentFilter = "open" | "resolved";

/** When a thread last had something said in it, ISO; "" with nothing said. */
export function lastSaid(t: WhiteboardCommentThread): string {
  return t.comments[t.comments.length - 1]?.at ?? "";
}

/**
 * The Comments panel's list: the open or the resolved threads, the last
 * said first. With `author` (null: nobody known), only those this person
 * has written in.
 */
export function threadsFor(
  threads: readonly WhiteboardCommentThread[],
  filter: CommentFilter,
  author?: string | null
): WhiteboardCommentThread[] {
  return threads
    .filter((t) => Boolean(t.resolved) === (filter === "resolved"))
    .filter((t) => author === undefined || t.comments.some((c) => author && c.authorId === author))
    .sort((a, b) => lastSaid(b).localeCompare(lastSaid(a)));
}

/**
 * The threads whose pins are on the board: the open ones, the one being
 * read, and the resolved ones while the panel lists them. A resolved
 * thread's pin would otherwise stay on the board for good.
 */
export function pinnedThreads<T extends Pick<WhiteboardCommentThread, "id" | "resolved">>(
  threads: readonly T[],
  activeId: string | null,
  resolvedToo: boolean
): readonly T[] {
  if (resolvedToo || threads.every((t) => !t.resolved)) return threads;
  return threads.filter((t) => !t.resolved || t.id === activeId);
}

/** Resolves or reopens a thread as it is now: a reply that came in since `t` was read stays. */
export function setThreadResolved(t: WhiteboardCommentThread, resolved: boolean): void {
  const { whiteboardCommentThreads, upsertWhiteboardCommentThread } = useWorkspaceStore.getState();
  const live = whiteboardCommentThreads?.find((x) => x.id === t.id) ?? t;
  upsertWhiteboardCommentThread({ ...live, resolved });
}
