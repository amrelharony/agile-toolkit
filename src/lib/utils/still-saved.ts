import { sameStored } from "@/lib/utils/put-back";
import { undoNote } from "@/lib/utils/undo-note";

/**
 * For the Undo of one value an action replaced: true while `now` is still
 * what the action saved, so the value before it can go back. When it was
 * changed again since, the later change stays: false, and a short message
 * says so. `what` names it in the sentence ("the vote", "“Search”").
 *
 *   revert: () => {
 *     if (stillSaved(read()?.title, title, "the title")) write(before);
 *   },
 */
export function stillSaved(now: unknown, saved: unknown, what: string): boolean {
  if (sameStored(now ?? null, saved ?? null)) return true;
  undoNote(`Not undone: ${what} changed again since.`);
  return false;
}
