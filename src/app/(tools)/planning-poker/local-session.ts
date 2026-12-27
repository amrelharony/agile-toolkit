/**
 * Browser persistence for LOCAL-ONLY Planning Poker sessions.
 *
 * A session nobody else can join (a visitor's, or the owner's when
 * Realtime isn't configured) otherwise lives only in React state, so a
 * refresh or a click to another tool threw away every story and
 * estimate. Live realtime rooms are never stored here: the room is
 * their source of truth and restoring one would re-open a channel.
 *
 * Every storage access is wrapped — private windows, blocked site data
 * and a full quota all throw, and none of them may break the tool. What
 * didn't fit is held as the stores' is (lib/stores/storage-health): the
 * banner says so, its backup has it, and it's what a trip to another tool
 * and back finds here.
 */

import {
  latestStoredValue,
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
} from "@/lib/stores/storage-health";
import { isValidSession, type Session } from "./types";

export const LOCAL_SESSION_KEY = "agile-toolkit:planning-poker:session";

// A valid session tops out well under this (500 stories × 5 KB
// descriptions is the validator's ceiling); anything larger is corrupt
// and not worth handing to JSON.parse.
const MAX_STORED_CHARS = 4_000_000;

/** Store `value` under `key` (null: remove it). False when that failed. */
function store(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    reportStorageWriteSuccess(key);
    return true;
  } catch {
    /* storage full or unavailable — it still runs in memory */
    reportStorageWriteFailure(key, value);
    return false;
  }
}

/** The session in a stored text; null when there is none in it. */
export function parseLocalSession(raw: string | null): Session | null {
  try {
    if (!raw || raw.length > MAX_STORED_CHARS) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadLocalSession(): Session | null {
  try {
    return parseLocalSession(latestStoredValue(LOCAL_SESSION_KEY));
  } catch {
    return null;
  }
}

/** False when it wasn't stored: this page then holds the only copy. */
export function saveLocalSession(session: Session): boolean {
  return store(LOCAL_SESSION_KEY, JSON.stringify(session));
}

export function clearLocalSession(): void {
  store(LOCAL_SESSION_KEY, null);
  store(QUEUED_IDS_KEY, null);
}

/**
 * Which of the stored session's stories came from the queue. They aren't
 * saved to the backlog (their estimate goes back to their source), and
 * once one is estimated the queue no longer lists it, so the session keeps
 * its own note. Kept beside the session rather than in it: the session is
 * the room's payload, and its shape is shared with every guest's build.
 */
export const QUEUED_IDS_KEY = "agile-toolkit:planning-poker:queued-story-ids";

/** More ids than a session holds stories is corrupt. */
const MAX_QUEUED_IDS = 500;

export function loadQueuedStoryIds(): string[] {
  try {
    const raw = latestStoredValue(QUEUED_IDS_KEY);
    if (!raw || raw.length > 64 * MAX_QUEUED_IDS) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 64)
      .slice(0, MAX_QUEUED_IDS);
  } catch {
    return [];
  }
}

export function saveQueuedStoryIds(ids: readonly string[]): void {
  store(QUEUED_IDS_KEY, ids.length === 0 ? null : JSON.stringify(ids.slice(0, MAX_QUEUED_IDS)));
}

/**
 * Re-key a restored session to the current browser identity. The host's
 * participant id comes from the `agile-toolkit:user` slot; if that was
 * reset since the session was saved, the old id would leave the host
 * without a voting deck.
 */
export function adoptLocalSession(stored: Session, userId: string): Session {
  if (stored.hostId === userId) return stored;
  return {
    ...stored,
    hostId: userId,
    participants: stored.participants.map((p) =>
      p.id === stored.hostId ? { ...p, id: userId } : p
    ),
  };
}
