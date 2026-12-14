import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { UndoToken } from "../use-undo-stack";

/**
 * Notes made to be typed into, until their first edit ends.
 *
 * A sticky or a text box placed with its editor open (a click or a tap
 * with its tool, a chain's next sticky from Tab, Shift+Tab or Mod+Enter,
 * the + buttons, the phone's Next), or a kanban column's new card (its
 * "+ Add card"), is fresh until that edit ends. One
 * that ends empty goes again, and the step that made it with it while
 * that is still the newest undo step: a stray click with the Sticky tool,
 * or the last Tab of a chain, leaves nothing to delete and nothing to
 * Cmd+Z through. A note that was there before and was emptied stays.
 * Ephemeral: nothing here is saved or sent (hooks/use-fresh-edits owns
 * the one the board uses).
 */

/** Zero-width characters an editor or a paste can leave in "empty" text. */
const ZERO_WIDTH = /[​-‍⁠﻿]/g;

/**
 * Whether `text` (plain, or an editor's HTML: "<p></p>", "<p><br></p>")
 * shows nothing: no characters past tags, spaces and zero-width marks.
 */
export function isBlankText(text: string | null | undefined): boolean {
  if (!text) return true;
  const bare = text
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(ZERO_WIDTH, "");
  return bare.trim() === "";
}

/** The text a fresh note is typed into (a card's is its title), or null for a kind that never is. */
export function freshText(o: WhiteboardObject): string | null {
  if (o.type === "sticky" || o.type === "text") return o.content;
  if (o.type === "card") return o.title;
  return null;
}

/** The board's fresh notes: each with the undo step that made it. */
export interface FreshEdits {
  /** `id` was just made, its editor opening; `token` is its making's undo step. */
  mark(id: string, token: UndoToken | null): void;
  has(id: string): boolean;
  /** Its making's step, and it's no longer fresh; undefined when it wasn't. */
  take(id: string): UndoToken | null | undefined;
  forget(id: string): void;
  clear(): void;
}

export function createFreshEdits(): FreshEdits {
  const tokens = new Map<string, UndoToken | null>();
  return {
    mark: (id, token) => void tokens.set(id, token),
    has: (id) => tokens.has(id),
    take: (id) => {
      if (!tokens.has(id)) return undefined;
      const token = tokens.get(id) ?? null;
      tokens.delete(id);
      return token;
    },
    forget: (id) => void tokens.delete(id),
    clear: () => tokens.clear(),
  };
}
