import { create } from "zustand";
import type { PersistStorage, StorageValue } from "zustand/middleware";
import { STORAGE_NEAR_SHARE, STORAGE_QUOTA_BYTES, siteStorageBytes } from "./storage-room";

/**
 * Audit V3 DATA-09: a persisted copy saved by a newer version of the app (a
 * higher `version` than this build's). zustand's persist hands it to
 * `migrate` and writes the result back stamped with this build's version, so
 * an old tab left open across a release, a rollback, or a restored backup
 * from a newer build turned the newer copy into one that claims to be older.
 *
 * Wrapped around a persist storage, this keeps that newer copy, as it was
 * saved, under a side key (`<key>:newer-copy`) the first time it loads, and
 * again whenever a copy from a newer version is seen later (another tab's
 * save included). Saving then goes on as before: the copy in use is this
 * build's, so the cache and the sync baseline never part. A copy from a
 * still newer version than the one kept aside is never replaced by an older
 * one. A newer tab saves on every change, so its saves are kept aside after
 * a pause, the last of them, not once each, and a notice closed on this load
 * stays closed for them; only a copy from a still newer version opens it
 * again.
 *
 * The side copy is kept only when the site stays below the share of the
 * quota imports keep to (lib/stores/storage-room), so it can't stop the
 * workspace itself from saving. When it can't be kept, this page holds it in
 * memory and says so, so it can still be downloaded before a reload.
 *
 * A kept copy is offered on every load until it's discarded
 * (`discardNewerCopy`): by the next load the copy in use is this build's, so
 * only the side key says there is one, and without the offer it would sit
 * there unseen, left out of backups and taking room. `useNewerCopy` is what
 * the shell's notice reads (components/data/newer-copy-banner).
 */

export const NEWER_COPY_SUFFIX = ":newer-copy";

/** Where the newer copy of `key` is kept aside. */
export const newerCopyKey = (key: string): string => `${key}${NEWER_COPY_SUFFIX}`;

interface NewerCopy {
  /**
   * The newer copy there is: its key, its version, whether it is kept aside,
   * and whether an earlier page load kept it (this one found only the side
   * key, not a newer copy in use).
   */
  found: { key: string; version: number; keptAside: boolean; earlier: boolean } | null;
  /** The notice was closed for this page load. */
  dismissed: boolean;
  dismiss: () => void;
}

export const useNewerCopy = create<NewerCopy>((set) => ({
  found: null,
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

/** Newer copies that couldn't be kept aside, by key: what the download offers until a reload. */
const held = new Map<string, string>();

/** How long another tab's newer saves must pause before the last of them is kept aside. */
const KEEP_ASIDE_AFTER_MS = 750;

/** Another tab's newer save, heard and not yet kept aside (that waits for a pause), by key. */
const waiting = new Map<string, { raw: string; version: number }>();

/** The version that ends a copy as zustand writes it (`{"state":…,"version":2}`). */
function versionAtEnd(raw: string | null): number | undefined {
  const m = raw ? /"version":(\d+)\}\s*$/.exec(raw.slice(-40)) : null;
  return m ? Number(m[1]) : undefined;
}

function localStorageOrNull(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Say there is a newer copy. A notice closed on this load stays closed for a
 * copy no newer than the one it spoke of (the newer tab saving again), and
 * opens again for a copy from a still newer version.
 */
function announce(key: string, version: number, keptAside: boolean): void {
  useNewerCopy.setState((s) => {
    const was = s.found?.version;
    return {
      found: { key, version: Math.max(version, was ?? version), keptAside, earlier: false },
      dismissed: was !== undefined && was >= version ? s.dismissed : false,
    };
  });
}

function keepAside(key: string, raw: string, version: number): void {
  const storage = localStorageOrNull();
  const sideKey = newerCopyKey(key);
  let keptAside = false;
  let offered = version;
  try {
    if (storage) {
      const kept = storage.getItem(sideKey);
      const keptVersion = versionAtEnd(kept);
      if (kept === raw || (keptVersion !== undefined && keptVersion > version)) {
        keptAside = true;
        offered = Math.max(version, keptVersion ?? version);
      } else if (
        siteStorageBytes(storage, { key: sideKey, value: raw }) <=
        STORAGE_QUOTA_BYTES * STORAGE_NEAR_SHARE
      ) {
        storage.setItem(sideKey, raw);
        keptAside = true;
      }
    }
  } catch {
    keptAside = false; // full or blocked: held in memory below
  }
  if (keptAside) held.delete(key);
  else held.set(key, raw);
  announce(key, offered, keptAside);
}

/** A copy an earlier load kept aside: offered on this load too, until it's discarded. */
function offerKeptCopy(key: string): void {
  let kept: string | null = null;
  try {
    kept = localStorageOrNull()?.getItem(newerCopyKey(key)) ?? null;
  } catch {
    return; // storage blocked: nothing to offer
  }
  if (kept === null || useNewerCopy.getState().found) return;
  useNewerCopy.setState({
    found: { key, version: versionAtEnd(kept) ?? 0, keptAside: true, earlier: true },
  });
}

/**
 * The newer copy of `key` as it was saved: another tab's save still waiting
 * to be kept aside, or the one held in memory when it couldn't be, else the
 * side key's. Null when there is none.
 */
export function newerCopyText(key: string): string | null {
  const inMemory = waiting.get(key)?.raw ?? held.get(key);
  if (inMemory !== undefined) return inMemory;
  try {
    return localStorageOrNull()?.getItem(newerCopyKey(key)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Discard the newer copy of `key`, kept aside or held in memory, and the
 * notice with it. Returns what puts it back as it was (the notice's Undo).
 */
export function discardNewerCopy(key: string): () => void {
  const text = newerCopyText(key);
  const found = useNewerCopy.getState().found;
  const storage = localStorageOrNull();
  try {
    storage?.removeItem(newerCopyKey(key));
  } catch {
    /* blocked: there was nothing kept to remove */
  }
  held.delete(key);
  waiting.delete(key);
  useNewerCopy.setState({ found: null, dismissed: false });
  return () => {
    if (text === null || !found) return;
    let keptAside = false;
    try {
      if (storage) {
        storage.setItem(newerCopyKey(key), text);
        keptAside = true;
      }
    } catch {
      keptAside = false; // full now: held in memory below
    }
    if (!keptAside) held.set(key, text);
    useNewerCopy.setState({ found: { ...found, keptAside }, dismissed: false });
  };
}

/** Wrap `storage` (persisting `key` at `version`) so a newer copy is kept aside, never lost. */
export function keepNewerCopy<S>(
  storage: PersistStorage<S> | undefined,
  { key, version }: { key: string; version: number }
): PersistStorage<S> | undefined {
  if (!storage) return storage;
  const isNewer = (v: number | undefined): v is number => typeof v === "number" && v > version;

  if (typeof window !== "undefined") {
    offerKeptCopy(key);

    // Another tab's save reaches this tab as a `storage` event, and the store
    // loads it only after a short debounce: a change made in between would
    // write over a newer copy before this page read it. So the copy is taken
    // from the event itself, and said at once. A newer tab saves on every
    // change, so it is kept aside after a pause, the last (newest) of them,
    // or as the page goes away, if that is first.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const keepWaiting = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      const seen = waiting.get(key);
      if (!seen) return;
      waiting.delete(key);
      keepAside(key, seen.raw, seen.version);
    };
    window.addEventListener("storage", (e) => {
      if (e.key !== key || e.newValue === null) return;
      const v = versionAtEnd(e.newValue);
      if (!isNewer(v)) return;
      const before = waiting.get(key);
      if (!before || v >= before.version) waiting.set(key, { raw: e.newValue, version: v });
      announce(key, v, useNewerCopy.getState().found?.keptAside ?? true);
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(keepWaiting, KEEP_ASIDE_AFTER_MS);
    });
    window.addEventListener("pagehide", keepWaiting);
  }

  const note = (value: StorageValue<S> | null) => {
    if (value && isNewer(value.version)) keepAside(key, JSON.stringify(value), value.version);
    return value;
  };

  return {
    getItem: (name) => {
      const value = storage.getItem(name);
      return value instanceof Promise ? value.then(note) : note(value);
    },
    setItem: (name, value) => storage.setItem(name, value),
    removeItem: (name) => storage.removeItem(name),
  };
}
