/**
 * How Know Each Other's tabs read and write people, through the page: the
 * one write path (read clean, change, read clean again, check the size,
 * store), and history that leaves example rows out. The Johari, Game and
 * fill-in parts build on it as the manuals and maps do.
 */

import type { MutableRefObject } from "react";
import type { KnowPart, KnowProfile } from "@/lib/stores/workspace-types";
import type { KnowWrite } from "@/lib/know-each-other/model";

/**
 * How the page stops something a tab runs (a Johari round, a game on this
 * screen) when the person confirms an action that ends it. The tab sets it
 * to a function while that runs and back to null when it ends; the
 * function stops it and drops what it held, and the tab then reports that
 * it stopped through its own callback (`onTallyChange(false)`,
 * `onPlayingChange(false)`), as when the person ends it themselves. The
 * page never writes the tab's flag for it.
 */
export type KnowStopRef = MutableRefObject<(() => void) | null>;

export interface KnowPageHandle {
  /** The person as stored now, read clean; null when they're gone. */
  read: (profileId: string) => KnowProfile | null;
  /**
   * Change one person: `fn` gets the row read clean and the time, and
   * returns the next row (or a refusal, or null for no change). Returns the
   * sentence that says why nothing was saved, or null when it was (or there
   * was nothing to save).
   */
  write: (
    profileId: string,
    fn: (p: KnowProfile, now: string) => KnowWrite | KnowProfile | null
  ) => string | null;
  /** Log a history action, unless the row is an example. Payloads hold counts, parts and kinds only. */
  log: (profileId: string, action: string, payload?: Record<string, unknown>) => void;
  /**
   * Log `entries_saved` the first time one part of one person changes in
   * this visit, with the part's size after the change; never again for it.
   */
  saved: (profileId: string, part: KnowPart) => void;
}
