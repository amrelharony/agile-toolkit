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
 * one.
 *
 * The side copy is kept only when the site stays below the share of the
 * quota imports keep to (lib/stores/storage-room), so it can't stop the
 * workspace itself from saving. When it can't be kept, this page holds it in
 * memory and says so, so it can still be downloaded before a reload.
 * `useNewerCopy` is what the shell's notice reads (components/data/
 * newer-copy-banner).
 */

export const NEWER_COPY_SUFFIX = ":newer-copy";

/** Where the newer copy of `key` is kept aside. */
export const newerCopyKey = (key: string): string => `${key}${NEWER_COPY_SUFFIX}`;

interface NewerCopy {
  /** The copy this page load found: its key, its version, and whether it is kept aside. */
  found: { key: string; version: number; keptAside: boolean } | null;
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

function keepAside(key: string, raw: string, version: number): void {
  const storage = localStorageOrNull();
  const sideKey = newerCopyKey(key);
  let keptAside = false;
  try {
    if (storage) {
      const kept = storage.getItem(sideKey);
      const keptVersion = versionAtEnd(kept);
      if (kept === raw || (keptVersion !== undefined && keptVersion > version)) {
        keptAside = true;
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
  useNewerCopy.setState({ found: { key, version, keptAside }, dismissed: false });
}

/**
 * The newer copy of `key` as it was saved: held in memory when it couldn't
 * be kept aside, else the side key's. Null when there is none.
 */
export function newerCopyText(key: string): string | null {
  const inMemory = held.get(key);
  if (inMemory !== undefined) return inMemory;
  try {
    return localStorageOrNull()?.getItem(newerCopyKey(key)) ?? null;
  } catch {
    return null;
  }
}

/** Wrap `storage` (persisting `key` at `version`) so a newer copy is kept aside, never lost. */
export function keepNewerCopy<S>(
  storage: PersistStorage<S> | undefined,
  { key, version }: { key: string; version: number }
): PersistStorage<S> | undefined {
  if (!storage) return storage;
  const isNewer = (v: number | undefined): v is number => typeof v === "number" && v > version;

  // Another tab's save reaches this tab as a `storage` event, and the store
  // loads it only after a short debounce: a change made in between would
  // write over a newer copy before this page read it. So it is kept aside
  // from the event itself.
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key || e.newValue === null) return;
      const v = versionAtEnd(e.newValue);
      if (isNewer(v)) keepAside(key, e.newValue, v);
    });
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
