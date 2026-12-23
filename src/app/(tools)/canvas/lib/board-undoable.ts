import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { undoable } from "@/lib/utils/undoable";
import { noteFits, sayBoardNote } from "./board-note";

/**
 * Makes a change to the board and offers its Undo: in a toast
 * (lib/utils/undoable), or on a compact board in the board's own note over
 * the dock ("Deleted 3 objects · Undo"), where a toast would stand over
 * the frame pager, the colours and what was just added. A label too long
 * for a note's two lines keeps the toast. Returns the toast's id, if it
 * showed one.
 */
export function boardUndoable({
  label,
  apply,
  revert,
}: {
  label: string;
  apply: () => void;
  revert: () => void;
}): string | number | undefined {
  if (!isCompactBoardViewport() || !noteFits(label)) return undoable({ label, apply, revert });
  apply();
  sayBoardNote(label, { label: "Undo", name: `Undo: ${label}`, onClick: revert });
  return undefined;
}
