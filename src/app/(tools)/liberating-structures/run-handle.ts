import type { WorkshopRun } from "@/lib/stores/workspace-types";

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
