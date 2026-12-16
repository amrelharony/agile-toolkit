/**
 * Back up and restore everything the toolkit keeps in this browser.
 *
 * Visitors' work lives only in localStorage, so a cleared cache, a browser
 * switch or Safari's 7-day eviction loses it with no way back. A backup is
 * a plain JSON file of every toolkit key, minus identity, sync bookkeeping
 * and secrets (BYOK API keys never leave the browser in a backup). Restoring
 * writes those keys back; the caller then reloads so every store rehydrates
 * from them.
 */

import { unsavedStorageValues } from "@/lib/stores/storage-health";
import { forgetLocalDataInMemory, LEGACY_APP_KEYS } from "@/lib/utils/clear-local-data";

export const BACKUP_FORMAT = "agile-toolkit-backup";
export const BACKUP_VERSION = 1;
/** Refuse files bigger than this (localStorage itself tops out near 5–10 MB). */
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;

const APP_KEY_PREFIX = "agile-toolkit:";

/** Keys that must never travel in a backup file. */
const EXCLUDED_KEYS = new Set([
  "agile-toolkit:llm", // BYOK API keys
  "agile-toolkit:user", // realtime presence identity
  "agile-toolkit:guest-client-id",
  "agile-toolkit:owner-seen",
  "agile-toolkit:visitor-used",
  "agile-toolkit:vdna-id",
  "agile-toolkit:share-tokens", // owner share-link secrets
  "agile-toolkit:weather:cairo", // cache
  "agile-toolkit:canvas:last-catchup", // cache
  "agile-toolkit:activity", // Activity inbox: a restore must not bring back stale unread rows
  "agile-toolkit:moments", // moments waiting for Amr: this browser's own, like the inbox
  "agile-toolkit:amr-ai-consent", // visitor AI consent: each browser is asked for itself
  "agile-toolkit:amr-voice-consent", // a visitor's yes to dictation: the same
  "agile-toolkit:mascot:motion-asked", // Amr has offered to feel this phone: another phone is still asked
  // Which loves the server counted from this device: restored elsewhere, one
  // love could be taken back from the count once per device.
  "agile-toolkit:comics:counted",
]);
const EXCLUDED_PREFIXES = [
  "agile-toolkit:sync:",
  "agile-toolkit:kudos:pending-sync",
  "agile-toolkit:backup:", // this browser's own backup bookkeeping
  "agile-toolkit:comics:entry:", // this device's daily count marks: which posters it scanned
  "agile-toolkit:comics:intro:", // which intros this device has seen: per device, by design
  "agile-toolkit:comics:draft", // the owner's unsaved stories, which can be unreleased ones
  "agile-toolkit:live-room:", // a tab's "live room open" stamp: true for a few minutes at most
];

/** Preferences stored outside the `agile-toolkit:` prefix that are worth keeping. */
const EXTRA_KEYS = ["ae-theme"];

/**
 * Keys a restore leaves alone when the file doesn't have them. What Amr
 * remembers of a visitor (lib/agent/mascot/memory.ts) joined backups later
 * than the rest, and every browser he has appeared in holds one. So a file
 * without it is an older backup, not a browser he never met, and this
 * browser's own memory stays.
 *
 * The comic's retired reads (RETIRED_KEY, lib/comics/reading) must never be
 * one of them: a file from before the new weekly editions has none, and its
 * reading record still holds the old stories' marks, so the key has to go for
 * the next load to move those marks out again.
 */
const KEPT_WHEN_MISSING: readonly string[] = ["mascot_memory"];

export interface BackupFileV1 {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: string;
  keys: Record<string, string>;
  /**
   * Set when the browser's storage couldn't be read while backing up: the
   * file holds only what the page knew without it (what had failed to
   * save). A key it lacks is unknown, not deleted, so restoring it changes
   * only the keys it holds.
   */
  partial?: true;
}

export type ParseResult = { ok: true; backup: BackupFileV1 } | { ok: false; error: string };

/** Whether `key` belongs in a backup. */
export function isBackupKey(key: string): boolean {
  if (EXTRA_KEYS.includes(key) || LEGACY_APP_KEYS.includes(key)) return true;
  if (!key.startsWith(APP_KEY_PREFIX)) return false;
  if (EXCLUDED_KEYS.has(key)) return false;
  return !EXCLUDED_PREFIXES.some((p) => key.startsWith(p));
}

function listKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key !== null && isBackupKey(key)) keys.push(key);
  }
  return keys.sort();
}

/**
 * Amr's appearance (`mascot_appearance`) used to carry the mark that he had
 * offered to feel the phone, as `motionAsked`. The mark now has a key of its
 * own, which is excluded above. A browser that hasn't opened the toolkit since
 * may still hold the old field, and so may an older backup file, so it is
 * dropped on the way out and on the way in. Otherwise a phone restored from
 * another phone's backup would never be asked.
 */
function withoutDeviceMarks(key: string, value: string): string {
  if (key !== "mascot_appearance") return value;
  try {
    const data: unknown = JSON.parse(value, safeReviver);
    if (!data || typeof data !== "object" || Array.isArray(data)) return value;
    if (!("motionAsked" in data)) return value;
    const rest: Record<string, unknown> = { ...data };
    delete rest.motionAsked;
    return JSON.stringify(rest);
  } catch {
    return value;
  }
}

/**
 * Snapshot every backup-eligible key in `storage`. Without a `storage`, this
 * browser's: its localStorage, with what failed to save on top
 * (storage-health), since that is newer and lives only in memory. If the
 * storage can't be read, the file holds what was read before that plus
 * those values, and is marked partial.
 */
export function collectBackup(storage?: Storage, now = new Date()): BackupFileV1 {
  const keys: Record<string, string> = {};
  let partial = false;
  try {
    const from = storage ?? window.localStorage;
    for (const key of listKeys(from)) {
      const value = from.getItem(key);
      if (value !== null) keys[key] = withoutDeviceMarks(key, value);
    }
  } catch {
    // Blocked (site data off, a locked-down browser): this page can't tell
    // what else the browser holds.
    partial = true;
  }
  if (storage === undefined) {
    unsavedStorageValues().forEach((value, key) => {
      if (!isBackupKey(key)) return;
      if (value === null) delete keys[key];
      else keys[key] = withoutDeviceMarks(key, value);
    });
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now.toISOString(),
    keys,
    ...(partial ? { partial: true as const } : {}),
  };
}

/** The backup as a file body, pretty enough to diff by hand. */
export function serializeBackup(backup: BackupFileV1): string {
  return JSON.stringify(backup, null, 2);
}

/** `agile-toolkit-backup-2026-10-16.json`, in the user's local date. */
export function backupFilename(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `agile-toolkit-backup-${y}-${m}-${d}.json`;
}

/** Drop prototype-polluting keys while parsing untrusted JSON. */
function safeReviver(key: string, value: unknown): unknown {
  if (key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
  return value;
}

/**
 * Re-serialise a stored value through the safe reviver when it is JSON, so a
 * crafted file can't smuggle `__proto__` into a store's rehydration.
 */
function sanitizeValue(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value, safeReviver));
  } catch {
    return value; // plain string preference (e.g. ae-theme)
  }
}

/** Validate a file the user picked. Never throws. */
export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: "This file is too large to be a toolkit backup." };
  }
  let data: unknown;
  try {
    data = JSON.parse(text, safeReviver);
  } catch {
    return { ok: false, error: "This file isn't valid JSON. Choose a toolkit backup (.json)." };
  }
  const obj = data as Partial<BackupFileV1> | null;
  if (!obj || typeof obj !== "object" || obj.format !== BACKUP_FORMAT) {
    return { ok: false, error: "This file isn't an Agile Toolkit backup." };
  }
  if (obj.version !== BACKUP_VERSION) {
    return {
      ok: false,
      error: `This backup is from a newer version of the toolkit (format ${String(obj.version)}).`,
    };
  }
  if (!obj.keys || typeof obj.keys !== "object" || Array.isArray(obj.keys)) {
    return { ok: false, error: "This backup is damaged: it has no data section." };
  }
  const keys: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj.keys)) {
    if (!isBackupKey(key) || typeof value !== "string") continue;
    keys[key] = withoutDeviceMarks(key, sanitizeValue(value));
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : "",
      keys,
      ...(obj.partial === true ? { partial: true as const } : {}),
    },
  };
}

/**
 * Replace this browser's toolkit data with the backup's. Keys the backup
 * doesn't have are removed, so the result matches the backed-up browser
 * (KEPT_WHEN_MISSING aside), unless the file is partial: then only the keys
 * it holds change. Excluded keys (API keys, identity, sync state)
 * are left alone. The caller must reload afterwards so in-memory stores pick
 * the data up. What a lazily loaded module holds is forgotten first (today
 * Amr's mind), so it isn't saved over the restored data before that reload.
 */
export function restoreBackup(
  backup: BackupFileV1,
  storage: Storage = window.localStorage
): { written: number; removed: number } {
  forgetLocalDataInMemory("restored");
  let removed = 0;
  for (const key of backup.partial ? [] : listKeys(storage)) {
    if (!(key in backup.keys) && !KEPT_WHEN_MISSING.includes(key)) {
      storage.removeItem(key);
      removed++;
    }
  }
  let written = 0;
  for (const [key, value] of Object.entries(backup.keys)) {
    storage.setItem(key, value);
    written++;
  }
  return { written, removed };
}
