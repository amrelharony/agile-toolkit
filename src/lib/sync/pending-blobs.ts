/**
 * Browser-wide record of tool-store keys with an edit waiting to be pushed,
 * and in which tab.
 *
 * BUG-S14: a pull or realtime row is never applied over edits not pushed
 * yet. A tab knows its own (the blob adapter's `dirty` flag). But a store
 * that follows this browser's other tabs (createPersistedStore,
 * follow-other-tabs.ts) also takes whatever another tab saves under its key.
 * So a tab with nothing pending that applied another device's row saved
 * that row over the newer edit another tab was about to push; that tab took
 * the copy, and its push then found nothing new to send. The edit was gone
 * from the page, storage and the account.
 *
 * With the key recorded here, this browser's other tabs leave such rows
 * alone until the push lands, as the editing tab does (blob-adapter.ts,
 * `thisBrowser`); the push then reaches them as a row from this browser.
 *
 * An entry is stamped when the edit is made and at each push try, and
 * counts for PENDING_FOR_MS after that, so a tab closed before its push
 * went out can't hold the key for good. Under `agile-toolkit:sync:`, so a
 * backup leaves it out and "Clear data" removes it.
 */

import { nanoid } from "nanoid";

export const PENDING_BLOBS_KEY = "agile-toolkit:sync:pending-blobs";

/** How long an entry counts after its stamp: three of the engine's 5 s push retries. */
export const PENDING_FOR_MS = 15_000;

/** This tab: each page has its own copy of this module. */
const THIS_TAB = nanoid(10);

/** store key → tab → when that tab last stamped it (ms). */
type Entries = Record<string, Record<string, number>>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function live(at: number, now: number): boolean {
  // Either way: a clock set back mustn't keep an entry for longer.
  return Math.abs(now - at) < PENDING_FOR_MS;
}

/** The record, without entries past their time (or keys left with none). */
function read(now: number): Entries {
  let parsed: unknown;
  try {
    const raw = window.localStorage.getItem(PENDING_BLOBS_KEY);
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
  const entries: Entries = {};
  if (!isPlainObject(parsed)) return entries;
  for (const [storeKey, tabs] of Object.entries(parsed)) {
    if (storeKey === "__proto__" || !isPlainObject(tabs)) continue;
    const kept: Record<string, number> = {};
    for (const [tab, at] of Object.entries(tabs)) {
      if (tab !== "__proto__" && typeof at === "number" && live(at, now)) kept[tab] = at;
    }
    if (Object.keys(kept).length > 0) entries[storeKey] = kept;
  }
  return entries;
}

function write(entries: Entries): void {
  try {
    if (Object.keys(entries).length === 0) window.localStorage.removeItem(PENDING_BLOBS_KEY);
    else window.localStorage.setItem(PENDING_BLOBS_KEY, JSON.stringify(entries));
  } catch {
    /* storage blocked: the other tabs can't read this store's saves either */
  }
}

/** This tab holds an edit to `storeKey` not pushed yet (stamped now). */
export function markBlobPending(storeKey: string): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const entries = read(now);
  entries[storeKey] = { ...entries[storeKey], [THIS_TAB]: now };
  write(entries);
}

/** This tab has nothing left to push for `storeKey`. */
export function clearBlobPending(storeKey: string): void {
  if (typeof window === "undefined") return;
  const entries = read(Date.now());
  const tabs = entries[storeKey];
  if (!tabs || !Object.prototype.hasOwnProperty.call(tabs, THIS_TAB)) return;
  delete tabs[THIS_TAB];
  if (Object.keys(tabs).length === 0) delete entries[storeKey];
  write(entries);
}

/** Another tab of this browser holds an edit to `storeKey` not pushed yet. */
export function isBlobPendingInAnotherTab(storeKey: string): boolean {
  if (typeof window === "undefined") return false;
  const tabs = read(Date.now())[storeKey];
  return tabs !== undefined && Object.keys(tabs).some((tab) => tab !== THIS_TAB);
}
