/**
 * Blob keys an owner's restore wrote into this browser without sending them
 * to the account (restore-account.ts).
 *
 * A restore sends a blob only when it knows the app syncs that key: a tool
 * open in the page registered it, or the account already has a row for it.
 * A tool that was neither (never opened on this account, say, in a backup
 * made as a visitor or in another browser) is written here alone. Left at
 * that, it would never reach the account: opening the tool loads its value
 * without marking it changed (BUG-S24), and a pull that finds no row keeps
 * what is here and sends nothing. So the restore lists those keys, and the
 * first pull of a listed key that finds no row in the account sends this
 * browser's value (blob-adapter.ts). A key the app never syncs (a store kept
 * on this device only) never registers a blob adapter, so its entry is read
 * by nothing.
 *
 * Kept apart from unsynced-blobs.ts on purpose: that record also tells the
 * owner sync gate there is work made while signed out, and this list holds
 * this-device keys that would say so for good.
 *
 * Lives under `agile-toolkit:sync:`, so no backup carries it, a restore
 * leaves it alone, and "Clear data" removes it with the rest.
 */

export const RESTORED_BLOBS_KEY = "agile-toolkit:sync:restored-blobs";

function read(): string[] {
  try {
    const raw = window.localStorage.getItem(RESTORED_BLOBS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function write(keys: readonly string[]): void {
  try {
    if (keys.length === 0) window.localStorage.removeItem(RESTORED_BLOBS_KEY);
    else window.localStorage.setItem(RESTORED_BLOBS_KEY, JSON.stringify(keys));
  } catch {
    /* storage blocked or full: the tool syncs from its next edit instead */
  }
}

/**
 * List what a restore wrote here without sending. A whole backup replaces
 * the list (it speaks for every key); a partial one adds to it.
 */
export function rememberRestoredBlobs(keys: readonly string[], { add = false } = {}): void {
  if (typeof window === "undefined") return;
  const next = new Set(add ? read() : []);
  keys.forEach((k) => next.add(k));
  write(Array.from(next));
}

/** Restored here and not yet sent to the account. */
export function isRestoredBlob(storeKey: string): boolean {
  if (typeof window === "undefined") return false;
  return read().includes(storeKey);
}

/** The account has a row for this key now (sent, or written elsewhere). */
export function clearRestoredBlob(storeKey: string): void {
  if (typeof window === "undefined") return;
  const keys = read();
  const i = keys.indexOf(storeKey);
  if (i === -1) return;
  keys.splice(i, 1);
  write(keys);
}
