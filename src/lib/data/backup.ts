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

import { LAST_BACKUP_KEY, LAST_RESTORE_KEY, WORK_AT_BACKUP_KEY } from "@/lib/data/backup-meta";
import { flushPacedWrites } from "@/lib/stores/paced-storage";
import { unsavedStorageValues } from "@/lib/stores/storage-health";
import { forgetLocalDataInMemory, LEGACY_APP_KEYS } from "@/lib/utils/clear-local-data";
import { EXAMPLE_ID_PREFIX, isExampleId } from "@/lib/utils/example-id";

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
  "agile-toolkit:amr-voice-consent", // a yes to dictation in the AI chat, since removed: older browsers still hold it
  "agile-toolkit:home:opening", // which of home's openings this browser has still to show
  "agile-toolkit:mascot:motion-asked", // Amr has offered to feel this phone: another phone is still asked
  // Which loves the server counted from this device: restored elsewhere, one
  // love could be taken back from the count once per device.
  "agile-toolkit:comics:counted",
  // A newer build's workspace kept aside (lib/stores/newer-copy): it has its
  // own download, it isn't this build's data, and a restore leaves it.
  "agile-toolkit:workspace:newer-copy",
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
 * Keys under the prefix whose value is plain text, not JSON: the sprint the
 * sprint tools last showed (lib/sprints/use-selected-sprint), the size of Amr's
 * panel (mascot-assistant) and the canvas dock's last tool
 * (canvas/hooks/use-recent-tool). Every other key under the prefix holds a
 * store's JSON, so a file whose value for one of them isn't JSON is damaged
 * there. A legacy key's backup (`<key>:migrated`, lib/data/migrate-legacy-key)
 * holds whatever the old key held, so it can be anything too.
 */
const PLAIN_TEXT_KEYS: readonly string[] = [
  "agile-toolkit:sprint-metrics:selected",
  "agile-toolkit:amr-panel-size",
  "agile-toolkit:canvas-recent-tool",
];
const LEGACY_KEY_COPY = /:migrated(:\d+)?$/;

/** Whether the toolkit only ever stores JSON under `key`. */
function holdsJson(key: string): boolean {
  return (
    key.startsWith(APP_KEY_PREFIX) && !PLAIN_TEXT_KEYS.includes(key) && !LEGACY_KEY_COPY.test(key)
  );
}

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
  /**
   * Keys the file has whose value can't be read: not text, or not the JSON
   * the toolkit stores there. Set by parseBackup, never written to a file.
   * The file can't speak for them, so a restore leaves this browser's copy
   * of them (and the owner's account's) as it is.
   */
  unreadable?: string[];
}

/** An entry of the file that a restore leaves out. */
export interface SkippedEntry {
  key: string;
  /**
   * "unreadable": toolkit data the file holds damaged (`unreadable` above).
   * "not-restored": not the toolkit's to restore: another site's key, or one
   * that each browser keeps for itself (API keys, identity, consents).
   */
  reason: "unreadable" | "not-restored";
}

export type ParseResult =
  | { ok: true; backup: BackupFileV1; skipped: SkippedEntry[] }
  | { ok: false; error: string };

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

/** UTF-8 payload of saved, portable values. Quota estimates often omit localStorage. */
export function savedDataBytes(): number | null {
  try {
    flushPacedWrites();
    const storage = window.localStorage;
    const encoder = new TextEncoder();
    let size = 0;
    for (const key of listKeys(storage)) {
      const value = storage.getItem(key);
      if (value !== null) size += encoder.encode(withoutDeviceMarks(key, value)).byteLength;
    }
    return size;
  } catch {
    return null;
  }
}

/**
 * In a backup, but not work. What Amr remembers of a visitor
 * (lib/agent/mascot/memory.ts), their points and badges (about 14,000
 * characters in a browser used for a day) and the log of what was done grow
 * with every visit. Someone who has only looked around has made nothing to lose yet.
 */
const NOT_WORK: readonly string[] = [
  "mascot_memory",
  "agile-toolkit:vdna",
  "agile-toolkit:history",
  "agile-toolkit:comics:reading",
];

/** Compare the underlying work, including edits that leave every row count unchanged.
 * Viewing this dialog or taking a safety copy can itself earn a badge and log a visit.
 */
export function sameBackupWork(a: BackupFileV1, b: BackupFileV1): boolean {
  if (a.partial !== b.partial) return false;
  const keys = new Set([...Object.keys(a.keys), ...Object.keys(b.keys)]);
  for (const key of Array.from(keys)) {
    if (!NOT_WORK.includes(key) && a.keys[key] !== b.keys[key]) return false;
  }
  return true;
}

/**
 * An empty list in a store's JSON (`"retroBoards":[],`). The workspace keeps
 * one for each kind of record, about 2,900 characters before anything is
 * made, so an empty board alone read as real work.
 */
const EMPTY_LIST = /"[^"\\]*":\[\],?/g;

/** A store's JSON without the rows of a tool's built-in example: they are one click away. */
function withoutExamples(json: string): string {
  if (!json.includes(`"${EXAMPLE_ID_PREFIX}`)) return json;
  const isExample = (v: unknown) => isExampleId((v as { id?: string } | null)?.id);
  try {
    const own = JSON.stringify(JSON.parse(json), (_key, value: unknown) =>
      Array.isArray(value)
        ? value.filter((v) => !isExample(v))
        : isExample(value)
          ? undefined
          : value
    );
    return own ?? "";
  } catch {
    return json; // plain text
  }
}

/** How much work this browser holds, in characters, for the backup reminder. */
export function workSize(storage: Storage = window.localStorage): number {
  return listKeys(storage)
    .filter((key) => !NOT_WORK.includes(key))
    .map((key) => withoutExamples(storage.getItem(key) ?? "").replace(EMPTY_LIST, ""))
    .reduce((n, work) => n + work.length, 0);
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
 * those values, and is marked partial. A save still waiting its turn
 * (paced-storage) goes first, so the file holds it, saved or not.
 */
export function collectBackup(storage?: Storage, now = new Date()): BackupFileV1 {
  flushPacedWrites();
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
 * A file's value for `key` as a restore writes it: re-serialised through the
 * safe reviver when it is JSON, so a crafted file can't smuggle `__proto__`
 * into a store's rehydration. Null when it can't be read: not text, or not
 * JSON where the toolkit only ever stores JSON (the store would fail to load
 * it, and start empty).
 */
function readValue(key: string, value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    return JSON.stringify(JSON.parse(value, safeReviver));
  } catch {
    return holdsJson(key) ? null : value; // plain text (e.g. ae-theme)
  }
}

/** Why a file whose format isn't this one can't be read: only a higher number is from a newer toolkit. */
function versionError(version: unknown): string {
  if (typeof version === "number" && Number.isInteger(version) && version > BACKUP_VERSION) {
    return `This backup is from a newer version of the toolkit (format ${version}).`;
  }
  if (version === undefined || version === null) {
    return "This backup is damaged: it doesn't say which format it is in.";
  }
  return `This backup's format (${String(version)}) isn't one the toolkit can read.`;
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
  if (obj.version !== BACKUP_VERSION) return { ok: false, error: versionError(obj.version) };
  if (!obj.keys || typeof obj.keys !== "object" || Array.isArray(obj.keys)) {
    return { ok: false, error: "This backup is damaged: it has no data section." };
  }
  const keys: Record<string, string> = {};
  const skipped: SkippedEntry[] = [];
  for (const [key, value] of Object.entries(obj.keys)) {
    if (!isBackupKey(key)) {
      skipped.push({ key, reason: "not-restored" });
      continue;
    }
    const read = readValue(key, value);
    if (read === null) skipped.push({ key, reason: "unreadable" });
    else keys[key] = withoutDeviceMarks(key, read);
  }
  const unreadable = skipped.filter((s) => s.reason === "unreadable").map((s) => s.key);
  // Entries, and none of them to restore: restoring it would only empty this
  // browser. (A file with no entries at all is still one: it empties it.)
  if (skipped.length > 0 && Object.keys(keys).length === 0) {
    return {
      ok: false,
      error:
        unreadable.length > 0
          ? "This backup is damaged: none of its data can be read."
          : "This file holds no toolkit data to restore.",
    };
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : "",
      keys,
      ...(obj.partial === true ? { partial: true as const } : {}),
      ...(unreadable.length > 0 ? { unreadable } : {}),
    },
    skipped,
  };
}

/**
 * Whether restoring `backup` leaves this browser's `key` as it is though the
 * file doesn't hold it: the file is partial, the key is one a file may
 * predate (KEPT_WHEN_MISSING), or the file's value for it can't be read.
 */
export function restoreKeeps(backup: BackupFileV1, key: string): boolean {
  if (key in backup.keys) return false;
  return (
    backup.partial === true ||
    KEPT_WHEN_MISSING.includes(key) ||
    (backup.unreadable?.includes(key) ?? false)
  );
}

/**
 * Whether restoring `backup` leaves this browser holding only what the file
 * holds (KEPT_WHEN_MISSING aside): it isn't partial, and every value in it
 * can be read.
 */
function wholeFile(backup: BackupFileV1): boolean {
  return !backup.partial && !backup.unreadable?.length;
}

/**
 * A restore whose write to this browser failed. `intact`: every key it
 * touched went back as it was, so this browser holds what it held before.
 * Otherwise some keys may hold the backup's value and others the old one.
 */
export class RestoreWriteError extends Error {
  readonly intact: boolean;

  constructor(intact: boolean, cause: unknown) {
    super(
      intact
        ? "Writing the backup to this browser failed; nothing was changed."
        : "Writing the backup to this browser failed, and not every key went back as it was.",
      { cause }
    );
    this.name = "RestoreWriteError";
    this.intact = intact;
  }
}

/**
 * Replace this browser's toolkit data with the backup's. Keys the backup
 * doesn't have are removed, so the result matches the backed-up browser
 * (KEPT_WHEN_MISSING aside), unless the file is partial: then only the keys
 * it holds change. Keys whose value in the file can't be read (`unreadable`)
 * keep this browser's copy. Excluded keys (API keys, identity, sync state)
 * are left alone. The caller must reload afterwards so in-memory stores pick
 * the data up. What a lazily loaded module holds (today Amr's mind) is
 * forgotten once the data is written, so it isn't saved over it before that
 * reload.
 *
 * "Last backup" moves with the data: it says how new the restored data is
 * (lastBackupAfter), not when this browser last downloaded a file, and
 * never a time later than `now`. The backup reminder counts from `now`
 * instead when the file is whole (LAST_RESTORE_KEY): everything here is
 * then in a file the visitor holds, however old its date. Counted from that
 * date, it asked for a backup as soon as a two-week-old file was restored.
 * A partial file, or one with a key it can't read, leaves the rest as it
 * was, no newer than before, so it leaves that time alone.
 *
 * All or nothing: when a write fails part way (storage full, most likely),
 * every key it touched is put back as it was and RestoreWriteError is
 * thrown. The page, which isn't reloaded then, still matches its storage.
 */
export function restoreBackup(
  backup: BackupFileV1,
  storage: Storage = window.localStorage,
  now: Date = new Date()
): { written: number; removed: number } {
  // Every key this may touch, as it is now. Read before anything changes:
  // storage that can't be read fails here, with nothing changed.
  let present: string[];
  const before = new Map<string, string>();
  try {
    present = listKeys(storage);
    const own = [LAST_BACKUP_KEY, LAST_RESTORE_KEY, WORK_AT_BACKUP_KEY];
    const keys = [...present, ...Object.keys(backup.keys), ...own];
    for (const key of Array.from(new Set(keys))) {
      const value = storage.getItem(key);
      if (value !== null) before.set(key, value);
    }
  } catch (err) {
    throw new RestoreWriteError(true, err);
  }
  const touched: string[] = [];
  let removed = 0;
  let written = 0;
  try {
    for (const key of present) {
      if (!(key in backup.keys) && !restoreKeeps(backup, key)) {
        touched.push(key);
        storage.removeItem(key);
        removed++;
      }
    }
    // Shrink existing entries before growing others. Either snapshot may
    // fit by itself while the two largest values together exceed quota.
    // Keep each old value in place until its replacement succeeds.
    const growth = ([key, value]: [string, string]) =>
      value.length - (before.get(key)?.length ?? 0);
    const writes = Object.entries(backup.keys).sort((a, b) => growth(a) - growth(b));
    for (const [key, value] of writes) {
      touched.push(key);
      storage.setItem(key, value);
      written++;
    }
    const last = lastBackupAfter(backup, before.get(LAST_BACKUP_KEY) ?? null, now.getTime());
    touched.push(LAST_BACKUP_KEY);
    if (last === null) storage.removeItem(LAST_BACKUP_KEY);
    else storage.setItem(LAST_BACKUP_KEY, last);
    if (wholeFile(backup)) {
      touched.push(LAST_RESTORE_KEY, WORK_AT_BACKUP_KEY);
      storage.setItem(LAST_RESTORE_KEY, now.toISOString());
      storage.setItem(WORK_AT_BACKUP_KEY, String(workSize(storage)));
    }
  } catch (err) {
    throw new RestoreWriteError(putBack(storage, touched, before), err);
  }
  forgetLocalDataInMemory("restored");
  return { written, removed };
}

/**
 * "Last backup" (LAST_BACKUP_KEY) once `backup` is restored over a browser
 * whose last backup was `current`. It said when this browser's data was last
 * downloaded, and a restore replaces that data, so it says how new the
 * restored data is: the file's date. When the file changed only part of it
 * (partial, or a key it couldn't read kept as it was), the rest is still
 * only as new as `current`, so the earlier of the two. Null, for no backup,
 * when the file's date can't be read, or when nothing here was backed up.
 *
 * A file dated after `now` counts as made now. Its date comes from the
 * file, not this browser's clock: edited by hand, or written on a computer
 * whose clock ran ahead, it can be in the future, and taken as it was it
 * said "Last backup: today" and kept the backup reminder quiet until then.
 */
function lastBackupAfter(backup: BackupFileV1, current: string | null, now: number): string | null {
  const dated = Date.parse(backup.createdAt);
  if (Number.isNaN(dated)) return null;
  const at = Math.min(dated, now);
  const restored = new Date(at).toISOString();
  if (wholeFile(backup)) return restored;
  const was = current === null ? NaN : Date.parse(current);
  if (Number.isNaN(was)) return null;
  return at < was ? restored : current;
}

/**
 * Put each of `touched` back as `before` has it. Never by removing a key
 * that had a value, which a failed write could then lose: the keys the
 * restore added are removed, then each changed key's old value is written
 * over its new one, the ones that shrink first. Together they take the
 * space they took before the restore, so they fit again. A key whose write
 * failed still holds its old value and is left as it is. Whether all of
 * them went back.
 */
function putBack(
  storage: Storage,
  touched: readonly string[],
  before: ReadonlyMap<string, string>
): boolean {
  let intact = true;
  const attempt = (fn: () => void) => {
    try {
      fn();
    } catch {
      intact = false;
    }
  };
  const changed: Array<{ key: string; value: string; growth: number }> = [];
  for (const key of touched) {
    const value = before.get(key);
    if (value === undefined) {
      attempt(() => storage.removeItem(key));
      continue;
    }
    attempt(() => {
      const now = storage.getItem(key);
      if (now !== value) changed.push({ key, value, growth: value.length - (now?.length ?? 0) });
    });
  }
  changed.sort((a, b) => a.growth - b.growth);
  for (const { key, value } of changed) attempt(() => storage.setItem(key, value));
  return intact;
}
