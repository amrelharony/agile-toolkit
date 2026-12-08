import type { Reteaming } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";

/** What a write did: the saved change, or why nothing was saved (null: nothing to change). */
export type ReteamingWrite =
  | { ok: true; reteaming: Reteaming }
  | { ok: false; message: string | null };

/** The change shown, and how its parts read and write it. */
export interface ReteamingHandle {
  reteaming: Reteaming;
  example: boolean;
  /** The change as stored now, read through the reader (null once it's gone). */
  read: () => Reteaming | null;
  /**
   * Write the change `fn` makes to the stored one, stamped now; nothing when
   * it returns null or the same object, or the row would be too big.
   */
  write: (fn: (r: Reteaming, at: string) => Reteaming | null) => ReteamingWrite;
  /** Log to the history, unless the change is an example. */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

let undoSeq = 0;

/**
 * Write a change and offer Undo. `after` runs once the write is in (log it
 * there). Nothing is offered when nothing was written; the result says why.
 *
 * Undo runs `revert` on the change as it is when it's pressed, so it takes
 * back only this edit: a removed line goes back into the checklist as it is
 * then, and a line ticked since stays ticked. (Restoring a copy of the
 * whole change would wipe those edits, and two toasts sharing an id would
 * chain, so one Undo brought back earlier removals too.) `revert` returns
 * the change, null when there's nothing left to take back, or the sentence
 * saying why it can't, shown as an error. Each toast gets its own id.
 */
export function writeWithUndo(
  handle: ReteamingHandle,
  opts: {
    label: string;
    /** The start of the toast's id; a number is added, so no two toasts share one. */
    id: string;
    change: (r: Reteaming, at: string) => Reteaming | null;
    revert: (r: Reteaming) => Reteaming | string | null;
    after?: (next: Reteaming) => void;
  }
): ReteamingWrite {
  const w = handle.write(opts.change);
  if (!w.ok) return w;
  opts.after?.(w.reteaming);
  // The write is done: Undo only takes it back.
  undoable({
    label: opts.label,
    id: `${opts.id}-${++undoSeq}`,
    apply: () => {},
    revert: () => {
      let why = null as string | null;
      const back = handle.write((r) => {
        const out = opts.revert(r);
        if (typeof out === "string") {
          why = out;
          return null;
        }
        return out;
      });
      const problem = why ?? (back.ok ? null : back.message);
      if (problem) toast.error(problem);
    },
  });
  return w;
}
