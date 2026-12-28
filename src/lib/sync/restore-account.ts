"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { BLOB_PAYLOAD_MAX_BYTES } from "./blob-adapter";
import { syncEngine } from "./engine";
import { upsertEntityRows } from "./entity-adapter";
import {
  baselineTime,
  flushEntityBaselineWrites,
  hashEntityJson,
  loadEntityBaseline,
  replaceEntityBaseline,
  withCleanCopies,
  type EntityBaselineRow,
} from "./entity-baseline";
import { isRefusal } from "./refused";
import { registeredBackupSources, type EntityBackupSource } from "./register";
import { rememberRestoredBlobs } from "./restored-blobs";
import { clearUnsyncedBlob, recordUnsyncedBlob } from "./unsynced-blobs";
import { jsonbBytes } from "@/lib/utils/json-bytes";
import { storableJson } from "@/lib/utils/well-formed";

/**
 * Restoring a backup for the signed-in owner: the file replaces the copy in
 * their account too, not only this browser's.
 *
 * Writing the file into localStorage and reloading is not enough there.
 * After the reload, sync merges instead of replacing: a cold load takes the
 * cloud's blob rows (hydration is never an edit, BUG-S24), adds entities
 * only the cloud has, and honours the cloud's tombstones for items the
 * backup still holds. So before this browser changes, the backup goes to
 * the account as an explicit change set, through the sync tables:
 *
 *   - every entity the backup holds is upserted live (over a tombstone too);
 *   - every live entity of those kinds that the backup lacks is tombstoned;
 *   - every blob the backup holds for a key the app syncs (registered in
 *     this page, or already in the account) is upserted as the file has it,
 *     whole. Never merged with the cloud row: mergeBlobPayloads would keep
 *     the cloud's own rows.
 *
 * Any other value the backup holds may be a tool that has never synced (not
 * open here, no row in the account) or a store kept on this device only;
 * nothing here tells the two apart. Those keys are listed instead
 * (restored-blobs.ts), and a synced tool sends its value on its first pull
 * once the page has reloaded, when it finds no row in the account.
 *
 * Sync is paused from before the first write until the page reloads, so no
 * pull, push or realtime row lands in between. The caller writes
 * localStorage and reloads only when every write went through. On a failure
 * this browser's copy isn't written, and sync resumes only when nothing
 * reached the account.
 *
 * Once any of a restore has reached the account, all of it or part, this
 * page never syncs again (syncEngine.holdUntilReload): its copy is older
 * than the account's there. Resumed after a failure part way, it pushed
 * that older copy back over the part that arrived: an edit still waiting to
 * be sent went out whole, and a blob whose restored row came back by
 * realtime as this tab's own was taken as already sent, so the page kept
 * its old value and sent it with its next edit. Restoring the file again
 * in the same page finishes the job; a try that fails there leaves sync
 * paused too, and says what the account holds: the whole backup when an
 * earlier try of the same file went through (its browser write failed),
 * otherwise what reached it before. Either way this page doesn't show it
 * yet, and this browser's storage holds what it held before: restoreBackup
 * puts every key back when a write fails, though one may not go back
 * (RestoreWriteError.intact false), and then part of it is there. Any
 * message shown in a page left paused says so (withHeldNote), and so do
 * the Your data dialog and the banner at the top of every page for as long
 * as it stays paused.
 *
 * What that note says is what can happen to a change made in the paused
 * page. A blob's (the team name, a tool, a setting) was never sent nor
 * listed as unsent: the engine still counts as running. So the reload puts
 * the account's row back over it, as it does over an item deleted there.
 * A workspace item added or edited there differs from the stored entity
 * baseline, so the reload takes it for an edit not yet sent and sends it
 * over the restored row. Neither always holds: another tab of this browser
 * that is still syncing reads a saved change from storage and sends it at
 * once, a blob's included, and with storage full a change isn't saved at
 * all and is gone on the reload. So the note says only that a change may
 * be lost or may go over the restore. "Until this page reloads, changes
 * made on it won't reach your account" read as if they went out after the
 * reload; "except workspace items" promised what another tab undoes.
 *
 * The hold resets every adapter, which drops the entity-baseline writes
 * still waiting (entity-baseline.ts). Those hold what the server last
 * acknowledged for rows applied here just before, and this browser's copy
 * is still the one they describe, so they are written first. Dropped, they
 * left an older record behind: after a try that didn't finish, the reload
 * took a row applied here from another device for an edit made here, and
 * sent it over the restored row.
 *
 * Once the whole backup has reached the account, what the account
 * acknowledged for each entity it restored becomes the stored entity
 * baseline (rememberRestoredEntities), as the backup is written to this
 * browser. The record left from before described the old copies, so after
 * the reload every restored item looked like an edit made here, and one
 * another device or an MCP agent changed before the reloaded page's first
 * pull went back as the backup's copy. Never after a try that only partly
 * arrived: the old record still describes what the account holds for the
 * kinds that didn't arrive.
 *
 * That record names the copies from before the restore too, as clean
 * against the restored row: the old record's, the stored workspace's and
 * this page's, taken as the account's write went through. Until each page
 * reloads, this page and the other tabs of this browser still hold those
 * copies, and any change to the workspace saves the whole of it: a kudos
 * arriving here, or another tab applying the restore's own rows by
 * realtime, one by one, while the rows it hasn't had yet are its old
 * copies. With the backup's copy alone in the record, every item saved
 * back that way was taken for an edit made here and sent over the restore.
 * An item the restore deleted is in the record with its copies from before
 * only: saved back, it is no edit either, and isn't sent over the deletion
 * before the reloaded page's first pull.
 *
 * It names them until a pull reads the account (entity-baseline.ts), as the
 * old record covered them until then; a pull that fails leaves them named.
 * Named for longer, an edit made after the reload that put an item back as
 * it was before the restore counted as clean, and if it wasn't sent before
 * the next load, that load replaced it with the account's row.
 *
 * So the record holds whichever copy this browser ends up with, and is
 * stored when the browser write fails too. restoreBackup puts the keys back
 * when a write fails, but one may not go back (RestoreWriteError.intact
 * false), so the workspace may hold the backup by then. Left out there,
 * the old record took each restored item for an edit made here, and an
 * edit another device made before the reload went back as the backup's
 * copy.
 *
 * A blob key the account has and the backup lacks is left alone: the app
 * can't tell what an unloaded tool starts from.
 *
 * What the account refuses for its size (or an id too long) doesn't stop the
 * rest: the page tells the owner to back up exactly such work (refused.ts),
 * and no restore of that backup could finish. It is restored to this browser
 * alone, as an edit not yet sent: left out of the entity baseline, or listed
 * as unsynced for a blob. The reloaded page keeps it, tries it again and
 * says that the account refused it.
 */

export const RESTORE_NOT_SYNCING =
  "Your account isn't syncing right now, so nothing was restored. Try again in a moment.";
export const RESTORE_UNREADABLE = "Part of this backup can't be read, so nothing was restored.";
export const RESTORE_NOT_CHANGED =
  "The backup couldn't reach your account, so nothing was restored. Your account and this browser are unchanged. Check your connection and try again.";
/**
 * Said with every message shown while this page's sync is held until the
 * reload, and on its own wherever the page shows that it is.
 */
export const RESTORE_HELD =
  "Reload this page before you change anything on it. A change made here now may be lost on the reload, or go to your account over what the restore put there.";
/** What a page whose sync is held until the reload is, said before RESTORE_HELD. */
export const PAGE_SYNC_HELD =
  "A restore changed your account, so this page has stopped syncing with it.";
export const RESTORE_PARTLY = `Only part of the backup reached your account. Restore the file again to finish. ${RESTORE_HELD}`;
/**
 * Nothing reached the account this time, which still has what an earlier
 * try in this page sent: part of a backup, or another file. This page
 * doesn't show it, and nor does this browser's storage, unless a failed
 * write there couldn't all be put back (RestoreWriteError.intact false).
 */
export const RESTORE_NOT_RESENT = `The backup couldn't reach your account this time. Your account still has what reached it on an earlier try, but this page doesn't show it yet. Check your connection, then restore the file again. ${RESTORE_HELD}`;
/**
 * This try reached the account only in part, or not at all, but an earlier
 * try in this page sent this same file whole (its browser write failed).
 */
export const RESTORE_ALREADY_IN_ACCOUNT = `The backup didn't all reach your account this time, but your account already has it from an earlier try. This page doesn't show it yet: check your connection, then restore the file again. ${RESTORE_HELD}`;

export type AccountRestoreResult = { ok: true } | { ok: false; error: string };

/**
 * `message` as a page must show it once a restore has reached the account
 * and its sync is held until the reload: with RESTORE_HELD after it,
 * unless it says so already. Whatever goes wrong next there (a broken file
 * picked for another try, sync not running) replaces the message that
 * said so, and the owner would lose the warning.
 */
export function withHeldNote(message: string): string {
  if (!syncEngine.isHeldUntilReload() || message.includes(RESTORE_HELD)) return message;
  return `${message} ${RESTORE_HELD}`;
}

/** syncEngine.holdUntilReload, once the entity-baseline writes still waiting are written. */
function holdUntilReload(): void {
  flushEntityBaselineWrites();
  syncEngine.holdUntilReload();
}

type Entity = { id: string };

/** A backup's keys, as restoreBackupToAccount takes them. */
type BackupKeys = Readonly<Record<string, string>>;

/**
 * The file the account took whole on this page's last try that went
 * through, while no later try changed the account with another one. Only
 * a page whose browser write then failed is still here to try again.
 */
let accountHolds: { userId: string; keys: BackupKeys; partial: boolean } | null = null;

/** Whether `userId`'s account holds this very file whole (accountHolds). */
function holdsFile(userId: string, keys: BackupKeys, partial: boolean): boolean {
  const held = accountHolds;
  if (!held || held.userId !== userId || held.partial !== partial) return false;
  const names = Object.keys(held.keys);
  return (
    names.length === Object.keys(keys).length &&
    names.every((k) => Object.prototype.hasOwnProperty.call(keys, k) && keys[k] === held.keys[k])
  );
}

/**
 * What the account acknowledged for the entities of this page's last try
 * that went through: per kind, the entities the backup holds, the server's
 * `updated_at` for each row sent (tombstones included), and the hashes of
 * this browser's copies from before it, by id (copiesBefore). Cleared as
 * every try starts, and once written (rememberRestoredEntities).
 */
let acknowledged: {
  userId: string;
  kinds: Map<
    string,
    { entities: Entity[]; times: Map<string, string>; before: Map<string, Set<string>> }
  >;
} | null = null;

/** The hash the entity adapter compares with the stored entity baseline. */
const hashOf = (e: Entity) => hashEntityJson(JSON.stringify(e));

/**
 * The hashes of every copy of each `kind` entity this browser holds before
 * the restore reaches it, by id: the ones the stored entity baseline counts
 * as clean (what the account acknowledged last), the stored copy's, and
 * this page's. Until they reload, this page and the other tabs of this
 * browser hold those copies and may save one over the restored one.
 */
function copiesBefore(
  kind: string,
  userId: string,
  source: EntityBackupSource
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (id: string, hashes: readonly string[]) => {
    const set = out.get(id) ?? new Set<string>();
    out.set(id, set);
    hashes.forEach((h) => set.add(h));
  };
  loadEntityBaseline(kind, userId)?.forEach((row, id) => add(id, [row.h, ...(row.was ?? [])]));
  const stored = () => {
    const raw = window.localStorage.getItem(source.key);
    return raw === null ? [] : source.read(JSON.parse(raw) as unknown);
  };
  for (const copy of [stored, source.current]) {
    try {
      for (const e of byId(copy())) add(e.id, [hashOf(e)]);
    } catch {
      /* storage blocked, or a stored copy that can't be read: nothing to add from it */
    }
  }
  return out;
}

/**
 * The backup the account took on this page's last try has been written to
 * this browser, all of it or part: store, as each restored kind's entity
 * baseline, what the account acknowledged for every entity the backup
 * holds, naming this browser's copies from before the restore as clean
 * against it too. An id the restore deleted is stored with its copies from
 * before alone; any other id the old record held is left out. Called right
 * after the browser write, whether or not it went through, before the
 * reload (your-data-dialog.tsx).
 */
export function rememberRestoredEntities(): void {
  const done = acknowledged;
  acknowledged = null;
  if (!done) return;
  done.kinds.forEach(({ entities, times, before }, kind) => {
    const rows = new Map<string, EntityBaselineRow>();
    for (const e of entities) {
      // The copy this browser now holds, hashed as the entity adapter hashes it.
      const restored = { u: baselineTime(times.get(e.id) ?? null), h: hashOf(e) };
      rows.set(e.id, withCleanCopies(restored, Array.from(before.get(e.id) ?? [])));
    }
    times.forEach((at, id) => {
      const was = Array.from(before.get(id) ?? []);
      if (rows.has(id) || was.length === 0) return;
      rows.set(id, withCleanCopies({ u: baselineTime(at), h: was[0] }, was.slice(1)));
    });
    replaceEntityBaseline(kind, done.userId, rows);
  });
}

interface ChangeSet {
  /** Each kind's entities as the backup holds them. */
  entities: Map<string, Entity[]>;
  /** Blob payloads by store key. */
  blobs: Map<string, unknown>;
}

const PAGE = 1000;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * A blob as the account holds it, from the key's stored value. A zustand
 * persist copy (`{ state, version }`: createPersistedStore's stores and the
 * canvas's) is synced as its state, without time-travel stacks; a
 * usePersisted value is synced as it is stored.
 */
function blobPayload(stored: unknown): unknown {
  if (
    isPlainObject(stored) &&
    Object.keys(stored).length === 2 &&
    isPlainObject(stored.state) &&
    typeof stored.version === "number"
  ) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(stored.state)) {
      if (!k.startsWith("_tt")) out[k] = v;
    }
    return out;
  }
  return stored;
}

/** The backup's value for `key`, parsed once: undefined when it lacks the key. Throws on bad JSON. */
function reader(keys: Readonly<Record<string, string>>) {
  const parsed = new Map<string, unknown>();
  return (key: string): unknown => {
    if (!parsed.has(key)) {
      const raw = keys[key];
      parsed.set(key, raw === undefined ? undefined : (JSON.parse(raw) as unknown));
    }
    return parsed.get(key);
  };
}

/** One of each id, the last winning: a duplicate would fail the whole upsert. */
function byId(list: readonly unknown[]): Entity[] {
  const out = new Map<string, Entity>();
  for (const e of list) {
    const id = isPlainObject(e) ? e.id : undefined;
    if (typeof id === "string" && id.length > 0) out.set(id, e as Entity);
  }
  return Array.from(out.values());
}

async function liveCloudIds(supabase: SupabaseClient, userId: string, kind: string) {
  const ids: string[] = [];
  let lastSeenId: string | null = null;
  // Keyset pages, as the entity adapter's pull reads them.
  for (;;) {
    let q = supabase
      .from("user_entities")
      .select("entity_id, deleted")
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("deleted", false)
      .order("entity_id", { ascending: true })
      .limit(PAGE);
    if (lastSeenId !== null) q = q.gt("entity_id", lastSeenId);
    const { data, error } = await q;
    if (error) throw error;
    const rows = (data ?? []) as Array<{ entity_id: string; deleted?: boolean }>;
    if (rows.length === 0) break;
    for (const row of rows) if (!row.deleted) ids.push(row.entity_id);
    lastSeenId = rows[rows.length - 1].entity_id;
    if (rows.length < PAGE) break;
  }
  return ids;
}

async function cloudStoreKeys(supabase: SupabaseClient, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("user_state")
    .select("store_key")
    .eq("user_id", userId);
  if (error) throw error;
  return new Set(((data ?? []) as Array<{ store_key: string }>).map((r) => r.store_key));
}

/**
 * What the backup holds for every registered store, leaving out the stores
 * whose key it can't speak for (`unknown`). Throws when a store's own
 * source can't read its part of the file.
 */
function changeSetFrom(
  read: (key: string) => unknown,
  sources: ReturnType<typeof registeredBackupSources>,
  unknown: (key: string) => boolean
): ChangeSet {
  const entities = new Map<string, Entity[]>();
  sources.entities.forEach((source, kind) => {
    if (!unknown(source.key)) entities.set(kind, byId(source.read(read(source.key))));
  });
  const blobs = new Map<string, unknown>();
  sources.blobs.forEach((source, storeKey) => {
    if (source && !unknown(source.key)) addBlob(blobs, storeKey, source.read(read(source.key)));
  });
  return { entities, blobs };
}

/** A payload the account can take: never undefined or null (`payload` is not null). */
function addBlob(blobs: Map<string, unknown>, storeKey: string, payload: unknown): void {
  if (payload !== undefined && payload !== null) blobs.set(storeKey, payload);
}

/**
 * Replace the owner's account with the backup's `keys`. Resolves ok once
 * the account holds the backup; sync then stays paused, and the caller
 * writes this browser's copy and reloads. Otherwise resolves with the error
 * to show, this browser's copy unwritten. Sync runs again only when neither
 * this try nor an earlier one in this page reached the account; otherwise
 * it stays paused until the reload.
 *
 * A partial file (made while storage couldn't be read, lib/data/backup.ts)
 * speaks only for the keys it holds: a store whose key it lacks is left
 * as the account has it, never emptied. Nor does any file speak for the
 * keys whose value in it can't be read (`unreadable`, set by parseBackup):
 * the account keeps those stores as they are, as this browser does.
 */
export async function restoreBackupToAccount(
  keys: Readonly<Record<string, string>>,
  { partial = false, unreadable = [] }: { partial?: boolean; unreadable?: readonly string[] } = {}
): Promise<AccountRestoreResult> {
  acknowledged = null;
  const sources = registeredBackupSources();
  if (!syncEngine.session() || sources.entities.size === 0) {
    return { ok: false, error: RESTORE_NOT_SYNCING };
  }

  // Read the file before anything is paused or sent.
  const read = reader(keys);
  const silent = (key: string) => unreadable.includes(key) || (partial && !(key in keys));
  let changes: ChangeSet;
  try {
    changes = changeSetFrom(read, sources, silent);
  } catch {
    return { ok: false, error: RESTORE_UNREADABLE };
  }
  // Keys a source reads (the workspace) are never blobs of their own.
  const sourceKeys = new Set<string>();
  sources.entities.forEach((s) => sourceKeys.add(s.key));
  sources.blobs.forEach((s) => s && sourceKeys.add(s.key));
  const ownBlob = (storeKey: string) => {
    if (changes.blobs.has(storeKey) || sourceKeys.has(storeKey) || !(storeKey in keys)) return;
    try {
      addBlob(changes.blobs, storeKey, blobPayload(read(storeKey)));
    } catch {
      /* not JSON: not a synced value, leave the account's row alone */
    }
  };
  sources.blobs.forEach((source, storeKey) => {
    if (!source) ownBlob(storeKey);
  });

  // An earlier try in this page already reached the account, all of the
  // backup or part. Its sync is held for the reload (resume() does
  // nothing), and a failure now leaves the account with what that try
  // sent, not unchanged.
  const restoredBefore = syncEngine.isHeldUntilReload();
  const resumeSync = () => {
    if (!restoredBefore) syncEngine.resume();
  };

  await syncEngine.pause();
  const session = syncEngine.session();
  if (!session) {
    resumeSync();
    return { ok: false, error: RESTORE_NOT_SYNCING };
  }
  const { supabase, userId } = session;
  // An earlier try sent this very file whole: whatever happens to this one,
  // the account holds it (sent again, the same rows go over themselves).
  const heldWhole = holdsFile(userId, keys, partial);
  let changed = false;
  let unsent: string[] = [];
  // The server's `updated_at` for each entity row sent, by kind.
  const times = new Map<string, Map<string, string>>();
  // What the account can't hold: entity ids by kind, and blob keys.
  const refusedIds = new Map<string, readonly string[]>();
  let refusedBlobs: string[] = [];
  try {
    // Every read first, so a failure here changes nothing.
    const kinds = Array.from(changes.entities.keys());
    const [cloudKeys, cloudIds] = await Promise.all([
      cloudStoreKeys(supabase, userId),
      Promise.all(kinds.map((kind) => liveCloudIds(supabase, userId, kind))),
    ]);
    // Synced keys this page hasn't registered (a tool not opened yet): the
    // account has a row for them.
    cloudKeys.forEach(ownBlob);
    // The rest may be a tool that has never synced: listed, not sent.
    unsent = Object.keys(keys).filter((key) => {
      if (changes.blobs.has(key) || sourceKeys.has(key)) return false;
      try {
        const value = read(key);
        return value !== undefined && value !== null;
      } catch {
        return false; // not JSON: not a synced value
      }
    });

    const clientId = syncEngine.getClientId();
    const now = new Date().toISOString();
    const blobRows = Array.from(changes.blobs, ([storeKey, payload]) => ({
      user_id: userId,
      store_key: storeKey,
      payload: storableJson(payload),
      client_id: clientId,
      updated_at: now,
    }));
    const entityBatches = kinds
      .map((kind, i) => {
        const backed = changes.entities.get(kind) ?? [];
        const kept = new Set(backed.map((e) => e.id));
        const live = backed.map((e) => ({
          user_id: userId,
          kind,
          entity_id: e.id,
          payload: storableJson(e) as unknown,
          client_id: clientId,
          deleted: false,
          updated_at: now,
        }));
        const gone = cloudIds[i]
          .filter((id) => !kept.has(id))
          .map((id) => ({
            user_id: userId,
            kind,
            entity_id: id,
            payload: {} as unknown,
            client_id: clientId,
            deleted: true,
            updated_at: now,
          }));
        return { kind, rows: [...live, ...gone] };
      })
      .filter((batch) => batch.rows.length > 0);

    // The blobs in one request first: if it fails, nothing has changed.
    const sendBlobs = async (rows: typeof blobRows) => {
      if (rows.length === 0) return;
      const { error } = await supabase
        .from("user_state")
        .upsert(rows, { onConflict: "user_id,store_key" });
      if (error) throw error;
      changed = true;
    };
    try {
      await sendBlobs(blobRows);
    } catch (err) {
      const fits = (row: { payload: unknown }) =>
        jsonbBytes(JSON.stringify(row.payload)) <= BLOB_PAYLOAD_MAX_BYTES;
      refusedBlobs = blobRows.filter((row) => !fits(row)).map((row) => row.store_key);
      if (!isRefusal(err) || refusedBlobs.length === 0) throw err;
      await sendBlobs(blobRows.filter(fits));
    }
    // Then each kind's upserts and tombstones together, as a push sends them,
    // keeping the server's time for each row.
    const sent = await Promise.allSettled(
      entityBatches.map(async ({ kind, rows }) => {
        const { sent: taken, refused } = await upsertEntityRows(supabase, rows);
        // Deleted since the backup, the account still holds its deletion,
        // which would take it from this browser too after the reload.
        for (const id of refused) {
          const { error } = await supabase
            .from("user_entities")
            .delete()
            .eq("user_id", userId)
            .eq("kind", kind)
            .eq("entity_id", id)
            .eq("deleted", true);
          if (error) throw error;
        }
        refusedIds.set(kind, refused);
        times.set(kind, new Map(taken.map((row) => [row.entity_id, row.updated_at])));
      })
    );
    if (sent.some((r) => r.status === "fulfilled")) changed = true;
    const failed = sent.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[sync] restoring the backup to the account failed", err);
    // Part of it arrived: this page's copy is older than the account's
    // there, so it never syncs again, as after a restore that went through.
    if (changed) holdUntilReload();
    else resumeSync();
    // Part of another file over the one the account held whole: it no
    // longer holds either.
    if (changed && !heldWhole) accountHolds = null;
    // Said by what the account holds now.
    const error = heldWhole
      ? RESTORE_ALREADY_IN_ACCOUNT
      : changed
        ? RESTORE_PARTLY
        : restoredBefore
          ? RESTORE_NOT_RESENT
          : RESTORE_NOT_CHANGED;
    return { ok: false, error };
  }
  // The account is the backup now: what each adapter knew of it is void,
  // and this page's copy must never sync again. Sync stays paused until the
  // reload, whatever happens next.
  holdUntilReload();
  rememberRestoredBlobs(unsent, { add: partial });
  // Edits this browser still had to send went with the copies replaced.
  changes.blobs.forEach((_, storeKey) => clearUnsyncedBlob(storeKey));
  refusedBlobs.forEach((storeKey) => recordUnsyncedBlob(storeKey));
  accountHolds = { userId, keys, partial };
  // This browser's copies are still the ones from before (the caller writes
  // it next), and the old record has the writes waiting before the hold.
  acknowledged = {
    userId,
    kinds: new Map(
      Array.from(changes.entities, ([kind, entities]) => {
        const source = sources.entities.get(kind);
        return [
          kind,
          {
            entities: entities.filter((e) => !refusedIds.get(kind)?.includes(e.id)),
            times: times.get(kind) ?? new Map<string, string>(),
            before: source ? copiesBefore(kind, userId, source) : new Map<string, Set<string>>(),
          },
        ];
      })
    ),
  };
  return { ok: true };
}
