import { create } from "zustand";

/**
 * Whether this browser is still saving the toolkit's data.
 *
 * When localStorage is full or blocked, every store keeps working in memory
 * and the next reload loses it all — previously with only a console warning.
 * Storage adapters report failures here and the shell shows a banner that
 * offers a backup while the data still exists in memory. The values that
 * failed to save are held here for that backup.
 */
interface StorageHealth {
  /**
   * Something this page holds isn't in the browser: a write failed, and that
   * key hasn't been saved since. False again once every such key has been.
   */
  writeFailed: boolean;
  /** The user closed the banner, until the browser saves everything again. */
  dismissed: boolean;
  dismiss: () => void;
}

export const useStorageHealth = create<StorageHealth>((set) => ({
  writeFailed: false,
  dismissed: false,
  dismiss: () => set({ dismissed: true }),
}));

/**
 * The value each failed write tried to store, by key: what the page holds in
 * memory and the browser doesn't. null marks a removal that failed (the key
 * is gone in memory). A backup reads these over the browser's own copy
 * (collectBackup), so the banner's "Download backup" saves the work that
 * didn't save.
 */
const unsaved = new Map<string, string | null>();

/** The keys whose last write failed: those in `unsaved`, and any whose value can't be held. */
const failing = new Set<string>();

/**
 * Call from any storage adapter's failed write, with the key and the value
 * it tried to store (null for a failed removal; undefined when the value
 * couldn't be turned into text, so there's nothing to hold).
 */
export function reportStorageWriteFailure(key: string, value: string | null | undefined): void {
  failing.add(key);
  if (value !== undefined) unsaved.set(key, value);
  if (!useStorageHealth.getState().writeFailed) useStorageHealth.setState({ writeFailed: true });
}

/**
 * Call after a write or removal went through: the browser holds the key
 * again. Once it holds them all, the banner and the "Not saving" chip go,
 * without the reload the banner warns against.
 */
export function reportStorageWriteSuccess(key: string): void {
  failing.delete(key);
  unsaved.delete(key);
  if (failing.size === 0 && useStorageHealth.getState().writeFailed) {
    useStorageHealth.setState({ writeFailed: false, dismissed: false });
  }
}

/** What failed to save, by key, for the backup. */
export function unsavedStorageValues(): ReadonlyMap<string, string | null> {
  return unsaved;
}

/**
 * What a store opening again should read: the value this page couldn't save,
 * when there is one, else the browser's own copy (null when it has none).
 * The banner says such work is lost on a close or a reload; reading the older
 * copy again as a page opened lost it on a trip to another tool and back, and
 * the next edit then dropped it from the backup too. Throws when the browser
 * blocks its storage, as localStorage does.
 */
export function latestStoredValue(key: string): string | null {
  const held = unsaved.get(key);
  return held !== undefined ? held : window.localStorage.getItem(key);
}
