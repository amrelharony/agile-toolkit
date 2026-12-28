"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { syncEngine, type SyncAdapter } from "./engine";
import { compareIso, getBrowserClientId, peekBrowserClientId } from "./lww";
import { mergeChanges, sameJson } from "./merge-changes";
import { isRefusal } from "./refused";
import { clearRestoredBlob, isRestoredBlob } from "./restored-blobs";
import {
  clearUnsyncedBlob,
  isUnsentBlob,
  isUnsyncedBlob,
  markBlobReconciled,
  mergeBlobPayloads,
  needsBlobReconcile,
  recordUnsentBlob,
  recordUnsyncedBlob,
  unsentNote,
} from "./unsynced-blobs";
import { clearBlobPending, isBlobPendingInAnotherTab, markBlobPending } from "./pending-blobs";
import { storableJson } from "@/lib/utils/well-formed";

/**
 * Per-blob sync adapter. One adapter instance per registered store key.
 *
 * The store is identified by `storeKey` (e.g. "agile-toolkit:retro-board").
 * The adapter owns:
 *   - `getSnapshot()` — read the current state as JSON-serialisable payload
 *   - `setSnapshot(next)` — write a remote-sourced snapshot into the store
 *
 * Local mutations call `markDirty()` to schedule a push.
 *
 * LWW: each pull/push carries `updated_at` (Postgres-stamped on the
 * server). On realtime receipt, the adapter compares against its
 * last-known-server timestamp and skips the apply if the local update
 * is fresher.
 *
 * Edits made while the engine is NOT running (signed out, a visitor, the
 * owner's merge decision pending) are also written to a durable record
 * (unsynced-blobs.ts): the in-memory `dirty` flag doesn't survive a page
 * load. A recorded key is reconciled on its first pull/push of the page
 * session — the cloud row is fetched, merged with the local copy and the
 * result pushed — instead of "remote wins" (a fresh load) or "local wins" (a
 * still-dirty tab), either of which loses one side's rows. A store that
 * follows this browser's tabs, in step, with nothing stored under its key
 * has no edits of its own left to merge: it takes the account's row as it
 * is (if any) and the record is cleared without a push.
 *
 * A key whose push the account refuses (refused.ts) goes on that record too:
 * its edits are in this browser alone, as those made while sync was off are.
 * One whose push didn't get through (no connection), or was still to go out
 * as the page was left, is tried again while the page is open. For a store
 * that follows this browser's tabs it also goes on a list of its own: if the
 * page closes first, the next load that reaches the account sends the edits,
 * merged with the row when another device has saved the key since.
 *
 * Two devices open at once can both have changes: a phone out of reach, or an
 * edit made here in the second before another device's arrives. A row is one
 * whole tool, so sending this page's put it over the other device's changes,
 * and that device then took it: they were gone from both. So a push goes only
 * over the row this page last knew (`write`). When the account holds another,
 * or the page may have missed one (`behind`), it is read first and the two
 * sides' changes are put together from the copy they both started from
 * (merge-changes.ts). Where both changed the same thing, the later edit
 * counts (`theirsIsLater`).
 */

/** The database's own limit on a `user_state` payload (0005_user_state.sql). */
export const BLOB_PAYLOAD_MAX_BYTES = 1024 * 1024;

/** Another device's row counts as later than an edit here when it is by more than this. */
const LATER_BY_MS = 5_000;
/** How far apart this device's clock and the server's may be before the times say nothing. */
const CLOCKS_APART_MS = 10 * 60_000;
/** Other devices saving at the same moment: this many tries, then the engine's own retry. */
const MAX_WRITES = 4;
/** Postgres: a row with this key is there already. */
const ROW_EXISTS = "23505";

interface BlobAdapterOptions {
  /** Stable key used as the primary-key fragment in user_state. */
  storeKey: string;
  /** Read the current in-memory state, prepared for JSON serialisation. */
  getSnapshot: () => unknown;
  /** Apply a remote snapshot to the in-memory state. The adapter caller
   *  must NOT trigger its own change-listener feedback while inside this
   *  function — use a flag in the caller's subscriber to ignore. */
  setSnapshot: (next: unknown) => void;
  /** Push debounce (ms). Default 1000. */
  pushIntervalMs?: number;
  /**
   * For a store that follows this browser's other tabs through localStorage
   * (createPersistedStore, follow-other-tabs.ts). Its rows go out under this
   * browser's id, not the tab's (lww.ts getBrowserClientId). A row pushed
   * from this browser was saved to localStorage first, so when it comes back
   * (to any tab, by realtime or a pull), localStorage holds it or something
   * newer: the tab reads that copy (`readStored`) instead of applying the
   * row. Applying it put the older copy back into localStorage, and the tab
   * with a newer, unpushed edit took it from there and lost the edit.
   *
   * `inStep()` is false when the store's last save didn't reach
   * localStorage (quota): its rows then go out under the tab's id, and rows
   * are applied as before. `readStored()` is false when nothing is stored
   * under the key (removed since): the row is applied as any other.
   *
   * `stored()` is false when nothing is stored under the key: it was removed
   * (Clear data or a restore; another tab's store also went back to its
   * starting state) or never written in this page. In step, either way this
   * browser has nothing of its own to send: a push would put the starting
   * state over the account's row on every device, so none goes out, and a
   * record of edits made while sync was off (unsynced-blobs.ts) describes
   * edits that are gone, so it is cleared; its first sync takes the
   * account's row as it is instead of merging the starting state into it.
   *
   * Another device's row is left alone while another tab of this browser
   * has an edit to the key not pushed yet (pending-blobs.ts), as it is in
   * the tab itself (BUG-S14): applied here, it was saved over that edit in
   * localStorage, the tab took the copy, and its push found nothing to send.
   */
  thisBrowser?: { inStep: () => boolean; readStored: () => boolean; stored: () => boolean };
}

/** `value` as the account would hand it back: no functions, no undefined. */
function asJson(value: unknown): unknown {
  const json = JSON.stringify(value);
  return json === undefined ? undefined : JSON.parse(json);
}

class BlobSyncAdapter implements SyncAdapter {
  readonly id: string;
  readonly realtimeTable = "user_state" as const;
  readonly pushIntervalMs: number;

  private getSnapshot: BlobAdapterOptions["getSnapshot"];
  private setSnapshot: BlobAdapterOptions["setSnapshot"];
  private thisBrowser: BlobAdapterOptions["thisBrowser"];

  /** Backs `dirty`. */
  private unsent = false;
  private lastPushedUpdatedAt: string | null = null;
  private lastPushedPayloadJson: string | null = null;
  private suppressLocalChange = false;
  /** Mutex against overlapping pushes. See entity-adapter for the
   *  failure-mode write-up. (BUG-S1) */
  private pushInFlight = false;
  private pendingFlushAfter = false;
  /** A push from this page never got through (unsynced-blobs.ts recordUnsentBlob). */
  private unsentFromHere = false;
  /** JSON of the copy this page and the account last had in common; null when there is none. */
  private common: string | null = null;
  /**
   * The same before the account's row has been read: what the page held, with
   * no edits of its own, as its first pull went out. It is the copy this
   * browser last took or sent.
   */
  private firstCopy: { value: unknown } | null = null;
  /** The account may hold another device's row this page hasn't taken: read it before sending. */
  private behind = true;
  /** DATA-06: bumped by every local change, so a request can tell whether
   *  the store changed while it was in flight. */
  private rev = 0;
  /** When this page's last edit was made (this device's clock); null while it has made none. */
  private editedAt: number | null = null;

  constructor(opts: BlobAdapterOptions) {
    this.id = `blob:${opts.storeKey}`;
    this.getSnapshot = opts.getSnapshot;
    this.setSnapshot = opts.setSnapshot;
    this.thisBrowser = opts.thisBrowser;
    this.pushIntervalMs = opts.pushIntervalMs ?? 1000;
  }

  get storeKey(): string {
    return this.id.slice("blob:".length);
  }

  /**
   * Local edits not pushed yet. For a store that follows this browser's
   * tabs, also kept in the browser-wide record (pending-blobs.ts) for the
   * other tabs, whichever way it changes: an edit, a push that landed or
   * was dropped, a row applied, a reset.
   */
  private get dirty(): boolean {
    return this.unsent;
  }

  private set dirty(next: boolean) {
    this.unsent = next;
    if (!this.thisBrowser) return;
    if (next) markBlobPending(this.storeKey, this.sending);
    else clearBlobPending(this.storeKey);
  }

  /**
   * This tab's push of the key is under way: on the wire, or waiting on the
   * engine's timer (its debounce or a retry). The browser-wide record is
   * stamped again while it is. Never while sync is stopped or paused: the
   * engine clears its timers then, and starts no push.
   */
  private readonly sending = (): boolean =>
    this.pushInFlight || syncEngine.isPushScheduled(this.id);

  /** `before` reads the store as it was until this edit. */
  markDirty(before?: () => unknown): void {
    if (this.suppressLocalChange) return;
    const hadEdits = this.dirty;
    this.dirty = true;
    this.rev++;
    this.editedAt = Date.now();
    // Nothing will push this edit now, and `dirty` dies with the page:
    // record it so the next sync session merges it instead of losing it.
    if (!syncEngine.isRunning()) {
      recordUnsyncedBlob(this.storeKey, () => {
        // With an edit still to be sent in it, from here or another tab, or a
        // restore's rows, the copy from before is none the account knows.
        const known = !hadEdits && !this.unsentInAnotherTab() && !isRestoredBlob(this.storeKey);
        return (known && JSON.stringify(before?.())) || null;
      });
    }
    syncEngine.scheduleFlush(this.id);
  }

  hasPendingWrites(): boolean {
    return this.dirty;
  }

  /** See `thisBrowser`: the next load finds these edits ahead of the account's row, and sends them. */
  noteLeaving(): void {
    // On the other record, they are merged with it at the next load anyway.
    // While the page still has the account's row to read, no send is under way.
    if (!needsBlobReconcile(this.storeKey)) this.noteUnsent(!this.behind);
  }

  async pull(supabase: SupabaseClient, userId: string): Promise<void> {
    // Edited while sync was off: merge with the cloud row (whatever the
    // in-memory dirty flag says — a visitor's tab can still hold it).
    if (needsBlobReconcile(this.storeKey)) {
      await this.reconcile(supabase, userId);
      // On a later pull (the connection is back, say) nothing else sends it.
      if (this.dirty) syncEngine.scheduleFlush(this.id);
      return;
    }
    // Whether another tab holds an edit as the request goes out (see below).
    const heldBefore = this.unsentInAnotherTab();
    // BUG-S14: never apply a pull over unpushed local edits. The timestamp
    // guard below only protects edits that were already PUSHED — a dirty
    // in-debounce edit has no timestamp yet, so any remote row newer than
    // our last push would overwrite it mid-typing, and applyRemote's
    // `dirty = false` then dropped the edit from sync permanently. Keep
    // local; the pending flush pushes it and the server resolves by
    // timestamp (same policy as the entity adapter's unpushed-edit guard).
    // Another device may have saved meanwhile, though (the phone comes back
    // in reach): its changes and these go together before anything is sent.
    if (this.dirty) {
      this.behind = true;
      if (!this.pushInFlight) await this.catchUp(supabase, userId);
      return;
    }
    if (
      // With another tab's unsent edit in it, it is no copy the account knows.
      !heldBefore &&
      this.common === null &&
      this.lastPushedUpdatedAt === null &&
      !isRestoredBlob(this.storeKey) &&
      !isUnsentBlob(this.storeKey)
    ) {
      this.firstCopy = { value: this.getSnapshot() };
    }
    const startRev = this.rev;
    const over = this.lastPushedUpdatedAt;
    const data = await this.read(supabase, userId);
    if (!data) {
      // Nothing remote yet: keep local. A value an owner's restore wrote
      // here without sending (restored-blobs.ts) is the account's now, so
      // it goes up; anything else is a local default and stays put.
      // Asked before this page's own first push got there: an older answer.
      if (this.lastPushedUpdatedAt !== over) return;
      this.noRow();
      if (isRestoredBlob(this.storeKey) || (!heldBefore && this.leftUnsent())) this.sendAgain();
      return;
    }
    // The account has its own row for a restored key now: it wins as usual.
    clearRestoredBlob(this.storeKey);
    // DATA-06: the dirty check above ran BEFORE the request. An edit made
    // while it was in flight (the first pull on page load or on a tool's
    // mount, a focus pull) was overwritten by the response, and
    // applyRemote's `dirty = false` meant it was never pushed either. Keep
    // local; the pending flush pushes it, with the row's changes beside it.
    if (this.dirty || this.pushInFlight || this.rev !== startRev) {
      if (this.dirty && !this.pushInFlight) this.takeBeside(data);
      return;
    }
    const unsent = !heldBefore && this.leftUnsent();
    // Skip apply if our locally-tracked update timestamp is newer than the
    // remote one (the local edit hasn't been pushed yet and would be
    // overwritten by a stale pull).
    if (
      this.lastPushedUpdatedAt &&
      compareIso(this.lastPushedUpdatedAt, data.updated_at as string) >= 0
    ) {
      this.behind = false;
      if (unsent) this.sendAgain();
      return;
    }
    if (this.tookBrowserCopy(data)) {
      this.behind = false;
      if (unsent) this.sendAgain();
      return;
    }
    // Another tab held an edit when the request went out, or holds one now.
    // Its push may have landed in between and lifted the hold: the row read
    // before that is older all the same (as an edit in this tab made while
    // the request is out, DATA-06).
    if (heldBefore || this.unsentInAnotherTab()) return;
    if (unsent) {
      this.mergeLeftUnsent(data);
      return;
    }
    this.applyRemote(data.payload, data.updated_at as string);
  }

  async push(supabase: SupabaseClient, userId: string): Promise<void> {
    if (!this.dirty) return;
    // Still to go out (a retry, say): stamp the browser-wide record again.
    if (this.thisBrowser) markBlobPending(this.storeKey, this.sending);
    // Nothing stored under the key (see `thisBrowser`): nothing of this
    // browser's is left to send, or to merge at a later load.
    if (this.thisBrowser?.inStep() && !this.thisBrowser.stored()) {
      this.dirty = false;
      clearUnsyncedBlob(this.storeKey);
      return;
    }
    // BUG-S1: serialise pushes.
    if (this.pushInFlight) {
      this.pendingFlushAfter = true;
      return;
    }
    this.pushInFlight = true;
    let sent: boolean;
    try {
      sent = await this.send(supabase, userId);
    } finally {
      this.pushInFlight = false;
      if (this.pendingFlushAfter) {
        this.pendingFlushAfter = false;
        syncEngine.scheduleFlush(this.id);
      }
    }
    // Another device's row came in while ours was on the wire.
    if (sent && this.behind && !this.dirty) await this.pull(supabase, userId);
  }

  /**
   * The push itself: once more for every row another device saves in between.
   * False when there was nothing left to send.
   */
  private async send(supabase: SupabaseClient, userId: string): Promise<boolean> {
    for (let writes = 0; writes < MAX_WRITES; writes++) {
      // Never push a key edited while sync was off, or one a closed page
      // left unsent, over the cloud row unmerged (normally its first pull
      // already reconciled it; this covers a pull that failed or hasn't run,
      // and one skipped because the tool was edited again before it landed).
      if (needsBlobReconcile(this.storeKey) || this.owesMerge()) {
        await this.reconcile(supabase, userId);
      } else if (this.behind) {
        // Read first, so the page may close before the edits go out: the
        // next load then sends them.
        this.noteUnsent();
        await this.catchUp(supabase, userId, true);
      }
      if (!this.dirty) return false;
      const payload = this.getSnapshot();
      const sentRev = this.rev;
      const payloadJson = JSON.stringify(payload);
      // Skip the network round-trip if nothing actually changed since the
      // last push (the dirty flag is a hint, not a guarantee).
      if (this.lastPushedPayloadJson === payloadJson) {
        this.dirty = false;
        clearUnsyncedBlob(this.storeKey);
        clearRestoredBlob(this.storeKey);
        return false;
      }
      // Left now, the page can't tell whether this got there.
      if (isUnsentBlob(this.storeKey)) this.noteUnsent(true);
      const savedAt = await this.write(supabase, userId, payload, payloadJson);
      if (savedAt === null) {
        this.behind = true;
        continue;
      }
      this.lastPushedUpdatedAt = savedAt;
      // Record the JSON we ACTUALLY sent (captured before await), not
      // whatever the snapshot looks like at response time.
      this.lastPushedPayloadJson = payloadJson;
      this.common = payloadJson;
      // DATA-06: an edit made while the write was in flight isn't in what
      // we sent. Clearing `dirty` here anyway marked it saved: its own
      // debounce (or the pendingFlushAfter follow-up) then found nothing to
      // push, and the next reload pulled the older cloud row over it. Stay
      // dirty so that flush sends it; the unsynced record stays too.
      if (this.rev === sentRev) {
        this.dirty = false;
        clearUnsyncedBlob(this.storeKey);
      }
      clearRestoredBlob(this.storeKey);
      return true;
    }
    throw new Error(`[sync] ${this.storeKey}: other devices keep saving it`);
  }

  /**
   * Write the row over the one this page last knew, or as the first. The new
   * row's timestamp; null when the account holds another row by now: nothing
   * was written.
   */
  private async write(
    supabase: SupabaseClient,
    userId: string,
    payload: unknown,
    payloadJson: string
  ): Promise<string | null> {
    const table = supabase.from("user_state");
    const over = this.lastPushedUpdatedAt;
    const row = {
      payload: storableJson(payload, payloadJson),
      client_id: this.pushClientId(),
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await (
      over === null
        ? table.insert({ user_id: userId, store_key: this.storeKey, ...row })
        : table
            .update(row)
            .eq("user_id", userId)
            .eq("store_key", this.storeKey)
            .eq("updated_at", over)
    ).select("updated_at");
    if (error) {
      if (over === null && error.code === ROW_EXISTS) return null;
      // Refused for good, and `dirty` dies with the page: the next load
      // took another device's row over this work. On the record, that load
      // merges the two instead. Not this page, which has the row already.
      if (isRefusal(error)) {
        recordUnsyncedBlob(this.storeKey);
        markBlobReconciled(this.storeKey);
      } else {
        this.noteUnsent();
        // Out of reach, other devices' rows went by unseen.
        this.behind = true;
      }
      throw error;
    }
    return (data?.[0]?.updated_at as string | undefined) ?? null;
  }

  onRemote(row: Record<string, unknown>, eventType: "INSERT" | "UPDATE" | "DELETE"): void {
    if (row.store_key !== this.storeKey) return;
    // Signed-out edits not merged yet: applying the row would overwrite
    // them. The reconcile pull fetches the latest row anyway.
    if (needsBlobReconcile(this.storeKey)) return;
    // For real DELETEs the row's client_id was set by whoever last
    // upserted, not by whoever issued the DELETE, so echo suppression
    // is unreliable. Apply the clear unconditionally — the local default
    // will repopulate naturally on next user edit.
    if (eventType === "DELETE") {
      // BUG-S15: reset the LWW trackers instead of stamping a CLIENT
      // timestamp into a field that is otherwise only compared against
      // server-stamped timestamptz values — a fast local clock silently
      // dropped every remote update for this key until the skew elapsed.
      // With the trackers null, the next pull/push re-establishes
      // server-stamped state.
      this.suppressLocalChange = true;
      try {
        this.setSnapshot(undefined);
      } finally {
        this.suppressLocalChange = false;
      }
      this.noRow();
      this.firstCopy = null;
      this.dirty = false;
      return;
    }
    if (row.payload === undefined) {
      this.readCutRow(row);
      return;
    }
    // A row this browser pushed: localStorage already holds it, or newer.
    if (this.tookBrowserCopy(row)) return;
    // Echo suppression: ignore rows we wrote ourselves.
    if (row.client_id === syncEngine.getClientId()) {
      // Still update our local LWW tracker so subsequent pulls don't
      // try to re-apply this row.
      this.tookOwnRow(row);
      return;
    }
    const updatedAt = row.updated_at as string | undefined;
    if (!updatedAt) return;
    if (this.lastPushedUpdatedAt && compareIso(this.lastPushedUpdatedAt, updatedAt) >= 0) {
      return;
    }
    // BUG-S14 (cont.): same unpushed-edit guard as pull() — a realtime row
    // arriving mid-debounce must not clobber the user's in-flight edit.
    // Nor another tab's, held for this browser's tabs (see `thisBrowser`).
    // The push that is due reads the row and takes its changes in.
    if (this.dirty || this.unsentInAnotherTab()) {
      this.behind = true;
      return;
    }
    // Nor over edits a closed page never got through: they go beside it.
    if (this.leftUnsent()) {
      if (this.isBeforeNoted(row)) this.behind = true;
      else this.mergeLeftUnsent(row);
    } else this.applyRemote(row.payload, updatedAt);
  }

  /**
   * Realtime leaves the big fields out of a change over its size limit (1 MB,
   * with the row from before it): the account has a newer row, and all that is
   * told of it is when it was saved. Applied, it emptied the tool here; noted
   * as the row last known, the next push went over changes nobody here had
   * seen. So it is read.
   */
  private readCutRow(row: Record<string, unknown>): void {
    const updatedAt = row.updated_at;
    if (typeof updatedAt !== "string") return;
    if (this.lastPushedUpdatedAt && compareIso(this.lastPushedUpdatedAt, updatedAt) >= 0) return;
    // Our own on its way: the answer to the push tells of it.
    const ours = row.client_id === syncEngine.getClientId() || this.isFromThisBrowser(row);
    if (this.pushInFlight && ours) return;
    this.behind = true;
    // With edits here, the push that is due reads the row.
    if (!this.dirty && !this.unsentInAnotherTab()) syncEngine.pullNow(this.id);
  }

  /** Clear all cross-session LWW state. Called by the engine on stop() so
   *  a different user signing in on the same tab can't inherit the previous
   *  user's timestamps (which would suppress the new user's initial pull)
   *  or payload snapshot. (BUG-S13) */
  resetSyncState(): void {
    this.noRow();
    this.firstCopy = null;
    this.behind = true;
    this.editedAt = null;
    this.dirty = false;
    this.pendingFlushAfter = false;
  }

  /**
   * First sync of a key edited while sync was off: fetch the cloud row and
   * leave the store holding both sides' changes (`mergeWith`), dirty so the
   * next flush pushes them (the push then clears the record). When the cloud
   * already has everything local has, just take the cloud row. When nothing
   * is stored under the key (see `thisBrowser`), there is nothing local to
   * merge: take the cloud row as it is, if any, and clear the record. Edits
   * a closed page left unsent (owesMerge) go up as they are over a row this
   * browser pushed, as in pull().
   */
  private async reconcile(supabase: SupabaseClient, userId: string): Promise<void> {
    const syncWasOff = needsBlobReconcile(this.storeKey);
    const data = await this.read(supabase, userId);
    markBlobReconciled(this.storeKey);
    if (!data) this.noRow();
    this.behind = false;
    // The edits the record describes are gone with the key. Merging the
    // store's starting state instead would put its settings (local scalars
    // win) over the account's row on every device.
    if (this.thisBrowser?.inStep() && !this.thisBrowser.stored()) {
      if (data) this.applyRemote(data.payload, data.updated_at as string);
      this.dirty = false;
      clearUnsyncedBlob(this.storeKey);
      return;
    }
    if (!data || (!syncWasOff && this.isFromThisBrowser(data))) {
      // Nothing in the cloud yet, or older than what is here: the local
      // value is the whole story.
      if (data) this.tookOwnRow(data);
      this.lastPushedPayloadJson = null;
      this.dirty = true;
      return;
    }
    this.mergeWith(data, this.notedBase(data), syncWasOff);
  }

  /**
   * The account's row. Read again when the answer is older than the row this
   * browser's note was made from: another tab took a newer one meanwhile.
   */
  private async read(
    supabase: SupabaseClient,
    userId: string
  ): Promise<Record<string, unknown> | null> {
    for (let again = false; ; again = true) {
      const { data, error } = await supabase
        .from("user_state")
        .select("payload, updated_at, client_id")
        .eq("user_id", userId)
        .eq("store_key", this.storeKey)
        .maybeSingle();
      if (error) throw error;
      if (!data || again || !this.isBeforeNoted(data)) return data;
    }
  }

  private isBeforeNoted(row: Record<string, unknown>): boolean {
    const noted = unsentNote(this.storeKey)?.row;
    return typeof noted === "string" && compareIso(noted, row.updated_at as string) > 0;
  }

  /**
   * JSON of the copy the edits on record were made to, for a merge with `row`;
   * null when it isn't known. Merged from a copy newer than the row, what only
   * that copy had would count as deleted by the other device. Another tab may
   * have made those edits, so what this browser holds is read with it.
   */
  private notedBase(row: Record<string, unknown>): string | null {
    if (!this.dirty && this.thisBrowser?.inStep()) this.thisBrowser.readStored();
    return this.isBeforeNoted(row) ? null : (unsentNote(this.storeKey)?.base ?? null);
  }

  /**
   * The page holds edits and the account may hold a row it hasn't taken: read
   * the row, and put its changes beside them. `sending`: this page has no push
   * of its own on the wire.
   */
  private async catchUp(supabase: SupabaseClient, userId: string, sending = false): Promise<void> {
    const over = this.lastPushedUpdatedAt;
    const data = await this.read(supabase, userId);
    // Cleared while the account was read, as in push().
    if (this.thisBrowser?.inStep() && !this.thisBrowser.stored()) {
      this.dirty = false;
      clearUnsyncedBlob(this.storeKey);
      return;
    }
    // A write over the row last known was refused, so what was read counts
    // whatever the times say. Not if a newer row was heard of meanwhile
    // (another tab's push): then the answer may be older than that one.
    const moved = this.lastPushedUpdatedAt !== over;
    if (sending && !moved) this.lastPushedUpdatedAt = null;
    if (data) this.takeBeside(data);
    else if (!moved) this.noRow();
  }

  /** The account's `row`, for a page that holds edits: another device's newer one is merged in. */
  private takeBeside(row: Record<string, unknown>): void {
    // Sent meanwhile: the next pull takes the row, if it is still the newer.
    if (!this.dirty) return;
    this.behind = false;
    const updatedAt = row.updated_at as string;
    if (this.lastPushedUpdatedAt && compareIso(this.lastPushedUpdatedAt, updatedAt) >= 0) return;
    if (this.tookBrowserCopy(row)) return;
    // Sent from here, and the answer never came.
    if (row.client_id === syncEngine.getClientId()) {
      this.tookOwnRow(row);
      return;
    }
    this.mergeWith(row, this.startedFrom() ?? this.notedBase(row));
  }

  /** JSON of the copy this page's edits were made to; null when it isn't known. */
  private startedFrom(): string | null {
    if (this.common !== null) return this.common;
    return (this.firstCopy && JSON.stringify(this.firstCopy.value)) ?? null;
  }

  /** The edits of a closed page (`leftUnsent`) and another device's row, put together and sent. */
  private mergeLeftUnsent(row: Record<string, unknown>): void {
    this.mergeWith(row, this.notedBase(row));
    if (this.dirty) syncEngine.scheduleFlush(this.id);
  }

  /** The edits here are in this browser alone, for now (see `thisBrowser`). */
  private noteUnsent(maybeSent = false): void {
    // Not once they are cleared (see `thisBrowser`): nothing is left to send.
    if (!this.thisBrowser?.inStep() || !this.thisBrowser.stored()) return;
    const at = this.editedAt ?? unsentNote(this.storeKey)?.at ?? Date.now();
    const row = this.common === null ? null : this.lastPushedUpdatedAt;
    recordUnsentBlob(this.storeKey, { at, maybeSent, base: this.startedFrom(), row });
    this.unsentFromHere = true;
  }

  /**
   * Where both devices changed the same thing, whether the row's counts: it
   * was saved after the last edit here. Not by a moment only, as whoever is
   * typing here goes on. A page left with its push on its way can't tell
   * whether that landed. If it did, the row was made from it: that counts
   * unless the row is clearly the older one.
   */
  private theirsIsLater(updatedAt: string): boolean {
    const note = unsentNote(this.storeKey);
    const at = this.editedAt ?? note?.at;
    if (at === undefined) return false;
    const maybeMadeFromIt = this.editedAt === null && note?.maybeSent;
    return Date.parse(updatedAt) > at + (maybeMadeFromIt ? -CLOCKS_APART_MS : LATER_BY_MS);
  }

  /**
   * The edits here and the account's `row`, from the JSON of the copy both
   * started from. `syncWasOff`: they were made then, and their note says when
   * the first was, not the last, so only this page's own have a time.
   */
  private mergeWith(
    row: Record<string, unknown>,
    baseJson: string | null,
    syncWasOff = false
  ): void {
    const base: unknown = baseJson === null ? undefined : JSON.parse(baseJson);
    const merge = (first: unknown, second: unknown) =>
      base === undefined ? mergeBlobPayloads(first, second) : mergeChanges(base, first, second);
    const here = asJson(this.getSnapshot());
    const timed = !syncWasOff || (base !== undefined && this.editedAt !== null);
    const theirsFirst = timed && this.theirsIsLater(row.updated_at as string);
    this.keepMerged(theirsFirst ? merge(row.payload, here) : merge(here, row.payload), row);
  }

  /**
   * Leave the store holding `merged`, its own edits with the account's `row`,
   * dirty so the next flush sends it; just the row when that has them all.
   */
  private keepMerged(merged: unknown, row: Record<string, unknown>): void {
    const updatedAt = row.updated_at as string;
    if (sameJson(merged, row.payload)) {
      this.applyRemote(row.payload, updatedAt);
      clearUnsyncedBlob(this.storeKey);
      return;
    }
    if (JSON.stringify(merged) !== JSON.stringify(this.getSnapshot())) {
      this.suppressLocalChange = true;
      try {
        this.setSnapshot(merged);
      } finally {
        this.suppressLocalChange = false;
      }
    }
    // Server timestamp of the row we merged with, for realtime LWW; the
    // payload marker stays null so the push isn't skipped as a no-op.
    this.lastPushedUpdatedAt = updatedAt;
    this.lastPushedPayloadJson = null;
    this.common = JSON.stringify(row.payload);
    this.behind = false;
    this.dirty = true;
    // From here on the edits are made to that row.
    if (isUnsentBlob(this.storeKey) || isUnsyncedBlob(this.storeKey)) this.noteUnsent();
  }

  /**
   * A closed page's push of the key never got through (see `thisBrowser`: the
   * edits are in localStorage), and no open tab is trying it.
   */
  private leftUnsent(): boolean {
    if (!isUnsentBlob(this.storeKey) || this.unsentInAnotherTab()) return false;
    // The edits are gone with the key, as in push().
    if (this.thisBrowser?.inStep() && !this.thisBrowser.stored()) {
      clearUnsyncedBlob(this.storeKey);
      return false;
    }
    return true;
  }

  /**
   * Edits a closed page left unsent, in a page that has seen no row of the
   * key yet: a push now would go over whatever another device saved since.
   */
  private owesMerge(): boolean {
    return this.lastPushedUpdatedAt === null && !this.unsentFromHere && this.leftUnsent();
  }

  /** Send the store as it is: the account's row, if any, is older than its edits. */
  private sendAgain(): void {
    this.lastPushedPayloadJson = null;
    this.dirty = true;
    syncEngine.scheduleFlush(this.id);
  }

  /** The id a push goes out under: this browser's, see `thisBrowser`. */
  private pushClientId(): string {
    if (this.thisBrowser?.inStep()) {
      const id = getBrowserClientId();
      if (id) return id;
    }
    return syncEngine.getClientId();
  }

  /** A row this browser pushed, with its copy here in step (see `thisBrowser`). */
  private isFromThisBrowser(row: Record<string, unknown>): boolean {
    if (!this.thisBrowser?.inStep()) return false;
    const browserId = peekBrowserClientId();
    return browserId !== null && row.client_id === browserId;
  }

  /** The account has no row of the key: the next push is its first. */
  private noRow(): void {
    this.lastPushedUpdatedAt = null;
    this.lastPushedPayloadJson = null;
    this.common = null;
    this.behind = false;
  }

  /** A row sent from here: what the account holds now, for the next push to go over. */
  private tookOwnRow(row: Record<string, unknown>): void {
    const updatedAt = row.updated_at;
    if (typeof updatedAt !== "string") return;
    if (this.lastPushedUpdatedAt && compareIso(updatedAt, this.lastPushedUpdatedAt) <= 0) return;
    this.lastPushedUpdatedAt = updatedAt;
    this.lastPushedPayloadJson = JSON.stringify(row.payload);
    this.common = this.lastPushedPayloadJson;
  }

  /**
   * A row this browser pushed (see `thisBrowser`): read this browser's copy,
   * which is that row or newer, and note the row as the cloud's latest.
   * False when it isn't such a row, or nothing is stored to read: then it is
   * applied as any other.
   */
  private tookBrowserCopy(row: Record<string, unknown>): boolean {
    if (!this.isFromThisBrowser(row) || !this.thisBrowser?.readStored()) return false;
    // Perhaps from another tab: a push of the same is skipped from now on, a
    // push of anything else is not.
    this.tookOwnRow(row);
    return true;
  }

  /**
   * Another tab of this browser holds an edit to the key not pushed yet
   * (see `thisBrowser`). A row is left alone then, as in that tab, and the
   * trackers stay as they are: that tab's push reaches this one as a row
   * from this browser, and a row after it is applied as usual.
   */
  private unsentInAnotherTab(): boolean {
    return this.thisBrowser !== undefined && isBlobPendingInAnotherTab(this.storeKey);
  }

  private applyRemote(payload: unknown, updatedAt: string): void {
    this.suppressLocalChange = true;
    try {
      this.setSnapshot(payload);
    } finally {
      this.suppressLocalChange = false;
    }
    this.lastPushedUpdatedAt = updatedAt;
    this.lastPushedPayloadJson = JSON.stringify(payload);
    this.common = this.lastPushedPayloadJson;
    this.behind = false;
    this.dirty = false;
  }
}

export function makeBlobAdapter(opts: BlobAdapterOptions): BlobSyncAdapter {
  return new BlobSyncAdapter(opts);
}

export type { BlobSyncAdapter };
