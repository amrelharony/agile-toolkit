import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { spotOn, takesPin } from "@/lib/whiteboard/comment-pin";
import { wbId } from "@/lib/whiteboard/clipboard";
import { resetOnLocalDataReplaced } from "@/lib/utils/local-data-resets";

/**
 * Comment threads as they start: a pin with nothing said in it yet.
 *
 * Dropping a pin saves its thread at once, so it shows on the board while
 * the comment is typed. One closed without a word (a stray click with the
 * Comment tool) used to stay for good, an empty thread for everyone. Now
 * it goes as it is closed (hooks/use-drop-empty-threads), unless there is
 * unsent text kept for it.
 */

/** Threads this screen started: only those are its to take away. */
const startedHere = new Set<string>();

// This browser's data was cleared or a backup put in its place, and the page
// reloads: a pin taken away as it goes would write the old data over the new.
resetOnLocalDataReplaced(() => startedHere.clear());

/** A new thread at `at`, on the object `on` that's there, if any, with no comments yet. */
export function startCommentThread(
  boardId: string,
  at: { x: number; y: number },
  on?: WhiteboardObject | null
): WhiteboardCommentThread {
  const id = wbId("wbc");
  startedHere.add(id);
  return {
    id,
    boardId,
    x: at.x,
    y: at.y,
    ...(takesPin(on) ? { objectId: on.id, spot: spotOn(on, at) } : {}),
    comments: [],
  };
}

/**
 * A thread's unsent text, kept so closing the drawer mid-type doesn't
 * drop it. sessionStorage (not localStorage) so it clears with the tab.
 */
const draftKey = (threadId: string) => `agile-toolkit:canvas-draft:${threadId}`;

/** The unsent text kept for a thread, "" for none. */
export function readCommentDraft(threadId: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(draftKey(threadId)) ?? "";
  } catch {
    return "";
  }
}

/** Keeps `text` as a thread's unsent text; "" forgets it. */
export function writeCommentDraft(threadId: string, text: string): void {
  if (typeof window === "undefined") return;
  try {
    if (text) window.sessionStorage.setItem(draftKey(threadId), text);
    else window.sessionStorage.removeItem(draftKey(threadId));
  } catch {
    /* quota / private mode */
  }
}

/**
 * Whether a thread just closed goes with it: started here, nothing said
 * in it by anyone, and no unsent text kept. A teammate's empty pin stays:
 * they may be typing its first comment now.
 */
export function goesUnsaid(thread: WhiteboardCommentThread | undefined): boolean {
  return (
    thread !== undefined &&
    startedHere.has(thread.id) &&
    thread.comments.length === 0 &&
    readCommentDraft(thread.id).trim() === ""
  );
}
