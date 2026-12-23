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
  /** A write failed since the page loaded. */
  writeFailed: boolean;
  /** The user closed the banner for this page load. */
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

/**
 * Call from any storage adapter's failed write, with the key and the value
 * it tried to store (null for a failed removal; undefined when the value
 * couldn't be turned into text, so there's nothing to hold).
 */
export function reportStorageWriteFailure(key: string, value: string | null | undefined): void {
  if (value !== undefined) unsaved.set(key, value);
  if (!useStorageHealth.getState().writeFailed) useStorageHealth.setState({ writeFailed: true });
}

/** Call after a write or removal went through: the browser holds the key again. */
export function reportStorageWriteSuccess(key: string): void {
  unsaved.delete(key);
}

/** What failed to save, by key, for the backup. */
export function unsavedStorageValues(): ReadonlyMap<string, string | null> {
  return unsaved;
}
