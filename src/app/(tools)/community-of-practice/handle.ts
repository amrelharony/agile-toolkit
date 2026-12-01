import type { PracticeCommunity } from "@/lib/stores/workspace-types";

/** The sentence a write to a community that's gone from the store gets. */
export const COMMUNITY_GONE = "This community isn't here any more.";

/** The sentence a Save round to a community that's gone gets. */
export const PULSE_COMMUNITY_GONE = "That community isn't here any more, so nothing was saved.";

/**
 * Save round's answer: an Undo, or the sentence saying why nothing was
 * saved (the community is gone, or too big to save another pulse).
 */
export type PulseSave = (() => void) | string;

/** A write's outcome: the row written, or why nothing was (null when nothing changed). */
export type CommunityWrite =
  | { ok: true; community: PracticeCommunity }
  | { ok: false; message: string | null };

/**
 * What each tab of the shown community works through: the community as the
 * kit reads it, a fresh read of it, a write that refuses a row too big to
 * save, and a history log that skips the example.
 */
export interface CommunityHandle {
  community: PracticeCommunity;
  example: boolean;
  read: () => PracticeCommunity | null;
  /** `fn` gets the newest row and now; return the next row, or null for no change. */
  write: (fn: (cur: PracticeCommunity, now: string) => PracticeCommunity | null) => CommunityWrite;
  log: (action: string, payload?: Record<string, unknown>) => void;
}
