import type { MeddlersGame } from "@/lib/stores/workspace-types";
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
  /** Put a game back exactly as it was (Undo). */
  restore: (g: MeddlersGame) => void;
  /** Log to the history, unless the game is an example. */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

/**
 * Write a change and offer Undo, which puts the whole game back as it was
 * before. `after` runs once the write is in (log it there).
 */
export function writeWithUndo(
  handle: GameHandle,
  opts: {
    label: string;
    /** The toast's own id, so two actions' toasts never merge. */
    id: string;
    change: (g: MeddlersGame) => MeddlersGame | null;
    after?: (next: MeddlersGame) => void;
  }
): GameWrite {
  const before = handle.read();
  if (!before) return { ok: false, message: "This game isn't here any more." };
  const w = handle.write(opts.change);
  if (!w.ok) return w;
  opts.after?.(w.game);
  // The write is done: Undo only takes it back.
  undoable({
    label: opts.label,
    id: opts.id,
    apply: () => {},
    revert: () => handle.restore(before),
  });
  return w;
}
