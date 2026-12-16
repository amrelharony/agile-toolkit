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
 * An entry counts for PENDING_FOR_MS after its stamp. It is stamped when the
 * edit is made, at each push try, and every RENEW_EVERY_MS while the tab's
 * push is under way (waiting on its timer or on the wire), so a push slow to
 * land keeps the hold. Nothing renews it while the tab's sync is stopped or
 * paused, as no push is under way then: such a tab can't hold the key for
 * good. A page going away (closed, reloaded, or into the back/forward cache)
 * removes its entries at `pagehide`, so the tabs left take the next row from
 * another device as usual; a page back from that cache stamps them again at
 * `pageshow`. Under `agile-toolkit:sync:`, so a backup leaves it out and
 * "Clear data" removes it.
 */

import { nanoid } from "nanoid";

export const PENDING_BLOBS_KEY = "agile-toolkit:sync:pending-blobs";

/** How long an entry counts after its stamp: three of the engine's 5 s push retries. */
export const PENDING_FOR_MS = 15_000;

/** How often this tab stamps its entries again while their pushes are under way. */
export const RENEW_EVERY_MS = 5_000;

/** This tab: each page has its own copy of this module. */
const THIS_TAB = nanoid(10);

/** store key → tab → when that tab last stamped it (ms). */
type Entries = Record<string, Record<string, number>>;

/** This tab's keys with an edit not pushed yet → whether its push is under way. */
const mine = new Map<string, () => boolean>();

/** The one timer renewing this tab's entries, while any push is under way. */
let renewal: ReturnType<typeof setInterval> | null = null;

/** Whether this page listens for `pagehide` and `pageshow` yet. */
let listening = false;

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

/** This tab's entries for `storeKeys`, stamped now. */
function stamp(storeKeys: string[]): void {
  const now = Date.now();
  const entries = read(now);
  for (const storeKey of storeKeys) entries[storeKey] = { ...entries[storeKey], [THIS_TAB]: now };
  write(entries);
}

/** This tab's entries for `storeKeys` (all of them if omitted), removed. */
function unstamp(storeKeys?: string[]): void {
  const entries = read(Date.now());
  let changed = false;
  for (const storeKey of storeKeys ?? Object.keys(entries)) {
    const tabs = entries[storeKey];
    if (!tabs || !Object.prototype.hasOwnProperty.call(tabs, THIS_TAB)) continue;
    delete tabs[THIS_TAB];
    if (Object.keys(tabs).length === 0) delete entries[storeKey];
    changed = true;
  }
  if (changed) write(entries);
}

/** Stamp again the keys whose push is under way; with none, stop until the next mark. */
function renew(): void {
  const sending = Array.from(mine.keys()).filter((storeKey) => mine.get(storeKey)?.());
  if (sending.length === 0) {
    stopRenewal();
    return;
  }
  stamp(sending);
  startRenewal();
}

function startRenewal(): void {
  if (renewal === null) renewal = setInterval(renew, RENEW_EVERY_MS);
}

function stopRenewal(): void {
  if (renewal !== null) clearInterval(renewal);
  renewal = null;
}

/**
 * Closed, reloaded or into the back/forward cache: no answer to a push will
 * be handled here now. Left in place, the entries held the key for up to
 * PENDING_FOR_MS more, and a tab left behind skipped a row another device
 * wrote meanwhile and never fetched it again until its next pull.
 */
function onPageHide(): void {
  stopRenewal();
  unstamp();
}

/** Back from the back/forward cache, with the same edits still to send. */
function onPageShow(event: PageTransitionEvent): void {
  if (event.persisted) renew();
}

/**
 * This tab holds an edit to `storeKey` not pushed yet (stamped now).
 * `sending` tells whether its push is still under way: the entry is stamped
 * again while it is.
 */
export function markBlobPending(storeKey: string, sending: () => boolean): void {
  if (typeof window === "undefined") return;
  mine.set(storeKey, sending);
  stamp([storeKey]);
  startRenewal();
  if (!listening) {
    listening = true;
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
  }
}

/** This tab has nothing left to push for `storeKey`. */
export function clearBlobPending(storeKey: string): void {
  if (typeof window === "undefined") return;
  mine.delete(storeKey);
  if (mine.size === 0) stopRenewal();
  unstamp([storeKey]);
}

/** Another tab of this browser holds an edit to `storeKey` not pushed yet. */
export function isBlobPendingInAnotherTab(storeKey: string): boolean {
  if (typeof window === "undefined") return false;
  const tabs = read(Date.now())[storeKey];
  return tabs !== undefined && Object.keys(tabs).some((tab) => tab !== THIS_TAB);
}
