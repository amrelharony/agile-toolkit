/**
 * What every part of the event view gets: the event as shown, a fresh read
 * of it, a write that stamps `updatedAt` and refuses a row too big to save,
 * and a history logger that leaves the example out.
 */

import type { OpenSpaceEvent } from "@/lib/stores/workspace-types";

/** What a write, and every part of the view, says once the event has gone from the store. */
export const OPEN_SPACE_GONE = "This open space isn't here any more.";

export type OpenSpaceWrite =
  | { ok: true; event: OpenSpaceEvent }
  /** `message` says why (too big, gone); null when nothing changed. */
  | { ok: false; message: string | null };

export interface OpenSpaceHandle {
  event: OpenSpaceEvent;
  /** The event is the example: its changes aren't logged, and nothing is sent from it. */
  example: boolean;
  /** The event as stored now, read through the reader (null once deleted). */
  read: () => OpenSpaceEvent | null;
  /**
   * Change the stored event: `fn` gets it fresh and returns the next one
   * (or null for no change). Stamps `updatedAt` unless `stamp` is false (a
   * send's link isn't a change to the words), and refuses a row past its
   * size.
   */
  write: (
    fn: (e: OpenSpaceEvent) => OpenSpaceEvent | null,
    opts?: { stamp?: boolean }
  ) => OpenSpaceWrite;
  /** Log to the tool's history; nothing for the example. */
  log: (action: string, payload: Record<string, unknown>) => void;
}
