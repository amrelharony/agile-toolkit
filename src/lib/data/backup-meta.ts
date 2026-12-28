/**
 * Small bits of state around backups: when the last one was taken, and
 * telling other open tabs that this browser's data was replaced.
 */

import { LOCAL_DATA_CHANNEL } from "@/lib/utils/clear-local-data";
import { signalGamification } from "@/lib/gamification/signal";

export const LAST_BACKUP_KEY = "agile-toolkit:backup:last";

/**
 * When a whole backup file was last restored here (restoreBackup, lib/data/
 * backup.ts). "Last backup" then says the file's own date, which can be
 * months back, but everything here was in a file the visitor holds as of
 * the restore, so the backup reminder counts from this instead
 * (backup-reminder.ts). Never in a backup itself, like the rest of
 * `agile-toolkit:backup:`.
 */
export const LAST_RESTORE_KEY = "agile-toolkit:backup:restored";

/**
 * How much work was here (workSize, lib/data/backup.ts) when a whole file was
 * last downloaded or restored. What has been added since is in no file,
 * whatever the dates say: a retro held an hour after a restore is lost with
 * the next clean-up although the backup is from today.
 */
export const WORK_AT_BACKUP_KEY = "agile-toolkit:backup:work";

/**
 * What a full store wouldn't take of these notes, kept for this visit: the
 * backup just downloaded still counts, and the reminder that has spoken
 * doesn't speak again a minute later. `over` is what was stored then. Once
 * that has changed (another tab's backup), the store knows better.
 */
const unsaved = new Map<string, { value: string; over: string | null }>();

/** One of the backup's own notes, `agile-toolkit:backup:…`. Throws when storage is blocked. */
export function readBackupNote(key: string, storage: Storage = window.localStorage): string | null {
  const stored = storage.getItem(key);
  const kept = unsaved.get(key);
  return kept && kept.over === stored ? kept.value : stored;
}

/** Save one of them; null removes it. */
export function saveBackupNote(
  key: string,
  value: string | null,
  storage: Storage = window.localStorage
): void {
  let over: string | null = null;
  unsaved.delete(key);
  try {
    over = storage.getItem(key);
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    if (value !== null) unsaved.set(key, { value, over });
  }
}

export function readLastBackupAt(): string | null {
  try {
    return readBackupNote(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

/** When a whole backup was last restored here (LAST_RESTORE_KEY), if one was. */
export function readLastRestoreAt(): string | null {
  try {
    return window.localStorage.getItem(LAST_RESTORE_KEY);
  } catch {
    return null;
  }
}

/** Fired on this window when a backup is recorded: a storage event only reaches other tabs. */
const BACKUP_RECORDED_EVENT = "agile-toolkit:backup-recorded";

/** Remember a backup download (every download path calls this), and how much `work` the file holds. */
export function recordBackup(now = new Date(), work?: number): void {
  try {
    saveBackupNote(LAST_BACKUP_KEY, now.toISOString());
    saveBackupNote(WORK_AT_BACKUP_KEY, work === undefined ? null : String(work));
  } catch {
    /* storage blocked — nothing to remember */
  }
  try {
    window.dispatchEvent(new Event(BACKUP_RECORDED_EVENT));
  } catch {
    /* no window events — readers pick it up on their next render */
  }
  // "Safe Keeper": the first backup downloaded.
  signalGamification("backup-downloaded");
}

/**
 * Call `onChange` whenever the last backup's time changes: a download in
 * this tab, or one in another tab (or a restore, which rewrites storage).
 * Returns how to stop listening.
 */
export function subscribeLastBackup(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    // A null key is a whole-storage clear.
    if (e.key === null || e.key === LAST_BACKUP_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(BACKUP_RECORDED_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(BACKUP_RECORDED_EVENT, onChange);
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * Whole calendar days, local, since the backup taken at `iso`: 0 for today
 * (and for a clock that ran ahead), null for no backup or a time that can't
 * be read.
 */
export function daysSinceBackup(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;
  return Math.max(0, Math.round((startOfDay(now) - startOfDay(then)) / DAY_MS));
}

/** From this many days on, the age is said in years: "3 years ago". */
const YEARS_FROM_DAYS = 1000;

/**
 * How long ago the last backup was, in words: "today", "yesterday", "3 days
 * ago", and from 1,000 days "2 years ago". Null for no backup.
 */
export function lastBackupAge(iso: string | null, now: Date = new Date()): string | null {
  const days = daysSinceBackup(iso, now);
  if (days === null) return null;
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < YEARS_FROM_DAYS) return `${days} days ago`;
  return `${Math.floor(days / 365)} years ago`;
}

/**
 * The widest age `lastBackupAge` writes, for a control that reserves its
 * width before it can read the real one (the saved chip's placeholder).
 */
export const LAST_BACKUP_AGE_WIDEST = "000 days ago";

/** "Last backup: 3 days ago", "Last backup: today", or "No backup yet". */
export function lastBackupText(iso: string | null, now: Date = new Date()): string {
  const age = lastBackupAge(iso, now);
  return age === null ? "No backup yet" : `Last backup: ${age}`;
}

/**
 * Tell other tabs to reload after a restore, so they don't write their old
 * in-memory state back over the restored data. (A "cleared" message would
 * make them wipe it instead; see installLocalDataChannelListener.)
 */
export function announceRestored(): void {
  try {
    const ch = new BroadcastChannel(LOCAL_DATA_CHANNEL);
    ch.postMessage({ type: "restored", at: Date.now() });
    ch.close();
  } catch {
    /* no BroadcastChannel — other tabs pick it up on their next reload */
  }
}
