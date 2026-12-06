import type { WorkshopRun } from "@/lib/stores/workspace-types";

/** Said when the run went (deleted elsewhere: Amr, another tab) while it was open here. */
export const RUN_GONE = "This run isn't here any more.";

/**
 * A write's outcome: the run as saved, or why nothing was saved (a sentence
 * to show, or null when there was simply nothing to change).
 */
export type RunWrite = { ok: true; run: WorkshopRun } | { ok: false; message: string | null };

/** What a workshop run's parts get from the run panel. */
export interface RunHandle {
  run: WorkshopRun;
  /** The format's name ("Lightning Decision Jam"). */
  structureName: string;
  /** An example run: never sent, its changes never logged. */
  example: boolean;
  /** Marked done: its lines and marks are read only until it is opened again. */
  done: boolean;
  /** The run as the store holds it now, read (null once it is gone). */
  read: () => WorkshopRun | null;
  /**
   * Change the run: `fn` gets the newest row and the time, and returns the
   * next row (stamped, or not) or null for no change. A write that would
   * make the row too big to save is refused.
   */
  write: (fn: (run: WorkshopRun, now: string) => WorkshopRun | null) => RunWrite;
  /** Log to history (nothing for an example run). */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

/**
 * A room as the panel hears of it: open, or ended with something unsaved
 * (an ended room with nothing unsaved is no room: the panel hears null),
 * and how to end it.
 */
export interface RunRoomState {
  /**
   * True while the room is open on phones, false once it has ended. Null
   * when the room can't tell: Quick Vote's kit says when its room opens and
   * when the host closes it, not when it ends in between.
   */
  live: boolean | null;
  unsaved: boolean;
  end: () => Promise<void>;
}

/**
 * Whether a room still counts as one on the run: it may be live, or holds
 * something unsaved. Taking it away asks first; anything else just goes.
 */
export const roomHolds = (room: RunRoomState | null): room is RunRoomState =>
  room !== null && (room.live !== false || room.unsaved);
