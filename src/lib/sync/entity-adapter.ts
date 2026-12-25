"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { syncEngine, type SyncAdapter } from "./engine";
import { compareIso } from "./lww";
import { isRefusal } from "./refused";
import { jsonbBytes } from "@/lib/utils/json-bytes";
import { storableJson } from "@/lib/utils/well-formed";
import {
  baselineTime,
  cancelEntityBaselineWrite,
  hashEntityJson,
  isCleanCopy,
  loadEntityBaseline,
  sameEntityJson,
  saveEntityBaseline,
  writeEntityBaselineSoon,
  type EntityBaselineRow,
} from "./entity-baseline";

/**
 * Per-entity sync adapter. One instance per workspace collection
 * (sprints, stories, whiteboards, whiteboardObjects, etc.).
 *
 * Each entity must carry a string `id`. The adapter maintains a
 * last-pushed snapshot keyed by id and diffs against the current state
 * on every push to compute changed/added/deleted ids — only those rows
 * hit the network.
 *
 * Deletion is soft (`deleted: true` in user_entities) so other devices
 * that pull later can reconcile. The adapter itself filters out
 * `deleted=true` rows on pull.
 */

interface EntityAdapterOptions<T extends { id: string }> {
  /** "sprint", "story", "whiteboardObject", etc. Used as the `kind`
   *  column in user_entities. */
  kind: string;
  /** Read the current local array of entities. */
  getEntities: () => readonly T[];
  /** Replace the local array with the supplied entities. The adapter
   *  caller must suppress its own change-listener feedback inside. */
  setEntities: (next: T[]) => void;
  /** Push debounce (ms). Default 1000. Set higher (e.g. 2000) for
   *  high-churn kinds like whiteboardObjects. */
  pushIntervalMs?: number;
}

/** The database's own limits on a `user_entities` row (0005_user_state.sql). */
export const ENTITY_ID_MAX = 64;
export const ENTITY_PAYLOAD_MAX_BYTES = 512 * 1024;

const idFits = (id: string): boolean => id.length > 0 && id.length <= ENTITY_ID_MAX;

/** Whether the row breaks one of them: refused for what it is, whatever goes with it. */
function overLimits(id: string, payload: unknown): boolean {
  return !idFits(id) || jsonbBytes(JSON.stringify(payload)) > ENTITY_PAYLOAD_MAX_BYTES;
}

/** What became of the rows sent: the server's stamp on each it took, and the ids it refused by themselves. */
interface SentRows {
  sent: Array<{ entity_id: string; updated_at: string }>;
  refused: string[];
  /** The last of those refusals. */
  refusal: unknown;
}

/**
 * Upsert the rows. A request is one statement, so one entity over a limit had
 * them all refused, and nothing else in the collection reached the account
 * again. The others now go without it, then each one over a limit alone (a
 * database altered by hand may take it). Any other refusal is about the whole
 * kind, and is thrown.
 */
export async function upsertEntityRows<R extends { entity_id: string; payload: unknown }>(
  supabase: SupabaseClient,
  rows: R[]
): Promise<SentRows> {
  const { data, error } = await supabase
    .from("user_entities")
    .upsert(rows, { onConflict: "user_id,kind,entity_id" })
    .select("entity_id, updated_at");
  if (!error) return { sent: data ?? [], refused: [], refusal: null };
  if (!isRefusal(error)) throw error;
  const over = rows.filter((r) => overLimits(r.entity_id, r.payload));
  if (over.length === 0) throw error;
  if (rows.length === 1) return { sent: [], refused: [rows[0].entity_id], refusal: error };
  const others = rows.filter((r) => !over.includes(r));
  const all: SentRows = { sent: [], refused: [], refusal: error };
  for (const part of [others, ...over.map((r) => [r])]) {
    if (part.length === 0) continue;
    const { sent, refused, refusal } = await upsertEntityRows(supabase, part);
    all.sent.push(...sent);
    all.refused.push(...refused);
    all.refusal = refusal ?? all.refusal;
  }
  return all;
}

interface RemoteRow {
  entity_id: string;
  payload: unknown;
  updated_at: string;
  deleted: boolean;
  client_id: string;
}

class EntitySyncAdapter<T extends { id: string }> implements SyncAdapter {
  readonly id: string;
  readonly realtimeTable = "user_entities" as const;
  readonly pushIntervalMs: number;

  private getEntities: EntityAdapterOptions<T>["getEntities"];
  private setEntities: EntityAdapterOptions<T>["setEntities"];

  /** Last-pushed snapshot keyed by id. Used to diff on push. `hash` caches
   *  hashEntityJson(json) for the stored baseline. `json` may hold the keys
   *  in the server's order rather than the local copy's, so it is compared
   *  with sameEntityJson, never as a raw string. */
  private lastPushed = new Map<string, { json: string; updatedAt: string | null; hash?: string }>();
  /** DATA-05: the user whose baseline (entity-baseline.ts) this adapter
   *  reads and writes. Set by the first pull or push for that user. */
  private baselineUserId: string | null = null;
  /** DATA-05: the baseline a previous page stored, kept until a pull has
   *  rebuilt `lastPushed` from the server; null after that, or if none. */
  private storedBaseline: Map<string, EntityBaselineRow> | null = null;
  /** Tombstones we still need to push. */
  private pendingDeletes = new Set<string>();
  /** DATA-07: tombstones this tab has pushed, id -> the server's updated_at
   *  for it, until the entity is pushed live again. A pull leaves a local
   *  copy alone when the only thing against it is this tab's own tombstone:
   *  the copy was brought back after the push (an Undo clicked after the
   *  deletion was sent) and is uploaded again. */
  private tombstonedHere = new Map<string, string>();
  /** Entities the database refused by themselves, id -> the JSON it refused:
   *  not sent again until that changes, or the page loads again. */
  private refused = new Map<string, string>();
  /** The last such refusal, for the engine to report. */
  private refusal: unknown = null;
  /** Per-id last-known-server timestamp for LWW on realtime receipt. */
  private remoteUpdatedAt = new Map<string, string>();
  /** Snapshot of which ids existed locally at the time of the last
   *  markDirty. Captured eagerly so a pull that races a local delete
   *  doesn't lose the deletion intent. (BUG-S7)
   *
   *  DATA-07: it is also taken at registration (the store has loaded its
   *  cache by then), after every pull and after every realtime row this tab
   *  applies. It used to be taken only by a local change or a push, so the
   *  first delete after a page load found it empty and queued no tombstone;
   *  a pull inside the push debounce then dropped the id from `lastPushed`,
   *  nothing was sent, and the next pull brought the entity back. */
  private lastSeenLiveIds: Set<string>;

  private dirty = false;
  private suppressLocalChange = false;
  /** Mutex: true while a push() is awaiting its RPC. Overlapping pushes
   *  cause silent data loss via lastPushed regression. (BUG-S1) */
  private pushInFlight = false;
  /** Set when a markDirty arrives during an in-flight push. Triggers a
   *  re-schedule after the push settles. */
  private pendingFlushAfter = false;

  constructor(private readonly opts: EntityAdapterOptions<T>) {
    this.id = `entity:${opts.kind}`;
    this.getEntities = opts.getEntities;
    this.setEntities = opts.setEntities;
    this.pushIntervalMs = opts.pushIntervalMs ?? 1000;
    this.lastSeenLiveIds = new Set(opts.getEntities().map((e) => e.id));
  }

  get kind(): string {
    return this.opts.kind;
  }

  /** Called by the workspace subscriber whenever the registered slice
   *  may have changed. Cheap — sets a flag and schedules a flush.
   *
   *  Deletion detection is deferred to push() time. The previous
   *  implementation walked lastPushed + getEntities() on EVERY markDirty
   *  call (called per-frame during a canvas drag of 1k+ objects → O(n²)
   *  per second, pinning a CPU). The push loop already iterates all
   *  entities, so detecting deletes there is free. */
  markDirty(): void {
    if (this.suppressLocalChange) return;
    this.dirty = true;
    // BUG-S7: capture deletion intent eagerly. Compare the previous
    // live-id set with the current one — anything that disappeared has
    // its tombstone scheduled NOW, even if a pull later races and
    // re-adds the entity to the merged view. The push diff at fire
    // time previously computed deletes as `lastPushed - liveIds`, which
    // a pull would silently undo.
    const liveNow = new Set(this.getEntities().map((e) => e.id));
    this.lastSeenLiveIds.forEach((prev) => {
      if (!liveNow.has(prev)) this.pendingDeletes.add(prev);
    });
    // DATA-07: an id that is live again (Undo inside the debounce) is no
    // longer being deleted. BUG-S11 cancelled it only when the push ran, so
    // a pull before that still applied the deletion (BUG-S8's filter), took
    // the restored entity away again and let the push send its tombstone.
    this.pendingDeletes.forEach((id) => {
      if (liveNow.has(id)) this.pendingDeletes.delete(id);
    });
    this.lastSeenLiveIds = liveNow;
    syncEngine.scheduleFlush(this.id);
  }

  hasPendingWrites(): boolean {
    return this.dirty || this.pendingDeletes.size > 0;
  }

  /** Clear all cross-session LWW/diff state. Called by the engine on
   *  stop() so a different user signing in on the same tab can't inherit
   *  the previous user's timestamps and snapshots (BUG-S13): stale
   *  lastPushed ids would tombstone the new user's rows via the
   *  belt-and-braces delete detection, and stale timestamps suppress the
   *  new user's initial pull. */
  resetSyncState(): void {
    this.lastPushed.clear();
    this.pendingDeletes.clear();
    this.tombstonedHere.clear();
    this.refused.clear();
    this.refusal = null;
    this.remoteUpdatedAt.clear();
    this.lastSeenLiveIds = new Set();
    this.dirty = false;
    this.pendingFlushAfter = false;
    // The previous user's stored baseline stays theirs; the next pull loads
    // the new user's. A restore's hold writes the waiting one first
    // (restore-account.ts): it still describes this browser's copy.
    cancelEntityBaselineWrite(this.kind);
    this.baselineUserId = null;
    this.storedBaseline = null;
  }

  /** DATA-05: load the baseline a previous page stored for this user, once
   *  per user (a page load, or another user signing in on this tab). */
  private useBaselineOf(userId: string): void {
    if (this.baselineUserId === userId) return;
    this.baselineUserId = userId;
    this.storedBaseline = loadEntityBaseline(this.kind, userId);
  }

  /** DATA-05: the stored record for `id` when `json` is still the copy the
   *  server acknowledged before this page loaded, or another copy the record
   *  counts as clean against that row (after an owner's restore, one from
   *  before it); null otherwise. */
  private storedBaselineFor(id: string, json: string): EntityBaselineRow | null {
    const known = this.storedBaseline?.get(id);
    return known && isCleanCopy(known, hashEntityJson(json)) ? known : null;
  }

  /** DATA-05: `localJson` is the copy the server acknowledged before this
   *  page loaded (or one its record counts as clean, storedBaselineFor), and
   *  the server's row is that write or a later one. */
  private isStoredBaseline(row: RemoteRow, localJson: string): boolean {
    const known = this.storedBaselineFor(row.entity_id, localJson);
    if (!known) return false;
    // A row OLDER than our acknowledged write means the server lost it:
    // keep local and push it again.
    const remoteAt = baselineTime(row.updated_at);
    return known.u === null || remoteAt === null || remoteAt >= known.u;
  }

  /** Store the baseline: what the server holds for each id, as far as this
   *  tab knows (`lastPushed`), plus what the previous page stored for ids a
   *  pull hasn't covered yet (a failed first pull). saveEntityBaseline
   *  merges it with what another tab of this browser may have stored since;
   *  that tab's entry is kept for an id this tab knows less about. `pulled`:
   *  a pull just rebuilt `lastPushed` from the account (saveEntityBaseline). */
  private persistBaseline({ pulled = false }: { pulled?: boolean } = {}): void {
    const userId = this.baselineUserId;
    if (!userId) return;
    cancelEntityBaselineWrite(this.kind);
    const rows = new Map<string, EntityBaselineRow>(this.storedBaseline ?? []);
    this.lastPushed.forEach((entry, id) => {
      entry.hash ??= hashEntityJson(entry.json);
      rows.set(id, { u: baselineTime(entry.updatedAt), h: entry.hash });
    });
    const liveIds = new Set(this.getEntities().map((e) => e.id));
    saveEntityBaseline(this.kind, userId, rows, (id) => liveIds.has(id), { pulled });
  }

  /** Realtime rows come in bursts: store the baseline shortly, once. */
  private persistBaselineSoon(): void {
    if (!this.baselineUserId) return;
    writeEntityBaselineSoon(this.kind, () => this.persistBaseline());
  }

  async pull(supabase: SupabaseClient, userId: string): Promise<void> {
    this.useBaselineOf(userId);
    // BUG-S2: keyset pagination, not OFFSET. With OFFSET, a peer device
    // INSERT'ing an entity that sorts BEFORE the current page boundary
    // shifts every subsequent row down by one — we then skip the formerly-
    // last row of the prior page and silently miss an entity. Keyset
    // (where entity_id > last_seen_id) is stable under concurrent inserts.
    const PAGE = 1000;
    const rows: RemoteRow[] = [];
    let lastSeenId: string | null = null;
    for (;;) {
      let q = supabase
        .from("user_entities")
        .select("entity_id, payload, updated_at, deleted, client_id")
        .eq("user_id", userId)
        .eq("kind", this.kind)
        .order("entity_id", { ascending: true })
        .limit(PAGE);
      if (lastSeenId !== null) q = q.gt("entity_id", lastSeenId);
      const { data, error } = await q;
      if (error) throw error;
      if (!data || data.length === 0) break;
      rows.push(...(data as RemoteRow[]));
      lastSeenId = (data[data.length - 1] as RemoteRow).entity_id;
      if (data.length < PAGE) break;
    }
    // Build a merged view: take the live local entities (so unflushed
    // local writes survive) overlaid with any remote rows that are newer.
    const local = this.getEntities();
    const localById = new Map(local.map((e) => [e.id, e]));
    const merged = new Map<string, T>(localById);
    // Remember each live remote row's serialisation — the lastPushed rebuild
    // below must be seeded from what the SERVER holds, not from the merged
    // (possibly locally-edited) entity. See BUG-S10 below.
    const remoteJsonById = new Map<string, string>();
    for (const row of rows) {
      this.remoteUpdatedAt.set(row.entity_id, row.updated_at);
      if (!row.deleted) {
        remoteJsonById.set(row.entity_id, JSON.stringify(row.payload));
      }
      if (row.deleted) {
        // DATA-07: this tab's own tombstone, for an entity it holds again
        // (an Undo clicked after the deletion was sent). The push removed the
        // id from lastPushed, so the check below took the tombstone for
        // someone else's and removed the restored copy for good. Keep it; the
        // lastPushed rebuild below re-arms the push that uploads it. A later
        // tombstone (another device's) is still honoured.
        const ownAt = this.tombstonedHere.get(row.entity_id);
        if (
          ownAt !== undefined &&
          localById.has(row.entity_id) &&
          compareIso(row.updated_at, ownAt) <= 0
        ) {
          continue;
        }
        // Honour remote deletion only if our local copy isn't newer
        // (we tracked local writes via lastPushed.updatedAt).
        const lastPushed = this.lastPushed.get(row.entity_id);
        if (
          !lastPushed ||
          !lastPushed.updatedAt ||
          compareIso(lastPushed.updatedAt, row.updated_at) <= 0
        ) {
          merged.delete(row.entity_id);
        }
        continue;
      }
      const lastPushed = this.lastPushed.get(row.entity_id);
      if (
        lastPushed &&
        lastPushed.updatedAt &&
        compareIso(lastPushed.updatedAt, row.updated_at) >= 0
      ) {
        // Local is at least as fresh; keep local copy.
        continue;
      }
      // Preserve UNPUSHED local edits: if the local copy of this entity
      // exists AND its JSON differs from what we last pushed (or we've
      // never pushed it), the user has made changes that are still in
      // the dirty queue waiting to flush. Don't clobber them with a stale
      // remote row. Without this guard a remote pull during a 2s push
      // throttle window reverts in-flight local edits.
      //
      // DATA-05: on the first pull after a page load `lastPushed` is empty,
      // so every cached entity that differed from the cloud looked like an
      // unsent edit, was kept, and was then uploaded over the newer row (a
      // peer's or an MCP agent's edit, silently reverted). The baseline the
      // previous page stored tells them apart: a cached copy that still
      // matches what the server acknowledged is clean and takes the remote
      // row; one that differs was edited here and is kept, as before.
      // Without a stored baseline (never synced here, or the first load
      // since it existed) every difference still counts as an edit. A copy
      // that differs from lastPushed only in the order of its keys is not an
      // edit (sameEntityJson): the server hands payloads back in jsonb's order.
      const localEntity = localById.get(row.entity_id);
      if (localEntity) {
        const localJson = JSON.stringify(localEntity);
        if (
          !sameEntityJson(lastPushed?.json, localJson) &&
          (lastPushed || !this.isStoredBaseline(row, localJson))
        ) {
          // Unpushed local changes — keep local until we've successfully
          // pushed (which will then advance lastPushed).
          continue;
        }
        // DATA-11: the server holds this very copy, perhaps with its keys in
        // jsonb's order. Keep the local object, so nothing is written for it.
        if (sameEntityJson(remoteJsonById.get(row.entity_id), localJson)) continue;
      }
      merged.set(row.entity_id, row.payload as T);
    }
    // BUG-S8: pull does not consult pendingDeletes. Tab A marks X for
    // deletion (markDirty captured X in pendingDeletes); before push
    // throttle fires, a pull arrives carrying the still-live row for X.
    // Without this filter the merged view re-adds X and the user's
    // deletion intent vanishes when the next subscriber render runs.
    if (this.pendingDeletes.size > 0) {
      this.pendingDeletes.forEach((id) => {
        merged.delete(id);
      });
    }
    // DATA-11: write only when the merge changed something. Every focus, tab
    // return and realtime reconnect pulls every collection (about 150), and
    // each pull used to write its slice back even when nothing differed:
    // a store notification, and a serialisation of the whole persisted
    // workspace into localStorage, per collection. `merged` starts as the
    // local objects, in their order, so an unchanged view is the same
    // objects in the same order.
    const next = Array.from(merged.values());
    if (next.length !== local.length || next.some((e, i) => e !== local[i])) {
      this.applyRemote(next);
    }
    // DATA-07: what this tab now holds is the view a later delete is told
    // apart from (see lastSeenLiveIds).
    this.lastSeenLiveIds = new Set(merged.keys());
    // After a successful pull, rebuild lastPushed against the merged view
    // so the next push diff is accurate.
    //
    // BUG-S9: only record entities that actually have a server timestamp.
    // A local-only entity (created in the dirty window, not yet pushed) has
    // no `remoteUpdatedAt` entry. The old code still seeded `lastPushed` for
    // it with `json` equal to its current serialisation — so the next push
    // diff (`last.json === json`) treated it as already-synced and skipped
    // it, and push() then cleared `dirty`. A pull racing that first push
    // (realtime SUBSCRIBED, focus, and visibility all trigger pullAll())
    // therefore dropped the brand-new entity from the cloud permanently —
    // it lived only in this device's localStorage and never reached peers.
    // Leaving unpushed locals OUT of lastPushed makes the next push detect
    // them as new; re-arm a flush so that push actually runs.
    //
    // BUG-S10: seed lastPushed from the REMOTE row's JSON, never from the
    // merged entity. The merge loop above deliberately keeps a locally-
    // edited copy (unpushed-edit guard); pairing that LOCAL json with the
    // REMOTE timestamp marked the edit as already-on-server — the push diff
    // skipped it forever, and the next remote UPDATE clobbered it (the
    // onRemote guard saw local as "clean"). Every offline edit was lost at
    // sign-in this way, since start() pulls before the first push. Seeding
    // the server's own serialisation makes the diff see the edit; re-arm a
    // flush whenever local and remote disagree.
    //
    // DATA-05: a row the server still holds at the very version this tab
    // recorded (its own push, or a row it applied) keeps the copy recorded
    // then, which is that same write: the server's serialisation differs
    // only in key order (jsonb's). Seeded from the server's, an entity
    // created here looked edited after every pull: it was uploaded again
    // each time, and until then a row from another device or an MCP agent
    // was taken for something to keep the local copy over, then overwritten
    // by that upload. The compare below ignores key order for the same
    // reason. An unchanged row keeps its baseline hash, so a focus pull
    // doesn't hash every entity again.
    const previous = this.lastPushed;
    this.lastPushed = new Map();
    let hasUnpushedLocal = false;
    merged.forEach((e) => {
      const remoteTs = this.remoteUpdatedAt.get(e.id);
      const remoteJson = remoteJsonById.get(e.id);
      if (remoteTs && remoteJson !== undefined) {
        const prev = previous.get(e.id);
        const json = prev && prev.updatedAt === remoteTs ? prev.json : remoteJson;
        this.lastPushed.set(e.id, {
          json,
          updatedAt: remoteTs,
          hash: prev?.json === json ? prev.hash : undefined,
        });
        if (!sameEntityJson(json, JSON.stringify(e))) hasUnpushedLocal = true;
      } else {
        hasUnpushedLocal = true;
      }
    });
    // DATA-05: lastPushed now covers every id the server holds for what we
    // merged, so it replaces the previous page's baseline and is stored as
    // the next one. That is what the account holds: the copies from before
    // an owner's restore that the stored record counted as clean besides
    // (restore-account.ts) have been read past, and aren't kept for these ids.
    this.storedBaseline = null;
    this.persistBaseline({ pulled: true });
    if (hasUnpushedLocal) {
      this.dirty = true;
      syncEngine.scheduleFlush(this.id);
    }
  }

  async push(supabase: SupabaseClient, userId: string): Promise<void> {
    if (!this.dirty && this.pendingDeletes.size === 0) return;
    // BUG-S1: serialise pushes. Overlapping pushes race in the database
    // (server stamps `updated_at` at COMMIT time, so the stale push that
    // commits later wins); the response handler then writes the STALE
    // payload into lastPushed at the newer timestamp → diverges from
    // local truth and from other devices.
    if (this.pushInFlight) {
      this.pendingFlushAfter = true;
      return;
    }
    this.pushInFlight = true;
    this.useBaselineOf(userId);
    const live = this.getEntities();
    const clientId = syncEngine.getClientId();
    const now = new Date().toISOString();
    // Capture the live entity map BEFORE the await so the post-response
    // lastPushed update reflects what we actually sent, not whatever
    // the live state happens to be after a concurrent mutation.
    const liveSnapshot = new Map(live.map((e) => [e.id, e]));

    // Belt-and-braces deletion detection (also done in markDirty for
    // pulls): anything in lastPushed that's no longer live.
    const liveIds = new Set(live.map((e) => e.id));
    this.lastPushed.forEach((_, id) => {
      if (!liveIds.has(id)) this.pendingDeletes.add(id);
    });
    // BUG-S11: a pending delete whose entity is live again (delete + undo
    // inside the debounce window) must be cancelled — a live id must never
    // be tombstoned. The upsert skipped it (unchanged JSON), so the
    // tombstone would win: the next pull sees deleted=true with no
    // lastPushed entry and removes the entity on every device.
    this.pendingDeletes.forEach((id) => {
      if (liveIds.has(id)) this.pendingDeletes.delete(id);
    });
    this.refused.forEach((_, id) => {
      if (!liveIds.has(id)) this.refused.delete(id);
    });
    // An id the account can't hold was never in it. It would refuse the
    // tombstone, and every other deletion sent with it.
    this.pendingDeletes.forEach((id) => {
      if (!idFits(id) && !this.lastPushed.has(id)) this.pendingDeletes.delete(id);
    });

    // ──────── upserts: changed or new entities ────────
    const upserts: Array<{
      user_id: string;
      kind: string;
      entity_id: string;
      payload: T;
      client_id: string;
      deleted: false;
      updated_at: string;
    }> = [];
    for (const e of live) {
      const json = JSON.stringify(e);
      const last = this.lastPushed.get(e.id);
      // The same copy with its keys in another order is not a change.
      if (sameEntityJson(last?.json, json)) {
        this.refused.delete(e.id);
        continue;
      }
      if (this.refused.get(e.id) === json) continue;
      // DATA-05: until a pull succeeds on this page (the first one failed)
      // `lastPushed` is empty, and every cached entity looked new. One that
      // still matches what the server acknowledged before this page loaded
      // is a clean copy, not an edit: uploading it would overwrite a later
      // cloud row (another device's or an MCP agent's edit). The next pull
      // decides it.
      if (!last && this.storedBaselineFor(e.id, json)) continue;
      upserts.push({
        user_id: userId,
        kind: this.kind,
        entity_id: e.id,
        payload: storableJson(e, json),
        client_id: clientId,
        deleted: false,
        updated_at: now,
      });
    }

    // BUG-S12: drop the dirty flag BEFORE the awaits (restored on failure).
    // Clearing it after the RPCs erased a `dirty = true` set by a markDirty
    // that landed mid-await — the follow-up flush then saw a clean adapter
    // and pushed nothing, stranding that edit until some later mutation.
    this.dirty = false;
    try {
      if (upserts.length > 0) {
        const { sent, refused, refusal } = await upsertEntityRows(supabase, upserts);
        for (const id of refused) {
          this.refused.set(id, JSON.stringify(liveSnapshot.get(id)));
          this.refusal = refusal;
        }
        for (const row of sent) {
          // BUG-S1 (cont.): use the pre-await snapshot, not the live state.
          // Using live.find() here would store WHATEVER the entity looked
          // like at response time — a concurrent mutation lands in
          // lastPushed.json under the new server timestamp, then a later
          // pull thinks local IS already on the server.
          const e = liveSnapshot.get(row.entity_id);
          if (e) {
            this.lastPushed.set(row.entity_id, {
              json: JSON.stringify(e),
              updatedAt: row.updated_at,
            });
            this.remoteUpdatedAt.set(row.entity_id, row.updated_at);
            this.tombstonedHere.delete(row.entity_id);
            this.refused.delete(row.entity_id);
          }
        }
      }

      // ──────── deletes: soft-delete tombstones ────────
      if (this.pendingDeletes.size > 0) {
        const tombstones = Array.from(this.pendingDeletes).map((entityId) => ({
          user_id: userId,
          kind: this.kind,
          entity_id: entityId,
          payload: {},
          client_id: clientId,
          deleted: true,
          updated_at: now,
        }));
        const { data, error } = await supabase
          .from("user_entities")
          .upsert(tombstones, { onConflict: "user_id,kind,entity_id" })
          .select("entity_id, updated_at");
        if (error) throw error;
        for (const row of data as Array<{ entity_id: string; updated_at: string }>) {
          this.lastPushed.delete(row.entity_id);
          this.storedBaseline?.delete(row.entity_id);
          this.remoteUpdatedAt.set(row.entity_id, row.updated_at);
          this.tombstonedHere.set(row.entity_id, row.updated_at);
        }
        // BUG-S12 (cont.): only remove the ids this batch actually sent — a
        // markDirty during the RPC awaits may have queued NEW deletions that
        // must survive for the follow-up flush. A blanket clear() dropped
        // them unsent, and a later pull resurrected the "deleted" entities.
        tombstones.forEach((t) => this.pendingDeletes.delete(t.entity_id));
      }

      // Refresh the live-id snapshot so the next markDirty diffs against
      // the post-push view.
      this.lastSeenLiveIds = new Set(this.getEntities().map((e) => e.id));

      // Everything else is up: say what isn't, for as long as it is here
      // (engine.ts tells the owner).
      if (this.refused.size > 0) throw this.refusal;
    } catch (err) {
      // Push failed — re-arm dirty so the retry path actually retries.
      this.dirty = true;
      throw err;
    } finally {
      // DATA-05: store what the server acknowledged (also after a failure
      // part-way: the upserts may have landed before the tombstones failed).
      this.persistBaseline();
      this.pushInFlight = false;
      // BUG-S1 (cont.): if a markDirty arrived while we were awaiting
      // the RPC, schedule a follow-up flush so its work doesn't sit.
      if (this.pendingFlushAfter) {
        this.pendingFlushAfter = false;
        syncEngine.scheduleFlush(this.id);
      }
    }
  }

  onRemote(row: Record<string, unknown>, eventType: "INSERT" | "UPDATE" | "DELETE"): void {
    if (row.kind !== this.kind) return;
    const entityId = row.entity_id as string;
    // For real DELETEs (hard deletes from Postgres, not soft `deleted=true`
    // updates), `row.client_id` came from `payload.old` and reflects whoever
    // last upserted the row — NOT whoever issued the DELETE. Skipping echo
    // suppression here is safe: we always drop the local copy.
    if (eventType === "DELETE") {
      const current = this.getEntities();
      if (current.some((e) => e.id === entityId)) {
        this.applyRemote(current.filter((e) => e.id !== entityId));
      }
      this.lastSeenLiveIds.delete(entityId);
      this.lastPushed.delete(entityId);
      this.storedBaseline?.delete(entityId);
      this.remoteUpdatedAt.delete(entityId);
      this.persistBaselineSoon();
      return;
    }
    if (row.client_id === syncEngine.getClientId()) {
      const updatedAt = row.updated_at as string | undefined;
      if (updatedAt) this.remoteUpdatedAt.set(entityId, updatedAt);
      return;
    }
    const updatedAt = row.updated_at as string;
    const lastSeen = this.remoteUpdatedAt.get(entityId);
    if (lastSeen && compareIso(lastSeen, updatedAt) >= 0) return;
    this.remoteUpdatedAt.set(entityId, updatedAt);

    const current = this.getEntities();
    let next: T[];
    if (row.deleted) {
      next = current.filter((e) => e.id !== entityId);
    } else {
      const payload = row.payload as T;
      const idx = current.findIndex((e) => e.id === entityId);
      if (idx === -1) {
        next = [...current, payload];
      } else {
        // Mirror pull()'s unpushed-local-edit guard (BUG-S8 neighbourhood):
        // if the local copy has edits we haven't pushed yet (its JSON differs
        // from lastPushed, or we've never pushed it), keep local — a realtime
        // row arriving mid-debounce must not clobber the user's in-flight edit.
        // remoteUpdatedAt is already advanced above for LWW; the pending flush
        // will push local and the server resolves the conflict by timestamp.
        // Key order alone is not an edit (sameEntityJson).
        const localJson = JSON.stringify(current[idx]);
        if (!sameEntityJson(this.lastPushed.get(entityId)?.json, localJson)) return;
        next = current.slice();
        next[idx] = payload;
      }
    }
    this.applyRemote(next);
    // DATA-07: an entity another device created here is one a later delete
    // must be caught for, like any other (see lastSeenLiveIds).
    if (row.deleted) {
      this.lastSeenLiveIds.delete(entityId);
      this.lastPushed.delete(entityId);
      this.storedBaseline?.delete(entityId);
    } else {
      this.lastSeenLiveIds.add(entityId);
      this.lastPushed.set(entityId, { json: JSON.stringify(row.payload), updatedAt });
    }
    // DATA-05: the applied row is what the server holds now. Without this,
    // the next load would take this copy for an edit made here and upload
    // it over any later change.
    this.persistBaselineSoon();
  }

  private applyRemote(next: T[]): void {
    this.suppressLocalChange = true;
    try {
      this.setEntities(next);
    } finally {
      this.suppressLocalChange = false;
    }
  }
}

export function makeEntityAdapter<T extends { id: string }>(
  opts: EntityAdapterOptions<T>
): EntitySyncAdapter<T> {
  return new EntitySyncAdapter(opts);
}

export type { EntitySyncAdapter };
