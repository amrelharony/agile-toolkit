/**
 * Server-side workspace backing for MCP-invoked actions.
 *
 * The browser Zustand store (`useWorkspaceStore`) is the source of truth
 * for in-app and agent invocations — those run in the user's tab where
 * the store is hydrated from localStorage + Supabase. MCP requests, by
 * contrast, run server-side (Edge/Node lambda) where the Zustand
 * singleton is a fresh empty workspace on every cold start. Reading or
 * writing it would silently no-op for the actual user.
 *
 * This module exposes the same operations the workspace store offers,
 * but reads/writes Supabase directly via the service-role admin client.
 * The MCP route authenticates via PAT (`verifyBearer`) and supplies the
 * resolved userId, so we already know which row to touch — RLS is
 * bypassed deliberately because the user identity has already been
 * proven by the bearer.
 *
 * Entity collections live in `user_entities` keyed by
 * `(user_id, kind, entity_id)`. Workspace scalars (teamName,
 * maturityLevel) cloud-sync as ONE flat JSON blob in `user_state` keyed
 * by `(user_id, store_key='agile-toolkit:workspace:scalars')` — the same
 * store_key the browser's scalars blob adapter registers (see
 * `registerBlobStore({ storeKey: "agile-toolkit:workspace:scalars" })` in
 * workspace-store.ts). It is NOT the localStorage persist `name`
 * ("agile-toolkit:workspace"), which is browser-local and never written
 * to Supabase.
 *
 * Echo suppression: rows written from here carry `client_id =
 * "server-mcp"` so the browser sync engine's per-tab id check won't
 * confuse them with the user's own local writes.
 *
 * Tool stores (`createPersistedStore` blobs in `user_state`, keyed by
 * "agile-toolkit:<name>") are written only through
 * `serverPatchUserStateBlob`, and only for the keys on
 * `SERVER_WRITABLE_BLOB_KEYS`.
 *
 * Concurrent calls (audit V3 FLOW-01): an MCP `tools/call` runs in a write
 * unit (./write-unit.ts, started by the server-only MCP transport). Inside
 * one, the entity reads note each row's `updated_at`, and the entity writes
 * (`serverUpsertEntity`, `serverDeleteEntity`, `serverBulkUpsertEntities`)
 * are kept until the handler returns, then saved as compare-and-sets on what
 * was read; a row someone else changed meanwhile re-runs the handler instead
 * of being overwritten. A write after the handler has returned (one it
 * didn't await) throws. Outside a unit (the browser, scripts, tests calling
 * these functions directly) every function behaves exactly as it always has.
 * `serverVersionedUpdate` and the blob patches stay immediate (they are
 * compare-and-sets with their own retries); in a unit they first save the
 * writes kept so far, so writes still land in the order the handler made them.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { deleteKudosRow } from "@/lib/kudos/delete-row";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  ABSENT,
  WriteConflictError,
  activeWriteUnit,
  lateWriteError,
  partlySavedMessage,
  sameRowToken,
  writeLabel,
  type PendingWrite,
  type RowToken,
  type WriteUnit,
} from "./write-unit";

// Scalars (teamName, maturityLevel) cloud-sync as one flat blob. This key
// MUST equal the storeKey the browser's scalars blob adapter registers
// (registerBlobStore({ storeKey: "agile-toolkit:workspace:scalars" }) in
// workspace-store.ts). Using the localStorage persist `name`
// ("agile-toolkit:workspace") instead — as this did originally — points
// every MCP scalar read/write at an orphaned user_state row the app never
// syncs, so set_team_name / set_maturity_level silently never reach the UI
// and `get` always reads back null.
const WORKSPACE_SCALARS_STORE_KEY = "agile-toolkit:workspace:scalars";
const SERVER_CLIENT_ID = "server-mcp";

let cachedAdmin: SupabaseClient | null = null;
function admin(): SupabaseClient {
  if (cachedAdmin) return cachedAdmin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "[server-store] SUPABASE_SERVICE_ROLE_KEY not configured — MCP write actions cannot reach the database."
    );
  }
  cachedAdmin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return cachedAdmin;
}

/** Convert a `defineCrudActions` toolId ("workspace.sprint") to the
 *  entity kind used in user_entities ("workspace:sprint").
 *
 *  The toolId suffix is snake_case but the browser sync engine registers
 *  collections under camelCase kinds (see `registerCollection` in
 *  workspace-store.ts — e.g. "workspace:daciDecision"). We camelCase the
 *  suffix here so MCP server-side writes land on the same `kind` the
 *  browser hydrates from, making MCP→browser round-trip work. Single-word
 *  suffixes (sprint, risk, okr…) are unaffected. */
export function kindFromToolId(toolId: string): string {
  if (!toolId.startsWith("workspace.")) return toolId;
  const suffix = toolId
    .slice("workspace.".length)
    .replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
  return `workspace:${suffix}`;
}

/* ── The write unit's side of server-store (audit V3 FLOW-01) ───────── */

type EntityRow = { entity_id: string; payload: unknown; deleted: boolean; updated_at: string };

/**
 * The open unit of the MCP call this runs in, if any, with this module's
 * commit attached. A read after the call's handler returned reads as
 * outside a unit.
 */
function unitHere(): WriteUnit | undefined {
  const unit = activeWriteUnit();
  if (!unit || unit.closed) return undefined;
  unit.committer = commitPending;
  return unit;
}

/**
 * unitHere, for a write to `what`: a write after the call's handler returned
 * throws rather than going straight to the database, unchecked.
 */
function unitForWrite(what: string): WriteUnit | undefined {
  if (activeWriteUnit()?.closed) throw lateWriteError(what);
  return unitHere();
}

const tokenOf = (row: { updated_at: string; deleted: boolean } | null | undefined): RowToken =>
  row ? { exists: true, updatedAt: row.updated_at, deleted: row.deleted } : ABSENT;

/** A JSON copy: what the database would store and hand back. */
const jsonCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A list's rows with this unit's own pending writes of the kind laid over them. */
function withPending<T>(unit: WriteUnit, userId: string, kind: string, rows: EntityRow[]): T[] {
  const pending = new Map(unit.pendingOfKind(userId, kind).map((w) => [w.id, w]));
  const listed: Array<{ id: string; payload: unknown }> = [];
  for (const row of rows) {
    const w = pending.get(row.entity_id);
    pending.delete(row.entity_id);
    if (w ? !w.deleted : !row.deleted) {
      listed.push({ id: row.entity_id, payload: w ? jsonCopy(w.payload) : row.payload });
    }
  }
  // New rows of this call, where the database's entity_id order would put them.
  const added = Array.from(pending.values())
    .filter((w) => !w.deleted)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: T[] = [];
  let i = 0;
  for (const w of added) {
    while (i < listed.length && listed[i].id < w.id) out.push(listed[i++].payload as T);
    out.push(jsonCopy(w.payload) as T);
  }
  while (i < listed.length) out.push(listed[i++].payload as T);
  return out;
}

/**
 * The rows these writes will replace, as they are now: one read per kind and
 * 100 ids, and one per id an `.in()` list can't carry (UNLISTABLE_ID).
 */
async function rowsNow(
  c: SupabaseClient,
  writes: readonly PendingWrite[]
): Promise<Map<PendingWrite, EntityRow | null>> {
  const out = new Map<PendingWrite, EntityRow | null>();
  const groups = new Map<string, PendingWrite[]>();
  for (const w of writes) {
    const key = `${w.userId}\u0000${w.kind}`;
    const group = groups.get(key);
    if (group) group.push(w);
    else groups.set(key, [w]);
  }
  for (const group of Array.from(groups.values())) {
    const { userId, kind } = group[0];
    const found = new Map<string, EntityRow>();
    const rows = () =>
      c
        .from("user_entities")
        .select("entity_id, payload, deleted, updated_at")
        .eq("user_id", userId)
        .eq("kind", kind);
    const listable = group.filter((w) => !UNLISTABLE_ID.test(w.id)).map((w) => w.id);
    for (let i = 0; i < listable.length; i += 100) {
      const { data, error } = await rows().in("entity_id", listable.slice(i, i + 100));
      if (error) throw error;
      for (const row of (data ?? []) as unknown as EntityRow[]) found.set(row.entity_id, row);
    }
    for (const w of group.filter((w) => UNLISTABLE_ID.test(w.id))) {
      const { data, error } = await rows().eq("entity_id", w.id).maybeSingle();
      if (error) throw error;
      if (data) found.set(w.id, data as unknown as EntityRow);
    }
    for (const w of group) out.set(w, found.get(w.id) ?? null);
  }
  return out;
}

/**
 * Ids an `.in()` list can't carry: postgrest-js quotes a value with a comma
 * or parenthesis in it but escapes nothing, so PostgREST reads a quote or
 * backslash in an id as part of the list's syntax and matches another id
 * (or none). rowsNow reads such rows one by one, with `.eq`.
 */
const UNLISTABLE_ID = /["\\]/;

type Planned = { w: PendingWrite; before: EntityRow | null };
type Done = Planned & { after: string };

const entityRow = (w: PendingWrite) => ({
  user_id: w.userId,
  kind: w.kind,
  entity_id: w.id,
  payload: w.payload,
  client_id: SERVER_CLIENT_ID,
  deleted: w.deleted,
  // Re-stamped by the touch_sync_updated_at trigger.
  updated_at: new Date().toISOString(),
});

/** One row, only if it is still the one read: its new updated_at, or a conflict. */
async function casUpdateRow(
  c: SupabaseClient,
  p: Planned & { before: EntityRow }
): Promise<string> {
  const { data, error } = await c
    .from("user_entities")
    .update({
      payload: p.w.payload,
      client_id: SERVER_CLIENT_ID,
      deleted: p.w.deleted,
      updated_at: new Date().toISOString(), // re-stamped by the trigger
    })
    .eq("user_id", p.w.userId)
    .eq("kind", p.w.kind)
    .eq("entity_id", p.w.id)
    .eq("updated_at", p.before.updated_at)
    .select("entity_id, updated_at");
  if (error) throw error;
  const rows = (data ?? []) as Array<{ updated_at: string }>;
  if (rows.length !== 1) throw new WriteConflictError(writeLabel(p.w));
  return rows[0].updated_at;
}

/**
 * Put back what a failed commit wrote, newest first: each row to what it was
 * before (a row that wasn't there becomes a tombstone), and only while it is
 * still our own write. Returns the writes it could not put back: someone
 * wrote over them already, so undoing them would lose that newer change.
 */
async function undoWrites(c: SupabaseClient, done: readonly Done[]): Promise<PendingWrite[]> {
  const stuck: PendingWrite[] = [];
  for (const d of [...done].reverse()) {
    try {
      const { data, error } = await c
        .from("user_entities")
        .update({
          payload: d.before ? d.before.payload : {},
          client_id: SERVER_CLIENT_ID,
          deleted: d.before ? d.before.deleted : true,
          updated_at: new Date().toISOString(), // re-stamped by the trigger
        })
        .eq("user_id", d.w.userId)
        .eq("kind", d.w.kind)
        .eq("entity_id", d.w.id)
        .eq("updated_at", d.after)
        .select("entity_id");
      if (error || !data || data.length !== 1) stuck.push(d.w);
    } catch {
      stuck.push(d.w);
    }
  }
  return stuck;
}

/**
 * Save a unit's pending writes (the unit's committer; also run before a
 * blob patch or versioned update inside a unit, see flushBeforeImmediate).
 *
 * 1. Read every row about to be written. One whose token differs from the
 *    one the unit read means another write landed since, and one the unit
 *    read at two versions can't be checked against either: both are a
 *    WriteConflictError, nothing written.
 * 2. Write them in a fixed order (kind, then id): rows that aren't there in
 *    one insert per kind (a duplicate key, 23505, is a conflict and inserts
 *    none of them), then the others one at a time, each as an update on the
 *    updated_at read in step 1. A row this unit never read (a new id) is
 *    checked against step 1 alone. Two calls that read the same rows meet
 *    at the first statement, so the one that loses has written nothing.
 * 3. A conflict or error after something was written puts the written rows
 *    back (undoWrites), so a conflict still leaves nothing and the handler
 *    can run again. A row it can't put back, because someone already wrote
 *    over it, stays and is named in the error, with the rows not saved;
 *    calling again would then apply this call twice, so it says to read
 *    first.
 */
async function commitPending(unit: WriteUnit): Promise<void> {
  const writes = unit.takePending();
  if (writes.length === 0) return;
  const c = admin();
  const labels = writes.map(writeLabel);

  const now = await rowsNow(c, writes);
  const plan: Planned[] = writes.map((w) => {
    const before = now.get(w) ?? null;
    const expected = unit.expected(w.userId, w.kind, w.id);
    const changed = expected && !sameRowToken(expected, tokenOf(before));
    if (changed || unit.hasMoved(w.userId, w.kind, w.id)) {
      const conflict = new WriteConflictError(writeLabel(w));
      conflict.unsaved = labels;
      throw conflict;
    }
    return { w, before };
  });

  const done: Done[] = [];
  try {
    const kinds = Array.from(new Set(plan.map((p) => `${p.w.userId}\u0000${p.w.kind}`)));
    for (const k of kinds) {
      const group = plan.filter((p) => `${p.w.userId}\u0000${p.w.kind}` === k);
      const fresh = group.filter((p) => !p.before);
      if (fresh.length > 0) {
        const { data, error } = await c
          .from("user_entities")
          .insert(fresh.map((p) => entityRow(p.w)))
          .select("entity_id, updated_at");
        if (error) {
          if ((error as { code?: string }).code === "23505") {
            throw new WriteConflictError(
              fresh.length === 1 ? writeLabel(fresh[0].w) : `${fresh[0].w.kind} (a new row)`
            );
          }
          throw error;
        }
        const stamps = new Map(
          ((data ?? []) as Array<{ entity_id: string; updated_at: string }>).map((r) => [
            r.entity_id,
            r.updated_at,
          ])
        );
        for (const p of fresh) done.push({ ...p, after: stamps.get(p.w.id) ?? "" });
      }
      // One at a time, in order: two calls that read the same rows meet at
      // the first of them, and the one that loses there has written nothing.
      // (Sent together, each could win one row and lose another, and both
      // would undo and run again in step, until both gave up.)
      for (const p of group) {
        if (p.before) done.push({ ...p, after: await casUpdateRow(c, { ...p, before: p.before }) });
      }
    }
  } catch (err) {
    const stuck = done.length > 0 ? await undoWrites(c, done) : [];
    const kept = stuck.map(writeLabel);
    unit.saved.push(...kept);
    const unsaved = labels.filter((l) => !kept.includes(l));
    if (err instanceof WriteConflictError) {
      err.unsaved = unsaved;
      throw err;
    }
    // A database error: as before when nothing of the call is saved.
    if (unit.saved.length === 0) throw err;
    // eslint-disable-next-line no-console
    console.error("[server-store] a write unit's commit failed after part of it was saved:", err);
    throw new Error(partlySavedMessage(unit.saved, unsaved, "saving the rest failed"));
  }

  for (const d of done) {
    unit.wrote(d.w.userId, d.w.kind, d.w.id, {
      exists: true,
      updatedAt: d.after,
      deleted: d.w.deleted,
    });
  }
  unit.saved.push(...labels);
}

/**
 * Inside a unit, before a write that saves at once (a blob patch, a
 * versioned update): save the writes kept so far, so the database sees the
 * handler's writes in the order it made them. A failure here sticks to the
 * unit, so a handler that catches it can't go on as if its writes were saved.
 */
async function flushBeforeImmediate(unit: WriteUnit): Promise<void> {
  if (unit.failed) throw unit.failed.error;
  try {
    await commitPending(unit);
  } catch (err) {
    unit.failed = { error: err };
    throw err;
  }
}

/* ── Entities ─────────────────────────────────────────────────────────── */

/** Paginated list of all non-deleted entities of a given kind. */
export async function serverListEntities<T extends { id: string }>(
  userId: string,
  kind: string
): Promise<T[]> {
  const unit = unitHere();
  const c = admin();
  const out: T[] = [];
  const seen: EntityRow[] = [];
  const PAGE = 1000;
  let lastSeenId: string | null = null;
  for (;;) {
    let q = c
      .from("user_entities")
      // In a unit the token comes too (FLOW-01); outside one, the same read as always.
      .select(unit ? "entity_id, payload, deleted, updated_at" : "entity_id, payload, deleted")
      .eq("user_id", userId)
      .eq("kind", kind)
      .order("entity_id", { ascending: true })
      .limit(PAGE);
    if (lastSeenId !== null) q = q.gt("entity_id", lastSeenId);
    const { data, error } = await q;
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const row of data as unknown as EntityRow[]) {
      if (unit) {
        unit.noteRow(userId, kind, row.entity_id, tokenOf(row));
        seen.push(row);
      } else if (!row.deleted) out.push(row.payload as T);
    }
    lastSeenId = (data[data.length - 1] as unknown as { entity_id: string }).entity_id;
    if (data.length < PAGE) break;
  }
  if (!unit) return out;
  unit.noteListed(userId, kind);
  return withPending<T>(unit, userId, kind, seen);
}

/** Fetch a single entity by id; returns null on missing OR deleted. */
export async function serverGetEntity<T extends { id: string }>(
  userId: string,
  kind: string,
  id: string
): Promise<T | null> {
  const unit = unitHere();
  // Read-your-writes: this call's own pending write of the row, if any.
  const pending = unit?.pendingWrite(userId, kind, id);
  if (pending) return pending.deleted ? null : jsonCopy(pending.payload as T);
  const { data, error } = await admin()
    .from("user_entities")
    .select(unit ? "payload, deleted, updated_at" : "payload, deleted")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("entity_id", id)
    .maybeSingle();
  if (error) throw error;
  const row = data as unknown as EntityRow | null;
  if (unit) unit.noteRow(userId, kind, id, tokenOf(row));
  if (!row || row.deleted) return null;
  return row.payload as T;
}

export async function serverUpsertEntity<T extends { id: string }>(
  userId: string,
  kind: string,
  entity: T
): Promise<void> {
  const unit = unitForWrite(writeLabel({ kind, id: entity.id }));
  if (unit) {
    unit.buffer({ userId, kind, id: entity.id, payload: jsonCopy(entity), deleted: false });
    return;
  }
  const { error } = await admin().from("user_entities").upsert(
    {
      user_id: userId,
      kind,
      entity_id: entity.id,
      payload: entity,
      client_id: SERVER_CLIENT_ID,
      deleted: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,kind,entity_id" }
  );
  if (error) throw error;
}

/**
 * Optimistic-concurrency read-modify-write for a single entity (audit
 * MEDIUM). Reads the row, applies `mutate`, and writes back ONLY if the
 * row's `updated_at` is unchanged since the read (compare-and-set). On a
 * lost race it re-reads and re-applies `mutate` against the fresh row, so
 * a concurrent writer (the user's browser push, or another agent call)
 * that touched a DIFFERENT field is never clobbered.
 *
 * `updated_at` is the server-side CAS token (a top-level column, always
 * present and exact). `mutate` is responsible for bumping the payload's
 * `version` — the cross-layer LWW token the browser store also honours —
 * so a realtime-delivered row carries a monotonic version and a later
 * stale browser write is rejected by `upsertModel`'s guard.
 *
 * Returns the written payload, or null if the entity is missing/deleted.
 * Throws after `maxAttempts` unresolved conflicts (a hot row under
 * sustained contention — vanishingly rare in the single-user model).
 *
 * In an MCP write unit it still writes at once, after saving the unit's
 * pending writes (flushBeforeImmediate), and the unit records it as saved.
 */
export async function serverVersionedUpdate<T extends { id: string; version?: number }>(
  userId: string,
  kind: string,
  id: string,
  mutate: (current: T) => T,
  maxAttempts = 5
): Promise<T | null> {
  const unit = unitForWrite(writeLabel({ kind, id }));
  if (unit) await flushBeforeImmediate(unit);
  const c = admin();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { data, error } = await c
      .from("user_entities")
      .select("payload, updated_at, deleted")
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("entity_id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data || (data as { deleted: boolean }).deleted) return null;
    const row = data as { payload: T; updated_at: string };
    const baseVersion = row.payload.version ?? 0;
    const next = { ...mutate(row.payload), version: baseVersion + 1 };
    const { data: updated, error: upErr } = await c
      .from("user_entities")
      .update({
        payload: next,
        client_id: SERVER_CLIENT_ID,
        deleted: false,
        // The `touch_sync_updated_at` BEFORE-UPDATE trigger (migration 0005)
        // re-stamps updated_at := now() server-side, so this value is a no-op
        // placeholder — the DB owns the token. That server now() (microsecond,
        // monotonic) + row-level locking is what makes the CAS sound: under
        // READ COMMITTED a second concurrent writer's `.eq("updated_at", …)`
        // below is re-evaluated against the first writer's committed value and
        // misses, so it re-reads and retries rather than clobbering.
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("entity_id", id)
      .eq("updated_at", row.updated_at) // CAS: only if no one wrote since our read
      .select(unit ? "entity_id, updated_at" : "entity_id");
    if (upErr) throw upErr;
    if (updated && updated.length === 1) {
      if (unit) {
        const stamp = (updated[0] as unknown as { updated_at: string }).updated_at;
        unit.wrote(userId, kind, id, { exists: true, updatedAt: stamp, deleted: false });
        unit.saved.push(writeLabel({ kind, id }));
      }
      return next;
    }
    // Lost the race — another writer advanced updated_at. Re-read & retry.
  }
  throw new Error(
    `[server-store] versioned update for ${kind}/${id} did not converge after ${maxAttempts} attempts`
  );
}

/** Soft-delete (tombstone) so other devices reconcile correctly via the
 *  same sync engine path browser writes go through. */
export async function serverDeleteEntity(userId: string, kind: string, id: string): Promise<void> {
  const unit = unitForWrite(writeLabel({ kind, id }));
  if (unit) {
    unit.buffer({ userId, kind, id, payload: {}, deleted: true });
    return;
  }
  const { error } = await admin().from("user_entities").upsert(
    {
      user_id: userId,
      kind,
      entity_id: id,
      payload: {},
      client_id: SERVER_CLIENT_ID,
      deleted: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,kind,entity_id" }
  );
  if (error) throw error;
}

/**
 * Tombstone every entity of these kinds that belongs to a record just
 * deleted: the ones whose payload names it (`field`, such as a whiteboard
 * object's boardId). One statement, so a board with hundreds of objects goes
 * as fast as an empty one, and none needs reading first.
 *
 * In an MCP write unit it saves at once, after the writes kept so far: await
 * the record's own delete first, and a conflict on it leaves its contents
 * alone. Doing it twice changes nothing.
 */
export async function serverDeleteContents(
  userId: string,
  kinds: readonly string[],
  field: string,
  value: string
): Promise<void> {
  const what = `everything in ${value} (${kinds.join(", ")})`;
  const unit = unitForWrite(what);
  if (unit) await flushBeforeImmediate(unit);
  const { error } = await admin()
    .from("user_entities")
    .update({
      payload: {},
      client_id: SERVER_CLIENT_ID,
      deleted: true,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .in("kind", kinds)
    .eq(`payload->>${field}`, value)
    .eq("deleted", false);
  if (error) throw error;
  unit?.saved.push(what);
}

/**
 * Delete a kudos from the `kudos` table, which holds a second copy of the
 * wall for the header's Recent kudos and for guests' cards. Saves at once;
 * doing it twice changes nothing, so a call that runs again may repeat it.
 */
export async function serverDeleteKudosRow(userId: string, id: string): Promise<void> {
  const unit = unitForWrite(`kudos ${id}`);
  if (unit) await flushBeforeImmediate(unit);
  const error = await deleteKudosRow(admin(), userId, id);
  if (error) throw error;
}

/**
 * Upsert many entities: outside an MCP write unit in one network
 * round-trip; inside one they are kept like any write and saved when the
 * handler returns, one row at a time (see commitPending).
 */
export async function serverBulkUpsertEntities<T extends { id: string }>(
  userId: string,
  kind: string,
  entities: T[]
): Promise<void> {
  if (entities.length === 0) return;
  const unit = unitForWrite(
    entities.length === 1
      ? writeLabel({ kind, id: entities[0].id })
      : `${entities.length} rows of ${kind}`
  );
  if (unit) {
    for (const e of entities) {
      unit.buffer({ userId, kind, id: e.id, payload: jsonCopy(e), deleted: false });
    }
    return;
  }
  const now = new Date().toISOString();
  const rows = entities.map((e) => ({
    user_id: userId,
    kind,
    entity_id: e.id,
    payload: e,
    client_id: SERVER_CLIENT_ID,
    deleted: false,
    updated_at: now,
  }));
  const { error } = await admin()
    .from("user_entities")
    .upsert(rows, { onConflict: "user_id,kind,entity_id" });
  if (error) throw error;
}

/**
 * Fetch the workspace scalar blob from user_state. Returns an empty
 * object when the user has never written anything (first-touch).
 *
 * The blob adapter stores a FLAT `{ teamName, maturityLevel }` payload
 * (workspace-store.ts getSnapshot), so we return it as-is.
 */
export async function serverGetWorkspaceBlob(userId: string): Promise<Record<string, unknown>> {
  const { data, error } = await admin()
    .from("user_state")
    .select("payload")
    .eq("user_id", userId)
    .eq("store_key", WORKSPACE_SCALARS_STORE_KEY)
    .maybeSingle();
  if (error) throw error;
  const payload = (data as { payload?: unknown } | null)?.payload;
  if (!payload || typeof payload !== "object") return {};
  return payload as Record<string, unknown>;
}

/**
 * A tool's cloud-synced `usePersisted` blob (a `user_state` row by its
 * store key, e.g. "agile-toolkit:dod-builder"), or null when the user has
 * none. Agents read a tool that hasn't moved into the workspace; a tool on
 * SERVER_WRITABLE_BLOB_KEYS is written with serverPatchUserStateBlob.
 */
export async function serverGetUserStateBlob(
  userId: string,
  storeKey: string
): Promise<unknown | null> {
  const { data, error } = await admin()
    .from("user_state")
    .select("payload")
    .eq("user_id", userId)
    .eq("store_key", storeKey)
    .maybeSingle();
  if (error) throw error;
  return (data as { payload?: unknown } | null)?.payload ?? null;
}

/**
 * Tool stores the server may write: `createPersistedStore` keys
 * ("agile-toolkit:<name>") whose page applies a remote row. Never a core
 * store or a moved store's old blob.
 *
 * An allow list, not a pattern: "agile-toolkit:workspace" (browser-local),
 * ":workspace:scalars" (serverPatchWorkspaceBlob's own row), ":history",
 * ":llm" and the old DoD Builder blob ("agile-toolkit:dod-builder",
 * DOD_LEGACY_KEY, kept as a backup since its data moved into the workspace)
 * all look like tool keys. A tool joins when its MCP write verbs move onto
 * `serverPatchUserStateBlob`, one key per line.
 */
export const SERVER_WRITABLE_BLOB_KEYS: readonly string[] = [
  "agile-toolkit:card-decks", // CARD_DECKS_STORE_KEY: deal, shuffle and add_card (P2.0c)
  "agile-toolkit:relative-sizing", // RELATIVE_SIZING_STORE_KEY: create_board, place, set_bucket_points and apply_sizes (P2.1)
  // Phase 44, the tools plan's phase 3
  "agile-toolkit:feedback-studio", // FEEDBACK_STUDIO_STORE_KEY: save_note, set_up_round and log_counts (P3.3)
  "agile-toolkit:know-each-other", // KNOW_STORE_KEY: set_prompts (P3.4)
  "agile-toolkit:flow-games", // FLOW_GAMES_STORE_KEY: start_run and record_round (P3.9)
  "agile-toolkit:icebreaker-games", // ICEBREAKER_GAMES_STORE_KEY: add_lines (P3.9)
];

/**
 * The most a server blob write may grow a row to (half the database's 1 MB
 * cap on `user_state.payload`). It lives in lib/stores/workspace-types.ts, so
 * a tool store's size check never imports this file, which loads the
 * Supabase client; re-exported here for the server's callers.
 */
export { USER_STATE_BLOB_MAX_BYTES };

/** What `serverPatchUserStateBlob` did: wrote `payload`, or wrote nothing and why. */
export type BlobPatchResult<T> =
  | { written: true; payload: T }
  | { written: false; reason: "unchanged" | "too_large" };

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/**
 * The compare-and-set loop every `user_state` write goes through. Reads the
 * row, runs `mutate` on its payload (null when there is no row), and writes
 * the result back:
 * - no row: insert. If a concurrent writer beats us to it, the
 *   (user_id, store_key) primary key refuses our insert (23505) and we loop
 *   to take the update path instead;
 * - a row: update ONLY if its `updated_at` is unchanged since the read (the
 *   `touch_sync_updated_at` trigger re-stamps it on every write, so it is the
 *   CAS token). Zero rows back means another writer got there first: re-read
 *   and run `mutate` again on the winner's payload.
 * `mutate` returning null writes nothing ("unchanged"); a result over
 * `maxBytes` that is also bigger than the row it read writes nothing
 * ("too_large"), while one that doesn't grow the row is written. Throws after
 * `maxAttempts` lost races (a hot row under sustained contention: vanishingly
 * rare for one user).
 *
 * In an MCP write unit it still writes at once, after saving the unit's
 * pending entity writes (flushBeforeImmediate), so a verb that saves a row
 * and then stamps its blob (Feedback Studio's log_counts, Maturity's level,
 * Relative Sizing's apply_sizes) saves them in that order, as before; a
 * written blob is recorded as saved, so a later conflict can't re-run the
 * verb and patch the blob twice.
 */
async function casUserState<T>(
  userId: string,
  storeKey: string,
  mutate: (current: unknown | null) => T | null,
  maxAttempts: number,
  { maxBytes = Infinity, what }: { maxBytes?: number; what: string }
): Promise<BlobPatchResult<T>> {
  const unit = unitForWrite(storeKey);
  if (unit) await flushBeforeImmediate(unit);
  const written = (payload: T): BlobPatchResult<T> => {
    unit?.saved.push(storeKey);
    return { written: true, payload };
  };
  const c = admin();
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const { data, error: readErr } = await c
      .from("user_state")
      .select("payload, updated_at")
      .eq("user_id", userId)
      .eq("store_key", storeKey)
      .maybeSingle();
    if (readErr) throw readErr;

    const row = data as { payload?: unknown; updated_at: string } | null;
    const current = row?.payload ?? null;
    const next = mutate(current);
    if (next === null) return { written: false, reason: "unchanged" };
    if (maxBytes !== Infinity) {
      const nextBytes = jsonBytes(next);
      // Refuse only a write that is over the cap AND bigger than the row we
      // read. The browser has no cap of its own below the database's, so a
      // row can already be over ours; a write that doesn't grow it (a
      // shuffle that clears a round) is left to the database's own check,
      // just like the page's save. The row is measured only when needed,
      // and again on every attempt, since a lost race brings a new row.
      if (nextBytes > maxBytes && nextBytes > (row ? jsonBytes(current) : 0)) {
        return { written: false, reason: "too_large" };
      }
    }

    if (!row) {
      const { error: insErr } = await c.from("user_state").insert({
        user_id: userId,
        store_key: storeKey,
        payload: next,
        client_id: SERVER_CLIENT_ID,
      });
      if (!insErr) return written(next);
      if ((insErr as { code?: string }).code !== "23505") throw insErr;
      continue;
    }

    const { data: updated, error: upErr } = await c
      .from("user_state")
      .update({
        payload: next,
        client_id: SERVER_CLIENT_ID,
        // Re-stamped server-side by the touch_sync_updated_at trigger.
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("store_key", storeKey)
      .eq("updated_at", row.updated_at) // CAS: only if no one wrote since our read
      .select("store_key");
    if (upErr) throw upErr;
    if (updated && updated.length === 1) return written(next);
    // Lost the race — another writer advanced updated_at. Re-read & retry.
  }
  throw new Error(`[server-store] ${what} did not converge after ${maxAttempts} attempts`);
}

/**
 * Patch fields into the workspace scalar blob. Reads → merges → writes a
 * flat `{ teamName, maturityLevel }` blob, matching the shape the browser
 * scalars blob adapter reads (its setSnapshot pulls those keys directly).
 * `client_id = "server-mcp"` so the browser sync engine applies the write
 * rather than treating it as an echo of its own.
 *
 * Compare-and-set (audit M-3): the blob holds multiple independent fields,
 * so a plain read-merge-write loses data under concurrency — a single MCP
 * batch `[set_team_name, set_maturity_level]` dispatches both handlers in
 * parallel; each reads the same base, merges only its own field, and the
 * later write drops the other field. The CAS guard (`.eq("updated_at", …)` on
 * the value we read, re-stamped server-side by the touch trigger) makes the
 * losing writer re-read the winner's blob and merge onto it instead.
 */
export async function serverPatchWorkspaceBlob(
  userId: string,
  patch: Record<string, unknown>,
  maxAttempts = 5
): Promise<void> {
  await casUserState(
    userId,
    WORKSPACE_SCALARS_STORE_KEY,
    (current) => ({ ...asObject(current), ...patch }),
    maxAttempts,
    { what: "workspace blob patch" }
  );
}

/**
 * Write a tool store's cloud blob from the server: Amr's MCP write verbs for
 * a tool that keeps a `createPersistedStore`, with the same compare-and-set
 * as the workspace scalars. Only for keys on `SERVER_WRITABLE_BLOB_KEYS`; any
 * other key throws before a database call.
 *
 * The contract for `mutate`:
 * - it is pure, and runs again on the fresh payload when the write loses a
 *   race (capture the verb's answer in a closure: the last run wins);
 * - it gets null when the user has no row yet;
 * - it returns the WHOLE flat blob, normalised by the store's own
 *   normaliser, with every key of the store's initial state (the browser's
 *   setSnapshot keeps only known keys and merges), or null to write nothing
 *   (an honest refusal: say why in the verb's answer).
 *
 * Open tabs pick the row up over realtime, because its `client_id` is not
 * theirs. Known limit: a tab whose store changed and hasn't pushed yet
 * (mid-debounce) ignores the remote row (BUG-S14 guard) and pushes its own
 * snapshot over it, as with the workspace scalars; a converted verb's
 * description says so.
 *
 * Returns `{written: true, payload}`, or `{written: false, reason}` for
 * "unchanged" (`mutate` returned null) and "too_large" (over `maxBytes`,
 * default `USER_STATE_BLOB_MAX_BYTES`, and bigger than the row it would
 * replace). A write that doesn't grow the row is never "too_large", even on a
 * row the browser already saved past the cap, because the page could save it
 * too. Never refuse a write only because it came over MCP.
 */
export async function serverPatchUserStateBlob<T extends object>(
  userId: string,
  storeKey: string,
  mutate: (current: unknown | null) => T | null,
  opts: { maxAttempts?: number; maxBytes?: number } = {}
): Promise<BlobPatchResult<T>> {
  if (!SERVER_WRITABLE_BLOB_KEYS.includes(storeKey)) {
    throw new Error(
      `[server-store] "${storeKey}" is not a server-writable tool store (SERVER_WRITABLE_BLOB_KEYS)`
    );
  }
  const { maxAttempts = 5, maxBytes = USER_STATE_BLOB_MAX_BYTES } = opts;
  return casUserState(
    userId,
    storeKey,
    (current) => {
      const next = mutate(current);
      if (next !== null && (typeof next !== "object" || Array.isArray(next))) {
        throw new Error(
          `[server-store] blob patch for ${storeKey} must return the store's whole blob as an object`
        );
      }
      return next;
    },
    maxAttempts,
    { maxBytes, what: `blob patch for ${storeKey}` }
  );
}

/**
 * Compute the next z-index for an object on a board, server-side.
 * Equivalent to `max(z) + 1` across all non-deleted whiteboardObjects
 * with the matching boardId. Used by canvas action mcpHandlers.
 *
 * Doesn't use a SQL MAX() because boardId lives inside the JSON
 * payload — we'd need a GIN-indexed jsonb_path expression. For an MCP-
 * served board with realistic object counts (<10k), a single
 * pagination pass and in-memory max is acceptable.
 */
export async function serverNextZForBoard(userId: string, boardId: string): Promise<number> {
  const all = await serverListEntities<{ id: string; boardId: string; z: number }>(
    userId,
    "workspace:whiteboardObject"
  );
  let max = 0;
  for (const o of all) {
    if (o.boardId !== boardId) continue;
    if (typeof o.z === "number" && o.z > max) max = o.z;
  }
  return max + 1;
}

export { WORKSPACE_SCALARS_STORE_KEY, SERVER_CLIENT_ID };
