/**
 * What a game's view gets from the games panel: the game as shown, a fresh
 * read, a write that reads the newest row, applies a change and saves it
 * (stamped, and only when it still fits a row), and the history logger,
 * which says nothing for the example. Plain types and two helpers, no
 * React.
 */

import type { ProductGame } from "@/lib/stores/workspace-types";
import { undoable } from "@/lib/utils/undoable";

/** A change to a game: the new game, or the sentence saying why it can't be made. */
export type GameChange = (game: ProductGame) => ProductGame | string;

export interface GameHandle {
  game: ProductGame;
  /** An example game: nothing is logged, sent or counted. */
  example: boolean;
  /** Finished: shown, sent and exported, but not changed until it is reopened. */
  readOnly: boolean;
  /** The game as stored now, read through the reader; null once it is gone. */
  read: () => ProductGame | null;
  /** Apply `change` to the stored game: null when written (or nothing changed), else why not. */
  write: (change: GameChange) => string | null;
  log: (action: string, payload?: Record<string, unknown>) => void;
}

let toastSeq = 0;

/** A toast id of its own for each Undo, so two actions' toasts never merge. */
export const undoToastId = (what: string) => `product-game:${what}:${++toastSeq}`;

/**
 * Write a change with Undo: nothing is shown when the change is refused
 * (its sentence comes back); otherwise the Undo toast takes it back
 * through `revert`, against the game as it is then. A `label` given as a
 * function is read after the write, so it can say what really went in.
 */
export function writeWithUndo(
  h: GameHandle,
  opts: {
    label: string | (() => string);
    what: string;
    apply: GameChange;
    revert: GameChange;
    description?: string;
  }
): string | null {
  const refused = h.write(opts.apply);
  if (refused) return refused;
  undoable({
    label: typeof opts.label === "function" ? opts.label() : opts.label,
    description: opts.description,
    id: undoToastId(opts.what),
    // Already written above: the toast's job is the Undo.
    apply: () => {},
    revert: () => {
      h.write(opts.revert);
    },
  });
  return null;
}

/** A name short enough for a toast or an announcement. */
export function short(text: string, max = 40): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}
