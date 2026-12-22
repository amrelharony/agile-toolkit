import type { PersistStorage, StorageValue } from "zustand/middleware";

/**
 * Audit V3 DATA-09: a persisted copy saved by a newer version of the app
 * (a higher `version` than this build's) must not be written over. zustand's
 * persist passes such a copy to `migrate` and then writes the result back
 * stamped with this build's version, and every later change does the same:
 * an old tab left open across a release, a rollback, or a restored backup
 * from a newer build would turn the newer copy into one that claims to be
 * older, and the newer build would then migrate it a second time.
 *
 * Wrapped around a persist storage, this lets the copy load as it does
 * today, but refuses every write while the saved copy is newer than this
 * build: what this page changes isn't saved, and the newer copy stays whole.
 * `onRefused` runs once, at the first refused write, so the page can say so.
 * A later load of a copy that is not newer (another tab restored or cleared
 * it) lets writes through again.
 */
export function keepNewerSave<S>(
  storage: PersistStorage<S> | undefined,
  { key, version, onRefused }: { key: string; version: number; onRefused: () => void }
): PersistStorage<S> | undefined {
  if (!storage) return storage;
  let newerSaved = false;
  let told = false;
  const isNewer = (v: number | undefined) => typeof v === "number" && v > version;
  const note = (value: StorageValue<S> | null) => {
    newerSaved = isNewer(value?.version);
    return value;
  };

  // Another tab's save reaches this tab as a `storage` event, and the store
  // loads it only after a short debounce: a change made in between would
  // write over it. The version ends the saved text (`{"state":…,"version":2}`),
  // so it is read from there without parsing the whole copy.
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      if (e.newValue === null) {
        newerSaved = false; // removed there: nothing newer left to keep
        return;
      }
      const m = /"version":(\d+)\}\s*$/.exec(e.newValue.slice(-40));
      if (m) newerSaved = isNewer(Number(m[1]));
    });
  }

  return {
    getItem: (name) => {
      const value = storage.getItem(name);
      return value instanceof Promise ? value.then(note) : note(value);
    },
    setItem: (name, value) => {
      if (!newerSaved) return storage.setItem(name, value);
      if (!told) {
        told = true;
        onRefused();
      }
      return undefined;
    },
    removeItem: (name) => storage.removeItem(name),
  };
}
