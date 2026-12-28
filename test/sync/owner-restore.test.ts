/**
 * The owner's "Restore from file" replaces the copy in their account, not
 * only this browser's. Replays the real path:
 *
 *   the old page, sync running → restoreBackupToAccount (the account takes
 *   the backup, sync pauses) → restoreBackup writes localStorage → reload:
 *   fresh modules hydrate from the restored keys → the engine starts again →
 *   pull + flush, then a second cycle (focus pull + flush).
 *
 * Written alone into localStorage, a restore was merged back on that first
 * sync: the cloud won every blob (team name, usePersisted tools), the cloud's
 * own stories came back, and items deleted after the backup was taken were
 * deleted again. Now both cycles end with the browser and the account equal
 * to the backup.
 *
 * A tool only the backup had (not open while restoring, no row in the
 * account) never reached the account, even once opened: hydration isn't an
 * edit, and a pull that finds no row sends nothing. The restore now lists
 * it, and its first pull after the reload sends it.
 *
 * Once the account took the backup, the page that sent it never syncs
 * again. When writing the browser then failed and the file was restored
 * again in that page, a second try that failed resumed sync, and the page
 * pushed its older stories back over the restored ones.
 *
 * A first try that only partly reached the account resumed sync. The page
 * then sent its older copies back over the part that arrived: an edit
 * still waiting to go out, or a blob whose restored row came back by
 * realtime as this tab's own and was taken as already sent. Now any try
 * that reached the account holds the page's sync until the reload.
 *
 * Holding the page's sync reset every adapter, which dropped the
 * entity-baseline write a row applied just before (another device's edit,
 * by realtime) had left waiting. After a try that didn't finish, the
 * reload took that row's copy for an edit made here and sent it over the
 * restored row. The waiting writes are now written before the hold.
 *
 * After a whole restore, the stored entity baseline still described the
 * copies from before it, so the reload took every restored item for an
 * edit made here, and sent the backup's copy over an item another device
 * changed before the reloaded page's first pull. Once the backup is written
 * to this browser, what the account acknowledged for it is stored instead.
 *
 * That record named the backup's copies alone. Until they reload, this page
 * and the other tabs of this browser still hold the copies from before the
 * restore, and any workspace change saves them over the restored ones; the
 * reload then took each for an edit made here and sent it over the
 * restore, where the old record had let it take the account's row. The
 * record now names the copies from before the restore as clean too.
 *
 * It went on naming them after the reloaded page's first pull, for as long
 * as nobody changed the item. An edit made later that put an item back as
 * it was before the restore then counted as clean, and if it wasn't sent
 * before the next load, that load replaced it with the account's row. A
 * pull that reads the account now stores the account's copy alone; a pull
 * that fails leaves the copies from before named.
 *
 * When writing this browser failed after the workspace key, no record was
 * stored, and the old one took the restored copies for edits made here: an
 * edit another device made before the reload went back as the backup's
 * copy. The record now holds for either copy, and is stored there too; when
 * it doesn't fit, the old one stays.
 *
 * A page left held told the owner that changes made there wouldn't reach
 * the account until it reloaded, as if they went out then. The reload puts
 * the account's copy back over some of them and sends others over the
 * restore (the test below pins both). Which one depends on more than the
 * change: another tab of this browser still syncing sends what the held
 * page saves, and a full storage saves nothing. The note now says only that
 * a change made there may be lost on the reload, or go over the restore.
 *
 * A second try in a page whose first sent the whole backup (then couldn't
 * write this browser) said "Only part of the backup reached your account"
 * when it partly arrived, though the account held all of it, and "this
 * browser doesn't have it yet" when nothing arrived, though this browser's
 * storage held part of it. Each failure now says what the account holds,
 * and that this page doesn't show it yet.
 *
 * Only the Supabase client is a double: an in-memory user_state /
 * user_entities pair that stamps updated_at like the 0005 trigger.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
// Constants only: every store and sync module is imported per page load below.
import { emptyWorkspace } from "@/lib/stores/workspace-types";
import { jsonbBytes } from "@/lib/utils/json-bytes";
import { stateWrites } from "./state-writes";

const OWNER = "owner-1";
const WS_KEY = "agile-toolkit:workspace";
const SCALARS_KEY = "agile-toolkit:workspace:scalars";
const STORY = "workspace:story";
const SPRINT = "workspace:sprint";
const RISK = "workspace:risk";
const STORY_BASELINE = "agile-toolkit:sync:entity-baseline:workspace:story";
/** A usePersisted tool open before and after the restore. */
const TOOL = "agile-toolkit:restore-test-notes";
/** A usePersisted tool opened only after the reload: not registered when restoring. */
const UNOPENED = "agile-toolkit:restore-test-unopened";
/** A tool the backup has and the account doesn't. */
const NEW_TOOL = "agile-toolkit:restore-test-new";
/** A createPersistedStore-shaped store ({ state, version }) no module loads here. */
const STORE = "agile-toolkit:restore-test-store";
/** Only in the backup: not open when restoring, no row in the account; open as the page loads. */
const ONLY_BACKUP = "agile-toolkit:restore-test-only-backup";
/** The same, opened once sync is running on the reloaded page. */
const LATE = "agile-toolkit:restore-test-late";
/** Only in the backup, and nothing ever registers it: a store kept on this device. */
const LOCAL = "agile-toolkit:restore-test-local";
const RESTORED_LIST = "agile-toolkit:sync:restored-blobs";
/** A key a backup holds after the workspace: restoreBackup writes the file's keys in order. */
const LATER = "agile-toolkit:zz-restore-test-later";

// ───────── the account (the only double) ─────────

type EntityRow = {
  kind: string;
  entity_id: string;
  payload: unknown;
  deleted: boolean;
  updated_at: string;
  client_id: string;
};
type StateRow = { payload: unknown; updated_at: string; client_id: string };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function makeCloud() {
  const userState = new Map<string, StateRow>();
  const userEntities = new Map<string, EntityRow>();
  const writes: Array<{ table: string; key: string; id?: string; deleted?: boolean }> = [];
  let clock = Date.parse("2026-12-10T00:00:00.000Z");
  const stamp = () => new Date(++clock).toISOString(); // touch_sync_updated_at: now()
  /** A table whose writes fail (offline, refused). */
  const failing = new Set<string>();
  /** Entity kinds whose writes fail, the other kinds' going through. */
  const failingKinds = new Set<string>();
  /** A table whose reads fail (a load while offline); its writes go through. */
  const failingReads = new Set<string>();
  /** The page's realtime handlers, by table. */
  const realtime = new Map<string, (payload: { eventType: string; new: unknown }) => void>();
  /** Runs as a pull reads one blob row, before the answer comes back. */
  let onBlobRead: ((storeKey: string) => void) | null = null;

  function client(): SupabaseClient {
    const channel = {
      topic: `realtime:user-sync:${OWNER}`,
      on: (
        _type: string,
        filter: { table: string },
        handler: (payload: { eventType: string; new: unknown }) => void
      ) => {
        realtime.set(filter.table, handler);
        return channel;
      },
      subscribe: () => channel,
    };
    const from = (table: string) => {
      const filters: Record<string, unknown> = {};
      let gtId: string | null = null;
      let upserting: Record<string, unknown>[] | null = null;
      let deleting = false;
      const run = (): {
        data: unknown[] | null;
        error: { message: string; code?: string } | null;
      } => {
        if (deleting) {
          if (failing.has(table)) return { data: null, error: { message: "offline" } };
          const key = `${filters.kind}|${filters.entity_id}`;
          if (userEntities.get(key)?.deleted === filters.deleted) userEntities.delete(key);
          return { data: null, error: null };
        }
        if (upserting) {
          const rows = upserting;
          upserting = null;
          if (failing.has(table)) return { data: null, error: { message: "offline" } };
          // The 0005 checks on a payload's size: one row over it, and none is taken.
          const max = table === "user_state" ? 1_048_576 : 524_288;
          if (rows.some((r) => jsonbBytes(JSON.stringify(r.payload)) > max)) {
            return { data: null, error: { code: "23514", message: "too big" } };
          }
          if (rows.some((r) => failingKinds.has(r.kind as string))) {
            return { data: null, error: { message: "refused" } };
          }
          const out: unknown[] = [];
          for (const r of rows) {
            const updated_at = stamp();
            if (table === "user_state") {
              userState.set(r.store_key as string, {
                payload: clone(r.payload),
                updated_at,
                client_id: r.client_id as string,
              });
              writes.push({ table, key: r.store_key as string });
              out.push({ updated_at });
            } else {
              userEntities.set(`${r.kind}|${r.entity_id}`, {
                kind: r.kind as string,
                entity_id: r.entity_id as string,
                payload: clone(r.payload),
                deleted: Boolean(r.deleted),
                updated_at,
                client_id: r.client_id as string,
              });
              writes.push({
                table,
                key: r.kind as string,
                id: r.entity_id as string,
                deleted: Boolean(r.deleted),
              });
              out.push({ entity_id: r.entity_id, updated_at });
            }
          }
          return { data: out, error: null };
        }
        if (failingReads.has(table)) return { data: null, error: { message: "offline" } };
        if (table === "user_entities") {
          const rows = Array.from(userEntities.values())
            .filter((r) => r.kind === filters.kind)
            .filter((r) => filters.deleted === undefined || r.deleted === filters.deleted)
            .filter((r) => gtId === null || r.entity_id > gtId)
            .sort((a, b) => (a.entity_id < b.entity_id ? -1 : 1))
            .map((r) => ({
              entity_id: r.entity_id,
              payload: clone(r.payload),
              updated_at: r.updated_at,
              deleted: r.deleted,
              client_id: r.client_id,
            }));
          return { data: rows, error: null };
        }
        // user_state listed by key.
        return {
          data: Array.from(userState.keys()).map((store_key) => ({ store_key })),
          error: null,
        };
      };
      const b: Record<string, unknown> = {
        select: () => b,
        eq: (k: string, v: unknown) => {
          filters[k] = v;
          return b;
        },
        delete: () => {
          deleting = true;
          return b;
        },
        order: () => b,
        limit: () => b,
        gt: (_k: string, v: string) => {
          gtId = v;
          return b;
        },
        ...stateWrites({
          read: (key) => userState.get(key),
          refuse: (row) => {
            if (failing.has(table)) return { message: "offline" };
            const size = jsonbBytes(JSON.stringify(row.payload));
            return size > 1_048_576 ? { code: "23514", message: "too big" } : null;
          },
          save: ({ store_key, payload, client_id }) => {
            const updated_at = stamp();
            userState.set(store_key, { payload: clone(payload), updated_at, client_id });
            writes.push({ table, key: store_key });
            return updated_at;
          },
        }),
        upsert: (rows: unknown) => {
          upserting = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[];
          return b;
        },
        maybeSingle: async () => {
          onBlobRead?.(filters.store_key as string);
          const row = userState.get(filters.store_key as string);
          return {
            data: row
              ? {
                  payload: clone(row.payload),
                  updated_at: row.updated_at,
                  client_id: row.client_id,
                }
              : null,
            error: null,
          };
        },
        single: async () => {
          const r = run();
          return { data: r.data?.[0] ?? null, error: r.error };
        },
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      };
      return b;
    };
    return {
      getChannels: () => [],
      channel: () => channel,
      removeChannel: async () => "ok",
      from,
    } as unknown as SupabaseClient;
  }

  const putEntity = (id: string, payload: unknown, deleted = false, kind = STORY) =>
    userEntities.set(`${kind}|${id}`, {
      kind,
      entity_id: id,
      payload,
      deleted,
      updated_at: stamp(),
      client_id: "peer",
    });
  const putState = (key: string, payload: unknown) =>
    userState.set(key, { payload, updated_at: stamp(), client_id: "peer" });

  const liveStories = () =>
    Array.from(userEntities.values())
      .filter((r) => r.kind === STORY && !r.deleted)
      .map((r) => (r.payload as { title: string }).title)
      .sort();
  const liveIds = (kind: string) =>
    Array.from(userEntities.values())
      .filter((r) => r.kind === kind && !r.deleted)
      .map((r) => r.entity_id)
      .sort();

  /** Another device writes a story, and realtime hands its row to the page. */
  const peerEdit = (id: string, payload: unknown) => {
    putEntity(id, payload);
    realtime.get("user_entities")?.({
      eventType: "UPDATE",
      new: { user_id: OWNER, ...clone(userEntities.get(`${STORY}|${id}`)) },
    });
  };

  /** Realtime hands the page the account's row for story `id`, as it is now. */
  const echoStory = (id: string) =>
    realtime.get("user_entities")?.({
      eventType: "UPDATE",
      new: { user_id: OWNER, ...clone(userEntities.get(`${STORY}|${id}`)) },
    });

  /** Realtime hands the page the account's blob row for `key`, as it is now. */
  const echo = (key: string) =>
    realtime.get("user_state")?.({
      eventType: "UPDATE",
      new: { user_id: OWNER, store_key: key, ...clone(userState.get(key)) },
    });
  const whenBlobRead = (hook: ((storeKey: string) => void) | null) => {
    onBlobRead = hook;
  };

  return {
    userState,
    userEntities,
    writes,
    failing,
    failingKinds,
    failingReads,
    client,
    putEntity,
    putState,
    liveStories,
    liveIds,
    peerEdit,
    echoStory,
    echo,
    whenBlobRead,
  };
}

class MapStorage {
  records = new Map<string, string>();
  get length() {
    return this.records.size;
  }
  key(i: number) {
    return Array.from(this.records.keys())[i] ?? null;
  }
  getItem(k: string) {
    return this.records.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.records.set(k, v);
  }
  removeItem(k: string) {
    this.records.delete(k);
  }
  clear() {
    this.records.clear();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stored = (k: string) => JSON.parse(localStorage.getItem(k) ?? "null") as unknown;

function persistedWorkspace(
  teamName: string,
  stories: Array<Record<string, unknown>>,
  more: Record<string, unknown> = {}
): string {
  return JSON.stringify({ version: 1, state: { ...emptyWorkspace, teamName, stories, ...more } });
}

/** A page load: fresh store and sync modules, registered and hydrated. */
async function loadPage() {
  vi.resetModules();
  const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const { syncEngine } = await import("@/lib/sync/engine");
  const { usePersisted } = await import("@/lib/utils/use-persisted");
  const restore = await import("@/lib/sync/restore-account");
  const backup = await import("@/lib/data/backup");
  const { hashEntityJson, flushEntityBaselineWrites } = await import("@/lib/sync/entity-baseline");
  const { forgetLocalDataInMemory } = await import("@/lib/utils/clear-local-data");
  for (let i = 0; i < 200; i++) {
    const r = _debugListAdapters();
    if (
      useWorkspaceStore.persist.hasHydrated() &&
      r.entities.includes(STORY) &&
      r.blobs.includes(SCALARS_KEY)
    )
      break;
    await sleep(10);
  }
  if (!_debugListAdapters().entities.includes(STORY)) throw new Error("registrations missing");
  return {
    useWorkspaceStore,
    syncEngine,
    usePersisted,
    hashEntityJson,
    flushEntityBaselineWrites,
    forgetLocalDataInMemory,
    ...restore,
    ...backup,
  };
}

type Page = Awaited<ReturnType<typeof loadPage>>;

async function startSync(page: Page, sb: SupabaseClient) {
  await act(async () => {
    await page.syncEngine.start(sb, OWNER);
    await page.syncEngine.whenReady();
    await page.syncEngine.flushAllNow();
  });
}

/** A backup file built the way the dialog's download builds it. */
function backupFile(page: Page, records: Record<string, string>) {
  const source = new MapStorage();
  for (const [k, v] of Object.entries(records)) source.setItem(k, v);
  const file = page.parseBackup(
    page.serializeBackup(page.collectBackup(source as unknown as Storage))
  );
  if (!file.ok) throw new Error("fixture backup did not parse");
  return file.backup;
}

const BACKUP_STORIES = ["Backup edit", "Backup only", "Deleted after backup"];

/**
 * The dialog's replaceHere for the owner, up to the reload: this browser's
 * copy, once the account has it, and the account's record, even when that
 * write fails part way.
 */
function replaceHere(page: Page, backup: ReturnType<typeof backupFile>) {
  try {
    page.restoreBackup(backup, localStorage);
  } finally {
    page.rememberRestoredEntities();
  }
}

/** Writes of `keys` fail as on a full localStorage (every key when none are given); others save. */
function storageFull(...keys: string[]) {
  const setItem = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (keys.length === 0 || keys.includes(k)) {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    }
    setItem.call(this, k, v);
  });
}

/** Writes of the workspace fail as on a full localStorage; other keys save. */
const workspaceStorageFull = () => storageFull(WS_KEY);

/** The stored entity-baseline hash for story `id`. */
const baselineHash = (id: string) =>
  (stored(STORY_BASELINE) as { rows: Record<string, [number | null, string]> } | null)?.rows[
    id
  ]?.[1];

/** Every hash the stored entity baseline counts as clean for story `id`. */
const baselineHashes = (id: string) =>
  (stored(STORY_BASELINE) as { rows: Record<string, unknown[]> } | null)?.rows[id]?.slice(1) ?? [];

/** The titles of the stories in this browser's stored workspace, sorted. */
const storedTitles = () =>
  (stored(WS_KEY) as { state: { stories: Array<{ title: string }> } }).state.stories
    .map((x) => x.title)
    .sort();

/**
 * Said with every message in a page a restore left stopped until the
 * reload: what that reload does with changes made there (pinned below).
 */
const HELD =
  "Reload this page before you change anything on it. A change made here now may be lost on the reload, or go to your account over what the restore put there.";

const story = (id: string, title: string) => ({ id, title, status: "todo" });
const BACKUP_THREE = ["Backup s1", "Backup s2", "Backup s3"];

/** The reload: fresh modules over the same storage, sync started, then a focus pull. */
async function reload(cloud: ReturnType<typeof makeCloud>, old: Page) {
  old.syncEngine.stop();
  const page = await loadPage();
  const before = cloud.writes.length;
  await startSync(page, cloud.client());
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    await sleep(50);
    await page.syncEngine.flushAllNow();
  });
  const stories = page.useWorkspaceStore
    .getState()
    .stories.map((x) => (x as unknown as { title: string }).title)
    .sort();
  const storyWrites = cloud.writes.slice(before).filter((w) => w.key === STORY);
  page.syncEngine.stop();
  return { stories, storyWrites };
}

describe("the owner's restore replaces the account, and sync keeps it that way", () => {
  const cloud = makeCloud();
  const cleanups: Array<() => void> = [];
  const r: Record<string, unknown> = {};

  beforeAll(async () => {
    localStorage.clear();
    sessionStorage.clear();

    // The owner's browser before the restore, in step with the account.
    localStorage.setItem(
      WS_KEY,
      persistedWorkspace("Cloud team", [
        { id: "shared", title: "Peer edit", status: "todo" },
        { id: "extra", title: "Cloud only", status: "backlog" },
      ])
    );
    localStorage.setItem(TOOL, JSON.stringify(["cloud note"]));
    localStorage.setItem(UNOPENED, JSON.stringify(["cloud U"]));
    localStorage.setItem(STORE, JSON.stringify({ state: { title: "Cloud mix" }, version: 0 }));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloud.putState(TOOL, ["cloud note"]);
    cloud.putState(UNOPENED, ["cloud U"]);
    cloud.putState(STORE, { title: "Cloud mix" });
    cloud.putEntity("shared", { id: "shared", title: "Peer edit", status: "todo" });
    cloud.putEntity("extra", { id: "extra", title: "Cloud only", status: "backlog" });
    // Deleted after the backup was taken: a tombstone in the account.
    cloud.putEntity("revived", {}, true);

    // ── The old page: sync running, two tools open. ──
    const old = await loadPage();
    const oldHook = renderHook(() => ({
      tool: old.usePersisted<string[]>(TOOL, []),
      fresh: old.usePersisted<string[]>(NEW_TOOL, []),
    }));
    cleanups.push(oldHook.unmount);
    await startSync(old, cloud.client());

    const backup = backupFile(old, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        { id: "shared", title: "Backup edit", status: "todo" },
        { id: "revived", title: "Deleted after backup", status: "todo" },
        { id: "backup-only", title: "Backup only", status: "todo" },
      ]),
      [TOOL]: JSON.stringify(["backup note"]),
      [UNOPENED]: JSON.stringify(["backup U"]),
      [NEW_TOOL]: JSON.stringify(["backup N"]),
      [STORE]: JSON.stringify({ state: { title: "Backup mix" }, version: 0 }),
      [ONLY_BACKUP]: JSON.stringify(["backup O"]),
      [LATE]: JSON.stringify(["backup L"]),
      [LOCAL]: JSON.stringify({ on: true }),
    });

    // The dialog's restore: the account first.
    r.result = await old.restoreBackupToAccount(backup.keys);
    r.accountAtRestore = {
      team: (cloud.userState.get(SCALARS_KEY)?.payload as { teamName?: string }).teamName,
      stories: cloud.liveStories(),
    };
    r.listedAtRestore = (stored(RESTORED_LIST) as string[]).slice().sort();
    r.storedTeamBeforeWrite = (stored(WS_KEY) as { state: { teamName: string } }).state.teamName;
    r.tombstones = cloud.writes.filter((w) => w.deleted).map((w) => w.id);

    // The old page lives on until the reload: an edit there must not reach
    // the account, and a page-unload flush sends nothing either.
    const writesAfterRestore = cloud.writes.length;
    await act(async () => {
      old.useWorkspaceStore.getState().setTeamName("Late edit");
      window.dispatchEvent(new Event("focus"));
      await old.syncEngine.flushAllNow();
      await sleep(30);
    });
    r.writesWhilePaused = cloud.writes.length - writesAfterRestore;

    // Then this browser's copy, and the reload.
    replaceHere(old, backup);
    oldHook.unmount();

    // ── The reloaded page. ──
    const page = await loadPage();
    const hook = renderHook(() => ({
      tool: page.usePersisted<string[]>(TOOL, []),
      unopened: page.usePersisted<string[]>(UNOPENED, []),
      fresh: page.usePersisted<string[]>(NEW_TOOL, []),
      onlyBackup: page.usePersisted<string[]>(ONLY_BACKUP, []),
    }));
    cleanups.push(hook.unmount, () => page.syncEngine.stop());
    let late: { result: { current: [string[], unknown] } } | null = null;

    const point = () => {
      const s = page.useWorkspaceStore.getState();
      const ws = stored(WS_KEY) as { state: { teamName: string; stories: { title: string }[] } };
      return {
        team: s.teamName,
        storedTeam: ws.state.teamName,
        stories: s.stories.map((x) => (x as unknown as { title: string }).title).sort(),
        storedStories: ws.state.stories.map((x) => x.title).sort(),
        tool: hook.result.current.tool[0],
        storedTool: stored(TOOL),
        unopened: hook.result.current.unopened[0],
        fresh: hook.result.current.fresh[0],
        onlyBackup: hook.result.current.onlyBackup[0],
        storedOnlyBackup: stored(ONLY_BACKUP),
        late: late?.result.current[0],
        storedLate: stored(LATE),
        storedLocal: stored(LOCAL),
      };
    };
    const account = () => ({
      team: (cloud.userState.get(SCALARS_KEY)?.payload as { teamName?: string }).teamName,
      stories: cloud.liveStories(),
      tool: cloud.userState.get(TOOL)?.payload,
      unopened: cloud.userState.get(UNOPENED)?.payload,
      fresh: cloud.userState.get(NEW_TOOL)?.payload ?? null,
      store: cloud.userState.get(STORE)?.payload,
      onlyBackup: cloud.userState.get(ONLY_BACKUP)?.payload ?? null,
      late: cloud.userState.get(LATE)?.payload ?? null,
      local: cloud.userState.get(LOCAL)?.payload ?? null,
    });

    r.hydrated = point();
    await startSync(page, cloud.client());
    // A tool opened once sync runs: it registers, pulls and finds no row.
    const lateHook = renderHook(() => page.usePersisted<string[]>(LATE, []));
    late = lateHook;
    cleanups.push(lateHook.unmount);
    await act(async () => {
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    r.cycle1 = point();
    r.account1 = account();
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await sleep(50);
      await page.syncEngine.flushAllNow();
    });
    r.cycle2 = point();
    r.account2 = account();
    r.listedAfter = stored(RESTORED_LIST);
  }, 30_000);

  afterAll(() => {
    cleanups.forEach((c) => c());
  });

  type Point = {
    team: string;
    storedTeam: string;
    stories: string[];
    storedStories: string[];
    tool: unknown;
    storedTool: unknown;
    unopened: unknown;
    fresh: unknown;
    onlyBackup: unknown;
    storedOnlyBackup: unknown;
    late: unknown;
    storedLate: unknown;
    storedLocal: unknown;
  };
  type Account = {
    team: string;
    stories: string[];
    tool: unknown;
    unopened: unknown;
    fresh: unknown;
    store: unknown;
    onlyBackup: unknown;
    late: unknown;
    local: unknown;
  };
  const cycles = () => [r.cycle1 as Point, r.cycle2 as Point];
  const accounts = () => [r.account1 as Account, r.account2 as Account];

  it("sends the backup to the account before this browser's copy is written", () => {
    expect(r.result).toEqual({ ok: true });
    expect(r.accountAtRestore).toEqual({ team: "Backup team", stories: BACKUP_STORIES });
    expect(r.storedTeamBeforeWrite).toBe("Cloud team");
    // Only the item the backup doesn't have is tombstoned.
    expect(r.tombstones).toEqual(["extra"]);
  });

  it("pauses sync until the reload: the old page's late edit and unload flush send nothing", () => {
    expect(r.writesWhilePaused).toBe(0);
  });

  it("hydrates exactly the backup after the reload (control)", () => {
    const h = r.hydrated as Point;
    expect(h.team).toBe("Backup team");
    expect(h.stories).toEqual(BACKUP_STORIES);
    expect(h.tool).toEqual(["backup note"]);
  });

  it("keeps the backup's team name in the browser and the account through two sync cycles", () => {
    for (const c of cycles()) {
      expect(c.team).toBe("Backup team");
      expect(c.storedTeam).toBe("Backup team");
    }
    for (const a of accounts()) expect(a.team).toBe("Backup team");
  });

  it("ends with exactly the backup's stories: none of the account's own, the deleted one back", () => {
    for (const c of cycles()) {
      expect(c.stories).toEqual(BACKUP_STORIES);
      expect(c.storedStories).toEqual(BACKUP_STORIES);
    }
    for (const a of accounts()) expect(a.stories).toEqual(BACKUP_STORIES);
  });

  it("keeps a usePersisted tool's backup value in memory, in storage and in the account", () => {
    for (const c of cycles()) {
      expect(c.tool).toEqual(["backup note"]);
      expect(c.storedTool).toEqual(["backup note"]);
    }
    for (const a of accounts()) expect(a.tool).toEqual(["backup note"]);
  });

  it("replaces a tool's row in the account though the tool wasn't open when restoring", () => {
    for (const c of cycles()) expect(c.unopened).toEqual(["backup U"]);
    for (const a of accounts()) expect(a.unopened).toEqual(["backup U"]);
  });

  it("sends a tool the account didn't have yet", () => {
    for (const c of cycles()) expect(c.fresh).toEqual(["backup N"]);
    for (const a of accounts()) expect(a.fresh).toEqual(["backup N"]);
  });

  it("sends a tool store's saved copy as its state, as the store syncs it", () => {
    for (const a of accounts()) expect(a.store).toEqual({ title: "Backup mix" });
  });

  it("lists the values it couldn't vouch for instead of sending them", () => {
    expect(r.listedAtRestore).toEqual([LATE, LOCAL, ONLY_BACKUP].sort());
  });

  it("sends a tool only the backup had once it opens after the reload, as the page loads", () => {
    for (const c of cycles()) {
      expect(c.onlyBackup).toEqual(["backup O"]);
      expect(c.storedOnlyBackup).toEqual(["backup O"]);
    }
    for (const a of accounts()) expect(a.onlyBackup).toEqual(["backup O"]);
  });

  it("sends a tool only the backup had once it opens after the reload, with sync running", () => {
    for (const c of cycles()) {
      expect(c.late).toEqual(["backup L"]);
      expect(c.storedLate).toEqual(["backup L"]);
    }
    for (const a of accounts()) expect(a.late).toEqual(["backup L"]);
  });

  it("never sends a value nothing registers, which stays on the list and in this browser", () => {
    for (const c of cycles()) expect(c.storedLocal).toEqual({ on: true });
    for (const a of accounts()) expect(a.local).toBeNull();
    expect(r.listedAfter).toEqual([LOCAL]);
  });
});

describe("when the owner's restore can't go through", () => {
  async function oldPage() {
    localStorage.clear();
    const cloud = makeCloud();
    localStorage.setItem(
      WS_KEY,
      persistedWorkspace("Cloud team", [{ id: "s1", title: "Cloud s1", status: "todo" }])
    );
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloud.putEntity("s1", { id: "s1", title: "Cloud s1", status: "todo" });
    const page = await loadPage();
    await startSync(page, cloud.client());
    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        { id: "s2", title: "Backup s2", status: "todo" },
      ]),
    });
    return { cloud, page, backup };
  }

  const snapshot = () => JSON.stringify(Object.entries({ ...localStorage }).sort());

  /** Back online, the page edits, wakes and flushes; returns how many writes reached the account. */
  async function syncAttempts(cloud: ReturnType<typeof makeCloud>, page: Page) {
    const before = cloud.writes.length;
    cloud.failing.clear();
    await act(async () => {
      page.useWorkspaceStore.getState().setTeamName("Edited after");
      window.dispatchEvent(new Event("focus"));
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    return cloud.writes.length - before;
  }

  const accountTeam = (cloud: ReturnType<typeof makeCloud>) =>
    (cloud.userState.get(SCALARS_KEY)?.payload as { teamName: string }).teamName;

  it("says the account wasn't changed when nothing reached it, and sync carries on", async () => {
    const { cloud, page, backup } = await oldPage();
    const before = snapshot();
    cloud.failing.add("user_state");
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await page.restoreBackupToAccount(backup.keys);
    expect(result).toEqual({ ok: false, error: page.RESTORE_NOT_CHANGED });
    expect(cloud.writes).toEqual([]);
    expect(snapshot()).toBe(before);

    // Sync resumed: the next edit reaches the account.
    cloud.failing.clear();
    await act(async () => {
      page.useWorkspaceStore.getState().setTeamName("Edited after");
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    expect((cloud.userState.get(SCALARS_KEY)?.payload as { teamName: string }).teamName).toBe(
      "Edited after"
    );
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("says only part of it arrived when the entities failed after the blobs, and that the page's sync stops", async () => {
    const { cloud, page, backup } = await oldPage();
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await page.restoreBackupToAccount(backup.keys);
    expect(result).toEqual({ ok: false, error: page.RESTORE_PARTLY });
    expect(page.RESTORE_PARTLY).toBe(
      `Only part of the backup reached your account. Restore the file again to finish. ${HELD}`
    );
    // The team name went; the stories didn't.
    expect(accountTeam(cloud)).toBe("Backup team");
    expect(cloud.liveStories()).toEqual(["Cloud s1"]);

    // Held, as after a restore that went through: nothing goes back over
    // the part that arrived.
    expect(page.syncEngine.isHeldUntilReload()).toBe(true);
    expect(await syncAttempts(cloud, page)).toBe(0);
    expect(accountTeam(cloud)).toBe("Backup team");
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("never sends an edit still waiting to go out over the part of a first try that arrived", async () => {
    const { cloud, page, backup } = await oldPage();
    // Typed just before: in its push debounce when the restore pauses sync.
    page.useWorkspaceStore.getState().setTeamName("Typed while restoring");
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({
      ok: false,
      error: page.RESTORE_PARTLY,
    });
    const before = cloud.writes.length;
    await act(async () => {
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    expect(accountTeam(cloud)).toBe("Backup team");
    expect(cloud.writes.length - before).toBe(0);
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("never sends the page's old copy of a blob whose restored row comes back by realtime", async () => {
    const { cloud, page, backup } = await oldPage();
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // The restored row comes back to this tab while a pull is reading it.
    cloud.whenBlobRead((key) => {
      if (key === SCALARS_KEY) cloud.echo(SCALARS_KEY);
    });
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({
      ok: false,
      error: page.RESTORE_PARTLY,
    });
    cloud.echo(SCALARS_KEY);
    cloud.whenBlobRead(null);
    const before = cloud.writes.length;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await sleep(30);
      // Another field of the same blob: sent whole, team name included.
      page.useWorkspaceStore.getState().setMaturityLevel(3);
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    expect(accountTeam(cloud)).toBe("Backup team");
    expect(cloud.writes.length - before).toBe(0);
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("says the account still has what reached it when a try after a partial one reaches nothing", async () => {
    const { cloud, page, backup } = await oldPage();
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await page.restoreBackupToAccount(backup.keys);
    cloud.failing.add("user_state");
    const retry = await page.restoreBackupToAccount(backup.keys);
    // Not "unchanged": the account has the first try's part.
    expect(retry).toEqual({ ok: false, error: page.RESTORE_NOT_RESENT });
    expect(page.RESTORE_NOT_RESENT).toBe(
      `The backup couldn't reach your account this time. Your account still has what reached it on an earlier try, but this page doesn't show it yet. Check your connection, then restore the file again. ${HELD}`
    );
    expect(await syncAttempts(cloud, page)).toBe(0);
    expect(accountTeam(cloud)).toBe("Backup team");
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("refuses a backup whose workspace can't be read, before anything is sent", async () => {
    const { cloud, page } = await oldPage();
    const result = await page.restoreBackupToAccount({ [WS_KEY]: '"not a workspace"' });
    expect(result).toEqual({ ok: false, error: page.RESTORE_UNREADABLE });
    expect(cloud.writes).toEqual([]);
    expect(cloud.liveStories()).toEqual(["Cloud s1"]);
    page.syncEngine.stop();
  });

  it("leaves the stores a partial file lacks as the account has them", async () => {
    const { cloud, page } = await oldPage();
    localStorage.setItem(RESTORED_LIST, JSON.stringify(["agile-toolkit:earlier"]));
    // Made while storage couldn't be read: no workspace in it.
    const keys = { [TOOL]: JSON.stringify(["partial note"]) };
    expect(await page.restoreBackupToAccount(keys, { partial: true })).toEqual({ ok: true });
    expect(cloud.liveStories()).toEqual(["Cloud s1"]);
    expect((cloud.userState.get(SCALARS_KEY)?.payload as { teamName: string }).teamName).toBe(
      "Cloud team"
    );
    // What an earlier restore listed is still unknown to this file.
    expect(stored(RESTORED_LIST)).toEqual(["agile-toolkit:earlier", TOOL]);
    page.syncEngine.resume();
    page.syncEngine.stop();
  });

  it("empties the workspace for a whole file without one (control)", async () => {
    const { cloud, page } = await oldPage();
    localStorage.setItem(RESTORED_LIST, JSON.stringify(["agile-toolkit:earlier"]));
    const keys = { [TOOL]: JSON.stringify(["whole note"]) };
    expect(await page.restoreBackupToAccount(keys)).toEqual({ ok: true });
    expect(cloud.liveStories()).toEqual([]);
    // A whole file speaks for every key: its list replaces the earlier one.
    expect(stored(RESTORED_LIST)).toEqual([TOOL]);
    page.syncEngine.resume();
    page.syncEngine.stop();
  });

  it("leaves the account's workspace as it is when the file's copy can't be read", async () => {
    const { cloud, page } = await oldPage();
    // parseBackup left the workspace out and named it unreadable (audit DATA-02).
    const keys = { [TOOL]: JSON.stringify(["whole note"]) };
    expect(await page.restoreBackupToAccount(keys, { unreadable: [WS_KEY] })).toEqual({
      ok: true,
    });
    expect(cloud.liveStories()).toEqual(["Cloud s1"]);
    expect((cloud.userState.get(SCALARS_KEY)?.payload as { teamName: string }).teamName).toBe(
      "Cloud team"
    );
    // The rest of the file is restored as from any whole file.
    expect(stored(RESTORED_LIST)).toEqual([TOOL]);
    page.syncEngine.resume();
    page.syncEngine.stop();
  });

  const ONCE = {
    [WS_KEY]: persistedWorkspace("Backup team", [{ id: "s1", title: "Backup s1", status: "todo" }]),
  };

  /** The account took the backup, then writing this browser failed: the page never reloaded. */
  async function restoredOnce() {
    const old = await oldPage();
    const backup = backupFile(old.page, ONCE);
    expect(await old.page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    expect(old.cloud.liveStories()).toEqual(["Backup s1"]);
    // This page still holds its own, older copy.
    expect(
      old.page.useWorkspaceStore.getState().stories.map((x) => (x as { title: string }).title)
    ).toEqual(["Cloud s1"]);
    return { ...old, backup };
  }

  const ALREADY = `The backup didn't all reach your account this time, but your account already has it from an earlier try. This page doesn't show it yet: check your connection, then restore the file again. ${HELD}`;

  it("keeps sync held when a second try in the same page can't reach the account", async () => {
    const { cloud, page, backup } = await restoredOnce();
    cloud.failing.add("user_state");
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const retry = await page.restoreBackupToAccount(backup.keys);
    // Not "unchanged", nor only "what reached it": the account has this backup whole.
    expect(retry).toEqual({ ok: false, error: page.RESTORE_ALREADY_IN_ACCOUNT });
    expect(page.RESTORE_ALREADY_IN_ACCOUNT).toBe(ALREADY);

    expect(await syncAttempts(cloud, page)).toBe(0);
    expect(cloud.liveStories()).toEqual(["Backup s1"]);
    expect(accountTeam(cloud)).toBe("Backup team");

    // A try that goes through still finishes the job.
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    expect(cloud.liveStories()).toEqual(["Backup s1"]);
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("keeps sync held when a second try only partly arrives, and says the account has the backup", async () => {
    const { cloud, page } = await restoredOnce();
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // The same file, picked and read again.
    const again = backupFile(page, ONCE);
    const retry = await page.restoreBackupToAccount(again.keys);
    // Not "only part of the backup reached your account": the first try sent it whole.
    expect(retry).toEqual({ ok: false, error: page.RESTORE_ALREADY_IN_ACCOUNT });

    expect(await syncAttempts(cloud, page)).toBe(0);
    expect(cloud.liveStories()).toEqual(["Backup s1"]);
    expect(accountTeam(cloud)).toBe("Backup team");
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("CONTROL: says only part arrived for another file over it, and then only what reached the account", async () => {
    const { cloud, page, backup } = await restoredOnce();
    cloud.failing.add("user_entities");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const other = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Other team", [{ id: "s7", title: "Other s7", status: "todo" }]),
    });
    expect(await page.restoreBackupToAccount(other.keys)).toEqual({
      ok: false,
      error: page.RESTORE_PARTLY,
    });
    // The other file's team name, the first file's stories: neither whole.
    expect(accountTeam(cloud)).toBe("Other team");
    expect(cloud.liveStories()).toEqual(["Backup s1"]);

    cloud.failing.add("user_state");
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({
      ok: false,
      error: page.RESTORE_NOT_RESENT,
    });
    page.syncEngine.stop();
    vi.restoreAllMocks();
  });

  it("refuses when sync isn't running, so the restore can't be merged away later", async () => {
    const { cloud, page, backup } = await oldPage();
    page.syncEngine.stop();
    const result = await page.restoreBackupToAccount(backup.keys);
    expect(result).toEqual({ ok: false, error: page.RESTORE_NOT_SYNCING });
    expect(cloud.writes).toEqual([]);
  });
});

describe("after a restore that didn't finish here, the reload takes the restored row over one applied just before", () => {
  /**
   * The old page, in step with the account (three stories, one sprint the
   * backup lacks). Another device retitles s2 and realtime applies it here;
   * its baseline write waits a moment. The owner restores at once.
   */
  async function pageWithPeerEdit() {
    localStorage.clear();
    const cloud = makeCloud();
    const cloudStories = ["s1", "s2", "s3"].map((id) => story(id, `Cloud ${id}`));
    const oldSprint = { id: "sp-old", name: "Old sprint" };
    localStorage.setItem(
      WS_KEY,
      persistedWorkspace("Cloud team", cloudStories, { sprints: [oldSprint] })
    );
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloudStories.forEach((s) => cloud.putEntity(s.id, s));
    cloud.putEntity("sp-old", oldSprint, false, SPRINT);
    const page = await loadPage();
    await startSync(page, cloud.client());

    const peer = story("s2", "Peer s2");
    cloud.peerEdit("s2", peer);
    expect(page.useWorkspaceStore.getState().stories.map((x) => x.title)).toContain("Peer s2");
    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        story("s1", "Backup s1"),
        story("s2", "Backup s2"),
        story("s3", "Backup s3"),
      ]),
    });
    return { cloud, page, backup, peerHash: page.hashEntityJson(JSON.stringify(peer)) };
  }

  it("after a try that only partly reached the account", async () => {
    const { cloud, page, backup, peerHash } = await pageWithPeerEdit();
    // The stories arrive; the sprint's tombstone doesn't.
    cloud.failingKinds.add(SPRINT);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({
      ok: false,
      error: page.RESTORE_PARTLY,
    });
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    // The record holds the row applied just before, as this browser does.
    expect(baselineHash("s2")).toBe(peerHash);
    cloud.failingKinds.clear();

    const after = await reload(cloud, page);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
    // The kind that failed stays as the account had it.
    expect(cloud.liveIds(SPRINT)).toEqual(["sp-old"]);
    vi.restoreAllMocks();
  });

  it("after the account took it and this browser couldn't save it", async () => {
    const { cloud, page, backup, peerHash } = await pageWithPeerEdit();
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    const full = workspaceStorageFull();
    expect(() => replaceHere(page, backup)).toThrow();
    full.mockRestore();
    // This browser still holds the row applied just before, and the record
    // (the restore's, stored all the same) counts it as clean.
    expect(
      (stored(WS_KEY) as { state: { stories: { title: string }[] } }).state.stories.map(
        (x) => x.title
      )
    ).toContain("Peer s2");
    expect(baselineHashes("s2")).toContain(peerHash);

    const after = await reload(cloud, page);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
    expect(cloud.liveIds(SPRINT)).toEqual([]);
  });

  it("CONTROL: a whole restore written here, then the reload, keeps the backup", async () => {
    const { cloud, page, backup } = await pageWithPeerEdit();
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    replaceHere(page, backup);

    const after = await reload(cloud, page);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
  });
});

describe("a page a restore left held: what its reload does with changes made there, as its note says", () => {
  it("says a change made there may be lost on the reload, or go to the account over the restore", async () => {
    const page = await loadPage();
    expect(page.RESTORE_HELD).toBe(HELD);
    expect(page.PAGE_SYNC_HELD).toBe(
      "A restore changed your account, so this page has stopped syncing with it."
    );
  });

  it("puts the account's copy back over a changed team name and a deleted item, and sends an added or edited item over the restore", async () => {
    localStorage.clear();
    const cloud = makeCloud();
    const cloudStories = [story("s1", "Cloud s1"), story("s2", "Cloud s2")];
    const oldSprint = { id: "sp-old", name: "Old sprint" };
    localStorage.setItem(
      WS_KEY,
      persistedWorkspace("Cloud team", cloudStories, { sprints: [oldSprint] })
    );
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloudStories.forEach((s) => cloud.putEntity(s.id, s));
    cloud.putEntity("sp-old", oldSprint, false, SPRINT);
    const page = await loadPage();
    await startSync(page, cloud.client());
    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        story("s1", "Backup s1"),
        story("s2", "Backup s2"),
      ]),
    });
    // The stories and the team name arrive; the sprint's tombstone doesn't.
    cloud.failingKinds.add(SPRINT);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({
      ok: false,
      error: page.RESTORE_PARTLY,
    });
    expect(page.RESTORE_PARTLY).toContain(page.RESTORE_HELD);
    cloud.failingKinds.clear();

    // What the note warns against: changes made on the held page.
    const writesBefore = cloud.writes.length;
    await act(async () => {
      const ws = page.useWorkspaceStore.getState();
      ws.setTeamName("Held team");
      const s1 = ws.stories.find((x) => x.id === "s1");
      ws.upsertStory({ ...s1!, title: "Held s1" });
      ws.upsertStory({ ...s1!, id: "s9", title: "Held new" });
      ws.removeStory("s2");
      await sleep(30);
      await page.syncEngine.flushAllNow();
    });
    expect(cloud.writes.length).toBe(writesBefore);
    const after = await reload(cloud, page);

    // The account's copy replaces the team name and brings the deleted item back.
    expect((cloud.userState.get(SCALARS_KEY)?.payload as { teamName: string }).teamName).toBe(
      "Backup team"
    );
    expect((stored(WS_KEY) as { state: { teamName: string } }).state.teamName).toBe("Backup team");
    // A workspace item added or edited there goes to the account, over the restore.
    const expected = ["Backup s2", "Held new", "Held s1"];
    expect(cloud.liveStories()).toEqual(expected);
    expect(after.stories).toEqual(expected);
    vi.restoreAllMocks();
  });
});

describe("after a whole restore, the reload keeps what another device changed before its first pull", () => {
  /**
   * The old page, in step with the account. The backup restores s1-s3,
   * brings back one the account had deleted, and lacks "extra", which the
   * restore deletes. The dialog then writes this browser's copy.
   */
  async function restoredWhole({
    record = true,
    write = "whole",
  }: {
    record?: boolean;
    /** How much of the backup this browser took. */
    write?: "whole" | "afterWorkspace" | "nothing";
  } = {}) {
    localStorage.clear();
    const cloud = makeCloud();
    const before = [
      ...["s1", "s2", "s3"].map((id) => story(id, `Cloud ${id}`)),
      story("extra", "Cloud only"),
    ];
    localStorage.setItem(WS_KEY, persistedWorkspace("Cloud team", before));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    before.forEach((s) => cloud.putEntity(s.id, s));
    cloud.putEntity("revived", {}, true);
    const page = await loadPage();
    await startSync(page, cloud.client());
    const restored = [
      story("s1", "Backup s1"),
      story("s2", "Backup s2"),
      story("s3", "Backup s3"),
      story("revived", "Backup revived"),
    ];
    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Backup team", restored),
      [LATER]: JSON.stringify({ note: "after the workspace" }),
    });
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    if (write === "whole") {
      // Without the record: this browser written as it was before 'fec99035'.
      if (record) replaceHere(page, backup);
      else page.restoreBackup(backup, localStorage);
    } else {
      // Storage full: from the key after the workspace on, or from the first.
      const full = write === "afterWorkspace" ? storageFull(LATER) : storageFull();
      expect(() => replaceHere(page, backup)).toThrow();
      full.mockRestore();
    }
    return { cloud, page, before, restored };
  }

  it("stores what the account acknowledged for each restored item, with the copy from before it, and only that copy for one it deleted", async () => {
    const { cloud, page, before, restored } = await restoredWhole();
    const record = stored(STORY_BASELINE) as {
      user: string;
      rows: Record<string, Array<number | string | null>>;
    };
    expect(record.user).toBe(OWNER);
    expect(Object.keys(record.rows).sort()).toEqual(["extra", "revived", "s1", "s2", "s3"]);
    const at = (id: string) =>
      Date.parse(cloud.userEntities.get(`${STORY}|${id}`)?.updated_at ?? "");
    const hash = (e: unknown) => page.hashEntityJson(JSON.stringify(e));
    const old = new Map(before.map((e) => [e.id, hash(e)]));
    for (const e of restored) {
      // The account's time, the backup's copy, then the copy this browser held before.
      const was = old.get(e.id);
      expect(record.rows[e.id]).toEqual(was ? [at(e.id), hash(e), was] : [at(e.id), hash(e)]);
    }
    // Deleted by the restore: its copy from before, at the deletion's time.
    expect(cloud.userEntities.get(`${STORY}|extra`)?.deleted).toBe(true);
    expect(record.rows.extra).toEqual([at("extra"), old.get("extra")]);
    page.syncEngine.stop();
  });

  it("keeps an edit and a deletion another device made before the reloaded page's first pull", async () => {
    const { cloud, page } = await restoredWhole();
    cloud.putEntity("s1", story("s1", "Peer after restore"));
    cloud.putEntity("s3", {}, true);

    const after = await reload(cloud, page);
    const expected = ["Backup revived", "Backup s2", "Peer after restore"];
    expect(cloud.liveStories()).toEqual(expected);
    expect(after.stories).toEqual(expected);
    expect(after.storyWrites).toEqual([]);
  });

  it("CONTROL: with no change elsewhere, the reload keeps the backup and sends nothing", async () => {
    const { cloud, page } = await restoredWhole();

    const after = await reload(cloud, page);
    const expected = ["Backup revived", ...BACKUP_THREE];
    expect(cloud.liveStories()).toEqual(expected);
    expect(after.stories).toEqual(expected);
    expect(after.storyWrites).toEqual([]);
  });

  describe("when this browser couldn't take all of it", () => {
    const PEER_FIRST = ["Backup revived", "Backup s2", "Backup s3", "Peer after restore"];

    it("after the workspace was written: puts it back, stores the record all the same, and keeps an edit another device made before the reload", async () => {
      const { cloud, page } = await restoredWhole({ write: "afterWorkspace" });
      // A write that fails part way puts every key back as it was (audit DATA-03).
      expect(storedTitles()).toEqual(["Cloud only", "Cloud s1", "Cloud s2", "Cloud s3"]);
      const hash = (title: string) => page.hashEntityJson(JSON.stringify(story("s1", title)));
      expect(baselineHashes("s1")).toEqual([hash("Backup s1"), hash("Cloud s1")]);
      cloud.putEntity("s1", story("s1", "Peer after restore"));

      const after = await reload(cloud, page);
      expect(cloud.liveStories()).toEqual(PEER_FIRST);
      expect(after.stories).toEqual(PEER_FIRST);
      expect(after.storyWrites).toEqual([]);
    });

    it("before the workspace, with no room for the record either: the one from before stays, and the reload takes the account's copy", async () => {
      const { cloud, page } = await restoredWhole({ write: "nothing" });
      expect(storedTitles()).toEqual(["Cloud only", "Cloud s1", "Cloud s2", "Cloud s3"]);
      expect(baselineHashes("s1")).toEqual([
        page.hashEntityJson(JSON.stringify(story("s1", "Cloud s1"))),
      ]);
      cloud.putEntity("s1", story("s1", "Peer after restore"));

      const after = await reload(cloud, page);
      expect(cloud.liveStories()).toEqual(PEER_FIRST);
      expect(after.stories).toEqual(PEER_FIRST);
      expect(after.storyWrites).toEqual([]);
    });
  });

  describe("and this page saves its copy from before it over the restored one", () => {
    // Any change to the workspace saves the whole of it from memory, which
    // still holds the copies from before the restore until the reload: a
    // kudos arriving, an agent action, a reload stopped at a prompt.
    async function savedBack(opts: { record?: boolean } = {}) {
      const { cloud, page } = await restoredWhole(opts);
      page.useWorkspaceStore.setState({});
      expect(storedTitles()).toEqual(["Cloud only", "Cloud s1", "Cloud s2", "Cloud s3"]);
      return reload(cloud, page).then((after) => ({ cloud, after }));
    }

    it("takes the account's copy of every item on the reload, and sends nothing", async () => {
      const { cloud, after } = await savedBack();
      const expected = ["Backup revived", ...BACKUP_THREE];
      expect(cloud.liveStories()).toEqual(expected);
      expect(after.stories).toEqual(expected);
      expect(after.storyWrites).toEqual([]);
    });

    it("CONTROL: without the restore's record, the same", async () => {
      const { cloud, after } = await savedBack({ record: false });
      const expected = ["Backup revived", ...BACKUP_THREE];
      expect(cloud.liveStories()).toEqual(expected);
      expect(after.stories).toEqual(expected);
      expect(after.storyWrites).toEqual([]);
    });

    it("CONTROL: a reload whose first pull fails sends only an edit made there, and the next load takes the account's copy of the rest", async () => {
      const { cloud, page } = await restoredWhole();
      page.useWorkspaceStore.setState({});
      expect(storedTitles()).toEqual(["Cloud only", "Cloud s1", "Cloud s2", "Cloud s3"]);
      page.syncEngine.stop();

      // The reload, offline for reads: no pull reaches the account.
      cloud.failingReads.add("user_entities");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const offline = await loadPage();
      await startSync(offline, cloud.client());
      const before = cloud.writes.length;
      await act(async () => {
        const ws = offline.useWorkspaceStore.getState();
        const s2 = ws.stories.find((x) => x.id === "s2");
        ws.upsertStory({ ...s2!, title: "Edited after reload" });
        await sleep(30);
        await offline.syncEngine.flushAllNow();
      });
      expect(cloud.writes.slice(before).map((w) => w.id)).toEqual(["s2"]);
      cloud.failingReads.clear();
      vi.restoreAllMocks();

      const after = await reload(cloud, offline);
      const expected = ["Backup revived", "Backup s1", "Backup s3", "Edited after reload"];
      expect(cloud.liveStories()).toEqual(expected);
      expect(after.stories).toEqual(expected);
      expect(after.storyWrites).toEqual([]);
    });
  });
});

describe("after a whole restore and its reload, a later edit that puts an item back as it was before the restore", () => {
  /**
   * The account and this browser hold risk r1 at probability 4; the backup
   * has 3. The owner restores it whole and the page reloads. A later page
   * then sets r1 to `probability` (4 re-applies the change the restore
   * undid), but can't send it before it closes. Returns r1's probability on
   * the next load and in the account.
   */
  async function editedLater(probability: 4 | 5) {
    localStorage.clear();
    const cloud = makeCloud();
    const r1 = (p: number) => ({
      id: "r1",
      title: "Vendor slips",
      probability: p,
      impact: 3,
      status: "open",
      raisedAt: "2026-12-01",
    });
    localStorage.setItem(WS_KEY, persistedWorkspace("Cloud team", [], { risks: [r1(4)] }));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloud.putEntity("r1", r1(4), false, RISK);
    const page = await loadPage();
    await startSync(page, cloud.client());
    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Cloud team", [], { risks: [r1(3)] }),
    });
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    replaceHere(page, backup);
    await reload(cloud, page);

    const account = () =>
      (cloud.userEntities.get(`${RISK}|r1`)?.payload as { probability: number }).probability;
    const here = (p: Page) => p.useWorkspaceStore.getState().risks.find((r) => r.id === "r1");
    const later = await loadPage();
    await startSync(later, cloud.client());
    expect(here(later)?.probability).toBe(3);
    cloud.failingKinds.add(RISK);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await act(async () => {
      later.useWorkspaceStore.getState().upsertRisk({ ...here(later)!, probability });
      await sleep(30);
      await later.syncEngine.flushAllNow();
    });
    expect(account()).toBe(3);
    // Closed while still offline: the push stop() tries fails too.
    later.syncEngine.stop();
    await act(async () => {
      await sleep(30);
    });
    expect(account()).toBe(3);
    cloud.failingKinds.clear();
    vi.restoreAllMocks();

    const next = await loadPage();
    await startSync(next, cloud.client());
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await sleep(50);
      await next.syncEngine.flushAllNow();
    });
    next.syncEngine.stop();
    return { here: here(next)?.probability, account: account() };
  }

  it("keeps it on the next load and sends it", async () => {
    expect(await editedLater(4)).toEqual({ here: 4, account: 4 });
  });

  it("CONTROL: an edit to any other value, the same", async () => {
    expect(await editedLater(5)).toEqual({ here: 5, account: 5 });
  });
});

describe("after a whole restore, another tab of this browser saves its copies from before it over the restored ones", () => {
  /**
   * Two tabs of one browser, in step with the account: A restores, and the
   * restore's own rows reach B by realtime one by one. B applies s1's, then
   * A writes this browser; B is told of the restore, but before its reload
   * goes through it applies s2's and saves its workspace, s3 still its old
   * copy.
   */
  async function twoTabs({ record = true }: { record?: boolean } = {}) {
    localStorage.clear();
    const cloud = makeCloud();
    const cloudStories = ["s1", "s2", "s3"].map((id) => story(id, `Cloud ${id}`));
    localStorage.setItem(WS_KEY, persistedWorkspace("Cloud team", cloudStories));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloudStories.forEach((s) => cloud.putEntity(s.id, s));
    const a = await loadPage();
    await startSync(a, cloud.client());
    // Realtime now reaches tab B.
    const b = await loadPage();
    await startSync(b, cloud.client());
    const backup = backupFile(a, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        story("s1", "Backup s1"),
        story("s2", "Backup s2"),
        story("s3", "Backup s3"),
      ]),
    });

    expect(await a.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    cloud.echoStory("s1");
    if (record) replaceHere(a, backup);
    else a.restoreBackup(backup, localStorage);
    // B is told: its record writes still waiting go out.
    b.forgetLocalDataInMemory("restored");
    return { cloud, a, b };
  }

  /** B's reload: its pagehide writes, then it stops. */
  function reloadB(b: Page) {
    b.flushEntityBaselineWrites();
    b.syncEngine.stop();
  }

  it("takes the account's copy of every item on A's reload, and sends nothing", async () => {
    const { cloud, a, b } = await twoTabs();
    cloud.echoStory("s2");
    expect(storedTitles()).toEqual(["Backup s1", "Backup s2", "Cloud s3"]);
    reloadB(b);

    const after = await reload(cloud, a);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
  });

  it("CONTROL: without the restore's record, the same", async () => {
    const { cloud, a, b } = await twoTabs({ record: false });
    cloud.echoStory("s2");
    expect(storedTitles()).toEqual(["Backup s1", "Backup s2", "Cloud s3"]);
    reloadB(b);

    const after = await reload(cloud, a);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
  });

  it("keeps the copy from before a restored row B applied, so A saving its own copy changes nothing either", async () => {
    // B's record of s1, the restored row it applied, went out after A's.
    const { cloud, a, b } = await twoTabs();
    a.useWorkspaceStore.setState({});
    expect(storedTitles()).toEqual(["Cloud s1", "Cloud s2", "Cloud s3"]);
    reloadB(b);

    const after = await reload(cloud, a);
    expect(cloud.liveStories()).toEqual(BACKUP_THREE);
    expect(after.stories).toEqual(BACKUP_THREE);
    expect(after.storyWrites).toEqual([]);
  });
});

describe("a tool's edit that never got through before the owner restored a backup", () => {
  it("isn't merged into what another device saves after the restore", async () => {
    localStorage.clear();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cloud = makeCloud();
    localStorage.setItem(WS_KEY, persistedWorkspace("Cloud team", []));
    localStorage.setItem(TOOL, JSON.stringify(["old note"]));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloud.putState(TOOL, ["old note"]);
    const page = await loadPage();
    const hook = renderHook(() => page.usePersisted<string[]>(TOOL, []));
    await startSync(page, cloud.client());
    cloud.failing.add("user_state");
    act(() => hook.result.current[1](["old note", "written offline"]));
    await act(async () => page.syncEngine.flushAllNow());
    cloud.failing.clear();

    const backup = backupFile(page, {
      [WS_KEY]: persistedWorkspace("Backup team", []),
      [TOOL]: JSON.stringify(["backup note"]),
    });
    expect(await page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    replaceHere(page, backup);
    window.dispatchEvent(new Event("pagehide"));
    page.syncEngine.stop();
    hook.unmount();
    cloud.putState(TOOL, ["from the phone"]);

    const next = await loadPage();
    const reopened = renderHook(() => next.usePersisted<string[]>(TOOL, []));
    await startSync(next, cloud.client());
    expect(reopened.result.current[0]).toEqual(["from the phone"]);
    expect(cloud.userState.get(TOOL)?.payload).toEqual(["from the phone"]);
    next.syncEngine.stop();
    reopened.unmount();
    warn.mockRestore();
  });
});

describe("what the account refuses for its size", () => {
  /** Two bytes a letter, over the 512 KB an entity may take. */
  const BIG_TITLE = "س".repeat(300_000);
  /** Over the 1 MB a tool's saved state may take. */
  const BIG_NOTE = "ن".repeat(600_000);

  /** A page load with the notes tool open and sync started. */
  async function open(cloud: ReturnType<typeof makeCloud>) {
    const page = await loadPage();
    const hook = renderHook(() => page.usePersisted<string[]>(TOOL, []));
    await startSync(page, cloud.client());
    const close = () => {
      window.dispatchEvent(new Event("pagehide"));
      page.syncEngine.stop();
      hook.unmount();
    };
    return { page, hook, close };
  }

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("leaves a tool's changes here through a reload, next to another device's", async () => {
    const cloud = makeCloud();
    localStorage.setItem(TOOL, JSON.stringify(["old note"]));
    cloud.putState(TOOL, ["old note"]);
    const first = await open(cloud);
    act(() => first.hook.result.current[1](["old note", BIG_NOTE]));
    await act(async () => first.page.syncEngine.flushAllNow());
    expect(cloud.userState.get(TOOL)?.payload).toEqual(["old note"]);

    // The phone saves the tool, and this page is loaded again.
    first.close();
    cloud.putState(TOOL, ["old note", "from the phone"]);
    const second = await open(cloud);
    const both = ["old note", BIG_NOTE, "from the phone"];
    expect(second.hook.result.current[0]).toEqual(both);
    expect(stored(TOOL)).toEqual(both);

    // Made to fit, it goes up, and later loads take the account's copy as usual.
    act(() => second.hook.result.current[1](["old note", "short", "from the phone"]));
    await act(async () => second.page.syncEngine.flushAllNow());
    second.close();
    expect(cloud.userState.get(TOOL)?.payload).toEqual(["old note", "short", "from the phone"]);
    cloud.putState(TOOL, ["only this"]);
    const third = await open(cloud);
    expect(third.hook.result.current[0]).toEqual(["only this"]);
    third.close();
  });

  it("doesn't stop a backup that holds it from being restored, and stays in this browser", async () => {
    const cloud = makeCloud();
    localStorage.setItem(WS_KEY, persistedWorkspace("Cloud team", [story("s1", "Cloud s1")]));
    localStorage.setItem(TOOL, JSON.stringify(["old note"]));
    cloud.putState(SCALARS_KEY, { teamName: "Cloud team", maturityLevel: null });
    cloud.putState(TOOL, ["old note"]);
    cloud.putEntity("s1", story("s1", "Cloud s1"));
    // One it holds a smaller copy of, and one deleted here since the backup.
    cloud.putEntity("grown", story("grown", "Small once"));
    cloud.putEntity("deleted", {}, true);

    const first = await open(cloud);
    const backup = backupFile(first.page, {
      [WS_KEY]: persistedWorkspace("Backup team", [
        story("s1", "Backup s1"),
        story("grown", `Grown ${BIG_TITLE}`),
        story("deleted", `Back ${BIG_TITLE}`),
        story("s2", "Backup s2"),
      ]),
      [TOOL]: JSON.stringify(["old note", BIG_NOTE]),
    });
    expect(await first.page.restoreBackupToAccount(backup.keys)).toEqual({ ok: true });
    replaceHere(first.page, backup);
    first.close();

    // The account has all it can take.
    expect(cloud.liveStories()).toEqual(["Backup s1", "Backup s2", "Small once"]);
    expect(cloud.userState.get(SCALARS_KEY)?.payload).toMatchObject({ teamName: "Backup team" });

    // The rest is here after the reload, and the page says the account refused it.
    const second = await open(cloud);
    const titles = () =>
      second.page.useWorkspaceStore.getState().stories.map((x) => {
        const title = (x as unknown as { title: string }).title;
        return `${title.split(" ")[0]} ${title.length > 1000 ? "big" : "small"}`;
      });
    const all = ["Back big", "Backup small", "Backup small", "Grown big"];
    expect(titles().sort()).toEqual(all);
    expect(second.hook.result.current[0]).toEqual(["old note", BIG_NOTE]);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await sleep(50);
      await second.page.syncEngine.flushAllNow();
    });
    expect(titles().sort()).toEqual(all);
    const { useRefusedSync } = await import("@/lib/sync/refused");
    expect(useRefusedSync.getState().ids.slice().sort()).toEqual([
      `blob:${TOOL}`,
      `entity:${STORY}`,
    ]);
    second.close();
  });
});
