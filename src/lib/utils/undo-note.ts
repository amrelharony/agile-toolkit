import { toast } from "@/lib/utils/toast";

/**
 * The one line an Undo says when it leaves something alone, because it was
 * changed again since the action ("Not undone: …", "Kept …"). Nothing on the
 * page shows a change that didn't happen, so it is said in a toast, and every
 * tool says it through here. `undoable` has no part in it: the note comes
 * from the tool's own `revert`.
 *
 * A warning, because it answers a press of Undo: Focus, quiet hours, an open
 * dialog and a running ceremony hold a plain toast back for minutes, and the
 * button would seem to do nothing.
 */
export function undoNote(text: string): void {
  toast(text, { kind: "warning" });
}
