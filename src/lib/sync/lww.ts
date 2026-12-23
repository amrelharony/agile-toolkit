/**
 * Last-write-wins primitives shared by the blob and entity sync adapters.
 *
 * The single-user model means concurrent edits across two devices are
 * rare; when they happen, the one with the newer timestamp wins. The
 * timestamps are server-stamped on Supabase (the `updated_at` default
 * `now()`), so device clock skew can't manufacture a fake "newer" write
 * — only the order of arrival at the database matters.
 */

export interface Timestamped {
  updated_at: string; // ISO8601 from Postgres timestamptz
}

/** Compare two ISO timestamps. Returns >0 if a is newer, <0 if b is newer, 0 if equal. */
export function compareIso(a: string, b: string): number {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return ta - tb;
}

/** Returns the side with the strictly-newer timestamp. Ties favour `b`
 *  (the incoming/remote side) — the caller usually wants the network's
 *  view to be authoritative on equality. */
export function lwwPick<T extends Timestamped>(a: T, b: T): T {
  return compareIso(b.updated_at, a.updated_at) >= 0 ? b : a;
}

/** Generate a stable per-tab client id. Used to ignore realtime echoes
 *  of our own writes. nanoid is already a project dependency. */
import { nanoid } from "nanoid";

let cachedClientId: string | null = null;

export function getClientId(): string {
  if (cachedClientId) return cachedClientId;
  if (typeof window === "undefined") {
    // SSR path: any unique value works; this branch is never used to push.
    cachedClientId = `ssr:${nanoid(8)}`;
    return cachedClientId;
  }
  // Per-tab id, not per-device. Each open tab gets its own; that's
  // intentional — if you open two tabs of the canvas on the same machine,
  // changes from tab A should still surface in tab B via realtime.
  cachedClientId = `c_${nanoid(12)}`;
  return cachedClientId;
}

/**
 * Reset the cached client id. Called from the sync engine on sign-out
 * so a subsequent sign-in (potentially a different user on the same
 * tab) starts with a fresh id. (BUG-S5)
 */
export function resetClientId(): void {
  cachedClientId = null;
}

/**
 * This browser's sync id, shared by all its tabs through localStorage.
 * Stores that follow their other tabs (createPersistedStore) push their
 * rows under it, so every tab knows such a row is already in localStorage,
 * or something newer is (blob-adapter.ts, `thisBrowser`). Under
 * `agile-toolkit:sync:`, so a backup leaves it out and "Clear data"
 * removes it along with the data.
 */
export const BROWSER_CLIENT_ID_KEY = "agile-toolkit:sync:browser-id";

/** user_state.client_id holds 1 to 32 characters. */
const BROWSER_CLIENT_ID = /^b_[A-Za-z0-9_-]{8,30}$/;

/** This browser's id if it has one; null otherwise or when storage is blocked. */
export function peekBrowserClientId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = window.localStorage.getItem(BROWSER_CLIENT_ID_KEY);
    return id !== null && BROWSER_CLIENT_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** This browser's id, made on first use; null when storage is blocked. */
export function getBrowserClientId(): string | null {
  const existing = peekBrowserClientId();
  if (existing) return existing;
  if (typeof window === "undefined") return null;
  const fresh = `b_${nanoid(12)}`;
  try {
    window.localStorage.setItem(BROWSER_CLIENT_ID_KEY, fresh);
  } catch {
    return null;
  }
  return fresh;
}
