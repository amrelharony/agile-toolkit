/**
 * What the cloud last acknowledged for each synced entity, kept across page
 * loads (entity-adapter.ts).
 *
 * The entity adapter's `lastPushed` map (id -> the JSON the server holds)
 * lives in memory, so every page load starts without it. The first pull
 * then could not tell a clean cached copy that another device or an MCP
 * agent has since changed in the cloud from an edit made here and never
 * sent. It kept both, and the stale copy was uploaded over the newer cloud
 * row. This record keeps, per signed-in user and entity kind, each id's
 * acknowledged `updated_at` and a hash of the acknowledged JSON. On the
 * first pull after a load, a cached entity that still hashes to its record
 * is a clean copy and takes the cloud row; one that differs was edited here
 * and is kept and pushed, as before.
 *
 * It is written when a push is acknowledged and after a pull or a realtime
 * row is applied, never per local change: markDirty runs on every frame of
 * a canvas drag.
 *
 * The copies it describes are saved first. A big workspace is written at a
 * pause (lib/stores/paced-storage), so its write can still be waiting when
 * the server answers. Stored ahead of it, on a page the system then kills,
 * the record described copies this browser never saved, and the next load
 * took the older ones it did have for edits made here and sent them over the
 * account's. So a write still waiting goes out before the record does.
 *
 * An owner's restore stores one too (restore-account.ts), for the copies it
 * put in the account. Until each page reloads, this page and the other tabs
 * of this browser still hold the copies from before it, and any of them can
 * save those over the restored ones. So a restore's record also names the
 * copies from before it (`was`): one of those found on the next load is no
 * edit made here either, and takes the account's row.
 *
 * Only until a pull reads the account. A page whose pull went through holds
 * the account's copy of each item (or an edit made there), so the record it
 * stores names that copy alone, as the record before the restore did after
 * that pull. A page open before the restore that saves its copy after that
 * (one whose reload was stopped) isn't covered, as it wasn't before; while
 * a synced page is open, that page would send such a save anyway. Kept
 * until the item's next acknowledged write, `was` passed a later edit that
 * put an item back as it was before the restore for a clean copy, and if it
 * wasn't sent before the next load, that load replaced it with the
 * account's row.
 *
 * Keys live under `agile-toolkit:sync:`, like the unsynced-blobs record:
 * "Clear data", Discard and the owner's sign-out sweep them with the rest,
 * and backups leave them out (lib/data/backup.ts).
 */

import { flushPacedWrites } from "@/lib/stores/paced-storage";
import { resetOnLocalDataReplaced } from "@/lib/utils/clear-local-data";

export const ENTITY_BASELINE_KEY_PREFIX = "agile-toolkit:sync:entity-baseline:";

/** One record per entity kind; the user it belongs to is stored inside. */
export function entityBaselineKey(kind: string): string {
  return ENTITY_BASELINE_KEY_PREFIX + kind;
}

export interface EntityBaselineRow {
  /** The server's `updated_at` for the acknowledged row, in ms since the epoch. */
  u: number | null;
  /** hashEntityJson() of the acknowledged JSON. */
  h: string;
  /**
   * Hashes of other copies that are clean against that same row: after an
   * owner's restore, the copies this browser held before it, until a pull
   * reads the account (saveEntityBaseline). Absent when there are none.
   */
  was?: readonly string[];
}

interface StoredBaseline {
  v: 1;
  user: string;
  /** id -> [u, h, ...was]. A page that knows only [u, h] reads the first two. */
  rows: Record<string, [number | null, string, ...string[]]>;
}

/** `hash` is a copy `row` counts as clean: the acknowledged one, or one it names besides. */
export function isCleanCopy(row: EntityBaselineRow, hash: string): boolean {
  return row.h === hash || (row.was?.includes(hash) ?? false);
}

/** `row` naming the copies `was` too, less its own hash and repeats; no `was` when none are left. */
export function withCleanCopies(row: EntityBaselineRow, was: readonly string[]): EntityBaselineRow {
  const others = new Set([...(row.was ?? []), ...was]);
  others.delete(row.h);
  return others.size > 0 ? { u: row.u, h: row.h, was: Array.from(others) } : { u: row.u, h: row.h };
}

/** `value` with every object's keys in sorted order, all the way down. */
function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== "object") return value;
  const out: Record<string, unknown> = Object.create(null);
  for (const k of Object.keys(value).sort()) {
    out[k] = sortedKeys((value as Record<string, unknown>)[k]);
  }
  return out;
}

/**
 * `json` written the same way whatever order its keys came in. The server
 * keeps payloads as jsonb, which hands keys back in its own order (by
 * length, then bytewise): a story created here as {id, title, status,
 * points} comes back from a pull as {id, title, points, status}. Hashed as
 * written, the record a pull stores would stop matching the unchanged copy
 * in this browser, and the next load would take that copy for an edit
 * made here and upload it over a newer cloud row.
 */
function canonicalJson(json: string): string {
  try {
    return JSON.stringify(sortedKeys(JSON.parse(json)));
  } catch {
    return json;
  }
}

/**
 * Two serialisations (JSON.stringify output) of one entity hold the same
 * copy, whatever order their keys are in (see canonicalJson). `a` is
 * undefined when nothing was recorded, and then never matches. Reordering
 * keys never changes the length, so only copies of equal length are
 * compared the slow way.
 */
export function sameEntityJson(a: string | undefined, b: string): boolean {
  if (a === undefined) return false;
  return a === b || (a.length === b.length && canonicalJson(a) === canonicalJson(b));
}

/**
 * A 53-bit hash (cyrb53) of an entity's JSON, in base 36, the same for any
 * order of its keys. Only compared for equality with an earlier hash of the
 * same entity, so a collision would need two different versions of one
 * entity to land on the same value.
 */
export function hashEntityJson(raw: string): string {
  const json = canonicalJson(raw);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < json.length; i++) {
    const ch = json.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** `updated_at` as stored: ms since the epoch, null when it doesn't parse. */
export function baselineTime(updatedAt: string | null): number | null {
  if (!updatedAt) return null;
  const t = Date.parse(updatedAt);
  return Number.isNaN(t) ? null : t;
}

/** The rows of a stored record, if it is readable and belongs to `userId`. */
function parseBaseline(raw: string | null, userId: string): Map<string, EntityBaselineRow> | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const stored = parsed as Partial<StoredBaseline> | null;
  if (!stored || typeof stored !== "object" || stored.v !== 1 || stored.user !== userId) {
    return null;
  }
  const rows = stored.rows;
  if (!rows || typeof rows !== "object" || Array.isArray(rows)) return null;
  const out = new Map<string, EntityBaselineRow>();
  for (const [id, row] of Object.entries(rows)) {
    if (!Array.isArray(row) || typeof row[1] !== "string") continue;
    const u = typeof row[0] === "number" && Number.isFinite(row[0]) ? row[0] : null;
    const was = (row as unknown[]).slice(2).filter((h): h is string => typeof h === "string");
    out.set(id, withCleanCopies({ u, h: row[1] }, was));
  }
  return out;
}

/**
 * The baseline a previous page left for this user and kind. null when there
 * is none: never synced here, written for another user, unreadable, or the
 * first load since this record existed.
 */
export function loadEntityBaseline(
  kind: string,
  userId: string
): Map<string, EntityBaselineRow> | null {
  if (typeof window === "undefined") return null;
  try {
    return parseBaseline(window.localStorage.getItem(entityBaselineKey(kind)), userId);
  } catch {
    return null;
  }
}

/** `a` records a later acknowledged write than `b`. */
function isLater(a: EntityBaselineRow, b: EntityBaselineRow): boolean {
  return a.u !== null && (b.u === null || a.u > b.u);
}

/**
 * Store this kind's record: `rows`, what this tab knows the server
 * acknowledged, merged with the record already stored. Other tabs of this
 * browser share the key, and one may have stored a later acknowledgement
 * than this tab has seen (its own push, which reached this tab through the
 * shared workspace copy rather than as an acknowledgement). Per id, the
 * later acknowledged write wins. An id only the stored record has is kept
 * while `isLive(id)` (the entity is still here) and dropped otherwise, so
 * deleted entities don't pile up. An empty record is removed.
 *
 * When both describe the same write (one time, and the stored record counts
 * this tab's copy as clean), the copies the stored record names besides are
 * kept: a restore's record (restore-account.ts) names the copies from before
 * it, which a tab that applied a restored row by realtime doesn't know of,
 * and a page that hasn't reloaded may still save one of them here.
 *
 * Not when `pulled`: `rows` are what a pull just read from the account, and
 * this tab now holds those copies. The copies from before a restore were
 * for the pages still holding them, which a pull read past; kept, they would
 * pass an edit made later that puts an item back as it was before the
 * restore for a clean copy, and the next load would replace it.
 */
export function saveEntityBaseline(
  kind: string,
  userId: string,
  rows: ReadonlyMap<string, EntityBaselineRow>,
  isLive: (id: string) => boolean = () => false,
  { pulled = false }: { pulled?: boolean } = {}
): void {
  storeBaseline(kind, userId, (raw) => {
    const merged = new Map(rows);
    parseBaseline(raw, userId)?.forEach((theirs, id) => {
      const mine = merged.get(id);
      if (!mine) {
        if (isLive(id)) merged.set(id, theirs);
      } else if (isLater(theirs, mine)) {
        merged.set(id, theirs);
      } else if (
        !pulled &&
        theirs.u !== null &&
        theirs.u === mine.u &&
        isCleanCopy(theirs, mine.h)
      ) {
        merged.set(id, withCleanCopies(mine, [theirs.h, ...(theirs.was ?? [])]));
      }
    });
    return merged;
  });
}

/**
 * Store exactly `rows` as this kind's record, whatever was stored: what the
 * server acknowledged for a copy just written to this browser whole, an
 * owner's restore (restore-account.ts). Any earlier record, a later
 * acknowledgement another tab stored included, describes a copy this
 * browser no longer holds; merged in, it would make the restored copy look
 * like an edit made here. The copies it described are in `rows` as `was`
 * instead, clean against the restore's row. An empty record is removed.
 *
 * A record that doesn't fit (full storage, which may be why the restore
 * couldn't write this browser either) leaves the stored one as it was. That
 * one still counts the copies from before the restore as clean, so they
 * take the account's row on the reload; dropped, every copy here would count
 * as an edit made here and go over the restore.
 */
export function replaceEntityBaseline(
  kind: string,
  userId: string,
  rows: ReadonlyMap<string, EntityBaselineRow>
): void {
  storeBaseline(kind, userId, () => rows, { keepOnFailure: true });
}

/** Store the rows `merge` makes of the stored record (raw) as this kind's record. */
function storeBaseline(
  kind: string,
  userId: string,
  merge: (raw: string | null) => ReadonlyMap<string, EntityBaselineRow>,
  { keepOnFailure = false }: { keepOnFailure?: boolean } = {}
): void {
  if (typeof window === "undefined") return;
  const key = entityBaselineKey(kind);
  try {
    const raw = window.localStorage.getItem(key);
    const merged = merge(raw);
    if (merged.size === 0) {
      if (raw === null) return;
      flushPacedWrites();
      window.localStorage.removeItem(key);
      return;
    }
    const out: StoredBaseline = { v: 1, user: userId, rows: {} };
    merged.forEach((row, id) => {
      out.rows[id] = row.was?.length ? [row.u, row.h, ...row.was] : [row.u, row.h];
    });
    const next = JSON.stringify(out);
    // Most pulls change nothing: skip the write.
    if (raw === next) return;
    // The copies first, then what the account acknowledged of them.
    flushPacedWrites();
    window.localStorage.setItem(key, next);
  } catch {
    // Full or blocked storage. An outdated record is worse than none (none
    // means "treat a difference as an edit made here", the old behaviour),
    // so drop it. Not for a restore's record (replaceEntityBaseline).
    if (keepOnFailure) return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* storage blocked: nothing was stored either */
    }
  }
}

// ───────── writes after a realtime row ─────────
//
// A peer's push can arrive as hundreds of realtime rows in a burst; one
// write per row would rewrite the record hundreds of times. These writes
// wait a moment and go out together, and at once when the page is hidden
// or closed, so a reload still finds them.

const WRITE_SOON_MS = 1000;
const pendingWrites = new Map<string, () => void>();
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function onVisibilityChange(): void {
  if (document.visibilityState === "hidden") flushEntityBaselineWrites();
}

function listen(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pagehide", flushEntityBaselineWrites);
  document.addEventListener("visibilitychange", onVisibilityChange);
  // Clear data, Discard or a sign-out: the reload that follows fires
  // pagehide, and a write still waiting would put the record back after the
  // sweep (or, in a tab told of the clear late, over whatever was stored
  // since), so it is dropped. A restored backup leaves the record in place
  // (backups never carry it), and a write still waiting holds what the server
  // acknowledged last, so it is written at once. Dropped, it left an older
  // acknowledgement behind, which the next load matched against the restored
  // copy. That is for the tabs told of a restore: the page whose owner
  // restore reached the account wrote its waiting writes before its sync was
  // held (restore-account.ts), as the hold resets the adapters and drops them.
  resetOnLocalDataReplaced((why) =>
    why === "restored" ? flushEntityBaselineWrites() : dropEntityBaselineWrites()
  );
}

/** Drop every waiting write: this browser's stored data is being cleared. */
export function dropEntityBaselineWrites(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  pendingWrites.clear();
}

/** Run `write` for this kind shortly; a later call for the kind replaces it. */
export function writeEntityBaselineSoon(kind: string, write: () => void): void {
  if (typeof window === "undefined") return;
  pendingWrites.set(kind, write);
  listen();
  if (pendingTimer === null) pendingTimer = setTimeout(flushEntityBaselineWrites, WRITE_SOON_MS);
}

/** Drop this kind's waiting write (it was just written, or its user left). */
export function cancelEntityBaselineWrite(kind: string): void {
  pendingWrites.delete(kind);
}

/** Run every waiting write now. */
export function flushEntityBaselineWrites(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  const writes = Array.from(pendingWrites.values());
  pendingWrites.clear();
  writes.forEach((write) => write());
}
