/**
 * Durable record of cloud-synced blob keys (usePersisted / useCloudPersisted
 * tools, createPersistedStore stores, …) that were edited while the sync
 * engine was NOT running: signed out, a visitor, the owner's
 * "merge or discard?" answer outstanding, or an owner check unanswered.
 *
 * Why it exists: a blob adapter only knows about unpushed local edits
 * through its in-memory `dirty` flag. A page load (the OAuth round trip is
 * one) loses that flag, hydration deliberately doesn't set it (BUG-S24), so
 * the first pull after signing in applied the older cloud row over the
 * signed-out edits and they were gone for good. And when the flag DID
 * survive (an in-page switch from visitor to owner), pull() skipped and the
 * visitor's whole value was pushed over the owner's cloud row.
 *
 * With a key recorded here, the adapter's first pull/push of the session
 * reconciles instead: it fetches the cloud row, puts the two together and
 * pushes that (see blob-adapter.ts), then the successful push clears the
 * record. They are put together from the copy this browser held before the
 * first of those edits (its UnsentNote): without it, everything only older
 * here counted as edited here, and an item typed in the second before the
 * owner check answered put yesterday's copy of all the others over what the
 * other device had made of them since. A record with no such copy gets
 * `mergeBlobPayloads(local, remote)`. When nothing is stored under the key
 * any more (a store following this browser's tabs, in step), the edits are
 * gone: the account's row is taken as it is and the record is cleared
 * without a push. Keys live under the `agile-toolkit:`
 * prefix, so "Clear data" / Discard / owner sign-out remove the record
 * together with the data it describes.
 *
 * A second list holds the keys whose push never got through while sync was
 * running (no connection): their edits, too, were lost with the page. It is
 * read only once no page is still trying to send them (blob-adapter.ts), and
 * says no more than that the copy here is ahead of the last one the account
 * took. So over a row this browser sent, that copy goes up as it is, what
 * was deleted included; only another device's row is merged with it. The
 * copy both had before those edits is kept beside the list when it isn't
 * big, so the merge can tell what was deleted here from what the other
 * device added (merge-changes.ts), and with it when they were made.
 */

export const UNSYNCED_BLOBS_KEY = "agile-toolkit:sync:unsynced-blobs";
export const UNSENT_BLOBS_KEY = "agile-toolkit:sync:unsent-blobs";
/** Followed by the store key: what is known of its edits on either list (UnsentNote). */
export const UNSENT_NOTE_PREFIX = "agile-toolkit:sync:unsent-note:";
/** A longer base isn't kept: the browser's room is for the work itself. */
const UNSENT_BASE_MAX_CHARS = 256 * 1024;

export interface UnsentNote {
  /** When the last of the edits was made, or with sync off the first (ms, this device's clock). */
  at: number;
  /** The page was left with the push on its way: it may have landed all the same. */
  maybeSent: boolean;
  /** JSON of the copy they were made to, the last the account and this browser had in common. */
  base: string | null;
  /** When the account saved the row `base` is; null when that isn't known. */
  row: string | null;
}

/**
 * UI preferences rather than work: still reconciled, but never a reason to
 * ask the owner about "work created while signed out". The workspace
 * scalars blob is covered by the workspace-store watch in the visitor
 * tracker, which (unlike its blob adapter) ignores rehydration.
 */
const PREFERENCE_BLOB_PREFIXES: readonly string[] = [
  "agile-toolkit:tool-prefs:",
  "agile-toolkit:sidebar:",
  "agile-toolkit:insights:dismissed:",
  "agile-toolkit:workspace:scalars",
];
const PREFERENCE_BLOB_KEYS = new Set(["agile-toolkit:canvas"]);

export function isPreferenceBlob(storeKey: string): boolean {
  return (
    PREFERENCE_BLOB_KEYS.has(storeKey) ||
    PREFERENCE_BLOB_PREFIXES.some((p) => storeKey.startsWith(p))
  );
}

// Keys reconciled (merged with the cloud row) in this page session. A
// fresh record of the same key (another idle edit) re-arms it.
const reconciled = new Set<string>();
const listeners = new Set<(storeKey: string) => void>();

function read(list: string): string[] {
  try {
    const raw = window.localStorage.getItem(list);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function write(list: string, keys: string[]): void {
  try {
    if (keys.length === 0) window.localStorage.removeItem(list);
    else window.localStorage.setItem(list, JSON.stringify(keys));
  } catch {
    /* storage blocked: the in-memory dirty flag is all we have */
  }
}

function add(list: string, storeKey: string): void {
  const keys = read(list);
  if (!keys.includes(storeKey)) write(list, [...keys, storeKey]);
}

function remove(list: string, storeKey: string): void {
  const keys = read(list);
  if (keys.includes(storeKey))
    write(
      list,
      keys.filter((k) => k !== storeKey)
    );
}

/** On either list: this browser holds edits to the key the account may not have. */
const isOnRecord = (storeKey: string) => isUnsentBlob(storeKey) || isUnsyncedBlob(storeKey);

/**
 * A local edit to `storeKey` landed while sync wasn't running. `base` gives
 * the JSON of the copy the first of them was made to, the one this browser and
 * the account last had in common (null when it isn't known). It is asked for
 * only then: a key already on record holds edits from before.
 */
export function recordUnsyncedBlob(storeKey: string, base?: () => string | null): void {
  if (typeof window === "undefined") return;
  reconciled.delete(storeKey);
  if (!isOnRecord(storeKey)) {
    writeNote(storeKey, { at: Date.now(), maybeSent: false, base: base?.() ?? null, row: null });
  }
  add(UNSYNCED_BLOBS_KEY, storeKey);
  listeners.forEach((l) => l(storeKey));
}

/** Pushed: the cloud has this key's local edits. */
export function clearUnsyncedBlob(storeKey: string): void {
  if (typeof window === "undefined") return;
  reconciled.delete(storeKey);
  if (!isOnRecord(storeKey)) return;
  remove(UNSYNCED_BLOBS_KEY, storeKey);
  remove(UNSENT_BLOBS_KEY, storeKey);
  forgetUnsentNote(storeKey);
}

function forgetUnsentNote(storeKey: string): void {
  try {
    window.localStorage.removeItem(UNSENT_NOTE_PREFIX + storeKey);
  } catch {
    /* storage blocked: there is none */
  }
}

/**
 * A push of `storeKey` didn't get through, or the page was left before it
 * could: its edits are in this browser alone. A note without a base keeps the
 * one an earlier note had.
 */
export function recordUnsentBlob(storeKey: string, note: UnsentNote): void {
  if (typeof window === "undefined") return;
  const known = note.base === null && isOnRecord(storeKey) ? unsentNote(storeKey) : null;
  writeNote(storeKey, known ? { ...note, base: known.base, row: known.row } : note);
  add(UNSENT_BLOBS_KEY, storeKey);
}

function writeNote(storeKey: string, note: UnsentNote): void {
  const base = note.base !== null && note.base.length > UNSENT_BASE_MAX_CHARS ? null : note.base;
  try {
    window.localStorage.setItem(UNSENT_NOTE_PREFIX + storeKey, JSON.stringify({ ...note, base }));
  } catch {
    // No room: merged without it. An older note would tell of other edits.
    forgetUnsentNote(storeKey);
  }
}

/** What is known of the unsent edits to `storeKey`; null when nothing is. */
export function unsentNote(storeKey: string): UnsentNote | null {
  try {
    const raw = window.localStorage.getItem(UNSENT_NOTE_PREFIX + storeKey);
    const note = raw === null ? null : (JSON.parse(raw) as Partial<UnsentNote> | null);
    if (typeof note?.at !== "number") return null;
    const base = typeof note.base === "string" ? note.base : null;
    const row = base !== null && typeof note.row === "string" ? note.row : null;
    return { at: note.at, maybeSent: note.maybeSent === true, base, row };
  } catch {
    return null;
  }
}

export function isUnsentBlob(storeKey: string): boolean {
  return typeof window !== "undefined" && read(UNSENT_BLOBS_KEY).includes(storeKey);
}

/** Edited while sync was off, and not in the account yet. */
export function isUnsyncedBlob(storeKey: string): boolean {
  return typeof window !== "undefined" && read(UNSYNCED_BLOBS_KEY).includes(storeKey);
}

/** Recorded and not yet merged with the cloud row in this page session. */
export function needsBlobReconcile(storeKey: string): boolean {
  return !reconciled.has(storeKey) && isUnsyncedBlob(storeKey);
}

export function markBlobReconciled(storeKey: string): void {
  reconciled.add(storeKey);
}

/** Any recorded key that holds work (not just UI preferences). */
export function hasUnsyncedBlobData(): boolean {
  if (typeof window === "undefined") return false;
  return read(UNSYNCED_BLOBS_KEY).some((k) => !isPreferenceBlob(k));
}

/** Called on every record (not only the first per key). */
export function subscribeUnsyncedBlobs(listener: (storeKey: string) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ───────── merge ─────────

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** What a row goes by: its `id`, or the `roundId` of a saved live round. */
export function rowId(v: unknown): string | number | undefined {
  if (!isPlainObject(v)) return undefined;
  const id = v.id ?? v.roundId;
  return typeof id === "string" || typeof id === "number" ? id : undefined;
}

/** Rows with an id each. */
const isKeyed = (list: unknown[]) => list.every((v) => rowId(v) !== undefined);

function isPrimitive(v: unknown): v is string | number | boolean {
  return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
}

function mergeArrays(local: unknown[], remote: unknown[]): unknown[] {
  if (isKeyed(local) && isKeyed(remote)) {
    // Local wins per id; cloud-only rows are kept.
    const ids = new Set(local.map(rowId));
    return [...local, ...remote.filter((e) => !ids.has(rowId(e)))];
  }
  if (local.every(isPrimitive) && remote.every(isPrimitive)) {
    const seen = new Set<unknown>(local);
    const extra: unknown[] = [];
    for (const v of remote) {
      if (seen.has(v)) continue;
      seen.add(v);
      extra.push(v);
    }
    return [...local, ...extra];
  }
  return local;
}

/**
 * Combine a local blob edited while signed out with the cloud row it was
 * kept apart from — what "merge into my workspace" means for blob tools.
 *
 *   - arrays of `{ id }` rows (risk register, decision log, 1:1s, …):
 *     union by id, the local row winning for an id both sides have;
 *   - arrays of primitives (favourites, dismissed ids): union;
 *   - plain objects (`{ items: [...], settings }` shaped state): merged
 *     key by key with the same rules, two levels deep, keeping cloud-only
 *     keys;
 *   - anything else: the local value (it is the newer edit).
 *
 * For edits whose starting copy isn't known (merge-changes.ts has the rules
 * for the others), so a row deleted locally comes back from the cloud:
 * losing a deletion is the lesser harm next to losing someone's rows.
 */
export function mergeBlobPayloads(local: unknown, remote: unknown, depth = 0): unknown {
  if (local === undefined || local === null) return remote;
  if (remote === undefined || remote === null) return local;
  if (Array.isArray(local) && Array.isArray(remote)) return mergeArrays(local, remote);
  if (isPlainObject(local) && isPlainObject(remote) && depth < 2) {
    const out: Record<string, unknown> = { ...remote };
    for (const [k, v] of Object.entries(local)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = Object.prototype.hasOwnProperty.call(remote, k)
        ? mergeBlobPayloads(v, remote[k], depth + 1)
        : v;
    }
    return out;
  }
  return local;
}
