"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { syncEngine } from "./engine";
import { registeredBackupSources } from "./register";
import { rememberRestoredBlobs } from "./restored-blobs";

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
 * this browser's copy isn't written and sync resumes: after a failure part
 * way, the browser then follows what the account took, and restoring the
 * file again finishes the job.
 *
 * Once a restore has gone through, this page never syncs again
 * (syncEngine.holdUntilReload): its copy is older than the account's. So if
 * writing this browser then fails and the file is restored again in the
 * same page, a failure of that second try leaves sync paused too, and says
 * the account still has the earlier restore.
 *
 * A blob key the account has and the backup lacks is left alone: the app
 * can't tell what an unloaded tool starts from.
 */

export const RESTORE_NOT_SYNCING =
  "Your account isn't syncing right now, so nothing was restored. Try again in a moment.";
export const RESTORE_UNREADABLE = "Part of this backup can't be read, so nothing was restored.";
export const RESTORE_NOT_CHANGED =
  "The backup couldn't reach your account, so nothing was restored. Your account and this browser are unchanged. Check your connection and try again.";
export const RESTORE_PARTLY =
  "Only part of the backup reached your account. Restore the file again to finish.";
/** Nothing reached the account, which still has a restore this page made before. */
export const RESTORE_NOT_RESENT =
  "The backup couldn't reach your account this time. Your account still has the backup you restored before, but this browser doesn't have it yet. Check your connection, then restore the file again. Until this page reloads, changes made on it won't reach your account.";

export type AccountRestoreResult = { ok: true } | { ok: false; error: string };

type Entity = { id: string };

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
 * to show, this browser's copy unwritten and sync running again, unless an
 * earlier restore in this page went through: then sync stays paused.
 *
 * A partial file (made while storage couldn't be read, lib/data/backup.ts)
 * speaks only for the keys it holds: a store whose key it lacks is left
 * as the account has it, never emptied.
 */
export async function restoreBackupToAccount(
  keys: Readonly<Record<string, string>>,
  { partial = false }: { partial?: boolean } = {}
): Promise<AccountRestoreResult> {
  const sources = registeredBackupSources();
  if (!syncEngine.session() || sources.entities.size === 0) {
    return { ok: false, error: RESTORE_NOT_SYNCING };
  }

  // Read the file before anything is paused or sent.
  const read = reader(keys);
  let changes: ChangeSet;
  try {
    changes = changeSetFrom(read, sources, (key) => partial && !(key in keys));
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

  // An earlier restore in this page already replaced the account. Its sync
  // is held for the reload (resume() does nothing), and a failure now leaves
  // the account with that restore, not unchanged.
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
  let changed = false;
  let unsent: string[] = [];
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
      payload,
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
          payload: e as unknown,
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
        return [...live, ...gone];
      })
      .filter((rows) => rows.length > 0);

    // The blobs in one request first: if it fails, nothing has changed.
    if (blobRows.length > 0) {
      const { error } = await supabase
        .from("user_state")
        .upsert(blobRows, { onConflict: "user_id,store_key" });
      if (error) throw error;
      changed = true;
    }
    // Then each kind's upserts and tombstones together, as a push sends them.
    const sent = await Promise.allSettled(
      entityBatches.map(async (rows) => {
        const { error } = await supabase
          .from("user_entities")
          .upsert(rows, { onConflict: "user_id,kind,entity_id" });
        if (error) throw error;
      })
    );
    if (sent.some((r) => r.status === "fulfilled")) changed = true;
    const failed = sent.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[sync] restoring the backup to the account failed", err);
    resumeSync();
    const error = changed
      ? RESTORE_PARTLY
      : restoredBefore
        ? RESTORE_NOT_RESENT
        : RESTORE_NOT_CHANGED;
    return { ok: false, error };
  }
  // The account is the backup now: what each adapter knew of it is void,
  // and this page's copy must never sync again. Sync stays paused until the
  // reload, whatever happens next.
  syncEngine.holdUntilReload();
  rememberRestoredBlobs(unsent, { add: partial });
  return { ok: true };
}
