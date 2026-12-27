import type { MeddlersGame } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";
import { undoable } from "@/lib/utils/undoable";

/** What a write did: the saved game, or why nothing was saved (null: nothing to change). */
export type GameWrite = { ok: true; game: MeddlersGame } | { ok: false; message: string | null };

/** The game shown, and how its parts read and write it. */
export interface GameHandle {
  game: MeddlersGame;
  example: boolean;
  /** The game as stored now, read through the reader (null once it's gone). */
  read: () => MeddlersGame | null;
  /**
   * Write the change `fn` makes to the stored game, stamped now; nothing
   * when it returns null or the same object, or the row would be too big.
   */
  write: (fn: (g: MeddlersGame) => MeddlersGame | null) => GameWrite;
  /** Log to the history, unless the game is an example. */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

let undoSeq = 0;

/**
 * Write a change and offer Undo. `after` runs once the write is in (log it
 * there).
 *
 * Undo runs `revert` on the game as it is when it's pressed, so it takes
 * back only this change: a removed item goes back into the game as it is
 * then, and every edit made since stays. (Restoring a copy of the whole
 * game would wipe those edits, and two toasts sharing an id would chain,
 * so one Undo brought back earlier removals too.) `revert` returns the
 * game, null when there's nothing left to take back, or the sentence
 * saying why it can't, shown as an error. Each toast gets its own id.
 */
export function writeWithUndo(
  handle: GameHandle,
  opts: {
    /** The toast's words; a function is read once the change is made, so it can count what went in. */
    label: string | (() => string);
    /** The start of the toast's id; a number is added, so no two toasts share one. */
    id: string;
    change: (g: MeddlersGame) => MeddlersGame | null;
    revert: (g: MeddlersGame) => MeddlersGame | string | null;
    after?: (next: MeddlersGame) => void;
  }
): GameWrite {
  const w = handle.write(opts.change);
  if (!w.ok) return w;
  opts.after?.(w.game);
  // The write is done: Undo only takes it back.
  undoable({
    label: typeof opts.label === "function" ? opts.label() : opts.label,
    id: `${opts.id}-${++undoSeq}`,
    apply: () => {},
    revert: () => {
      let why = null as string | null;
      const back = handle.write((g) => {
        const r = opts.revert(g);
        if (typeof r === "string") {
          why = r;
          return null;
        }
        return r;
      });
      const problem = why ?? (back.ok ? null : back.message);
      if (problem) toast.error(problem);
    },
  });
  return w;
}
