import type { Reteaming } from "@/lib/stores/workspace-types";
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
  /** Put a change back exactly as it was (Undo). */
  restore: (r: Reteaming) => void;
  /** Log to the history, unless the change is an example. */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

/**
 * Write a change and offer Undo, which puts the whole change back as it was
 * before. `after` runs once the write is in (log it there). Nothing is
 * offered when nothing was written; the result says why.
 */
export function writeWithUndo(
  handle: ReteamingHandle,
  opts: {
    label: string;
    /** The toast's own id, so two actions' toasts never merge. */
    id: string;
    change: (r: Reteaming, at: string) => Reteaming | null;
    after?: (next: Reteaming) => void;
  }
): ReteamingWrite {
  const before = handle.read();
  if (!before) return { ok: false, message: "This change isn't here any more." };
  const w = handle.write(opts.change);
  if (!w.ok) return w;
  opts.after?.(w.reteaming);
  // The write is done: Undo only takes it back.
  undoable({
    label: opts.label,
    id: opts.id,
    apply: () => {},
    revert: () => handle.restore(before),
  });
  return w;
}
