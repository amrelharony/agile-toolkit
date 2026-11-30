import type { CoachingAgreement, CoachingSession } from "@/lib/stores/workspace-types";

/**
 * A write's outcome: the record as saved, or why nothing was saved (a
 * sentence to show, or null when there was simply nothing to change).
 */
export type CoachingWrite<T> = { ok: true; record: T } | { ok: false; message: string | null };

/** Log to history (nothing for an example record). */
export type CoachingLog = (action: string, payload?: Record<string, unknown>) => void;

/** What a record's parts get from the page. */
export interface RecordHandle<T> {
  record: T;
  /** An example record: never sent, its changes never logged. */
  example: boolean;
  /** The record as the store holds it now, read (null once it is gone). */
  read: () => T | null;
  /**
   * Change the record: `fn` gets the newest row and the time, and returns
   * the next row (stamping it, or not) or null for no change. A row too big
   * to save is refused with a sentence.
   */
  write: (fn: (current: T, now: string) => T | null) => CoachingWrite<T>;
  log: CoachingLog;
}

export type SessionHandle = RecordHandle<CoachingSession>;
export type AgreementHandle = RecordHandle<CoachingAgreement>;
