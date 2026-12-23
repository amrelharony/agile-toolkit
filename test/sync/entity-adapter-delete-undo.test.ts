/**
 * A delete or an Undo must survive a pull that lands before the push (DATA-07).
 *
 * A pull runs on window focus, on a tab coming back into view and on every
 * realtime reconnect, so one can land inside the push debounce (1 s for
 * stories) or be in flight when the user acts. Before the fix:
 * - the first delete after a page load queued no tombstone (the adapter's
 *   live-id snapshot was empty until a local change or a push), the pull
 *   dropped the story from its record of what the server holds, nothing was
 *   sent, and the next pull brought the story back;
 * - an Undo inside the debounce left the delete queued, so the pull took the
 *   restored story away again and the push tombstoned it on every device.
 *
 * Real path: localStorage -> workspace-store rehydrate -> its dynamic import
 * of sync/register (the real entity adapters) -> the real syncEngine (its
 * focus handler and realtime callbacks) -> the Backlog Health delete helper
 * with its Undo. Only Supabase is a double: an in-memory user_entities table
 * stamped like the 0005 trigger, plus the realtime callbacks.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyWorkspace } from "@/lib/stores/workspace-types";

const OWNER = "owner-1";
const WS_KEY = "agile-toolkit:workspace";
const STORY = "workspace:story";

type EntityRow = {
  kind: string;
  entity_id: string;
  payload: unknown;
  deleted: boolean;
  updated_at: string;
  client_id: string;
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function makeCloud() {
  const entities = new Map<string, EntityRow>();
  const upserts: Array<{ kind: string; id: string; deleted: boolean }> = [];
  const realtime = new Map<string, (p: { eventType: string; new: unknown; old: null }) => void>();
  let clock = Date.parse("2026-12-10T00:00:00.000Z");
  const stamp = () => new Date(++clock).toISOString();
  let status: ((s: string) => void) | null = null;
  const channel = {
    topic: `realtime:user-sync:${OWNER}`,
    on(_type: string, filter: { table: string }, cb: (p: never) => void) {
      realtime.set(filter.table, cb as never);
      return channel;
    },
    subscribe(cb?: (s: string) => void) {
      status = cb ?? null;
      return channel;
    },
  };
  const from = (table: string) => {
    const filters: Record<string, unknown> = {};
    let gtId: string | null = null;
    let upserting: Record<string, unknown>[] | null = null;
    const run = () => {
      if (upserting) {
        const out: unknown[] = [];
        for (const r of upserting) {
          const updated_at = stamp();
          if (table === "user_entities") {
            entities.set(`${r.kind}|${r.entity_id}`, {
              kind: r.kind as string,
              entity_id: r.entity_id as string,
              payload: clone(r.payload),
              deleted: Boolean(r.deleted),
              updated_at,
              client_id: r.client_id as string,
            });
            upserts.push({
              kind: r.kind as string,
              id: r.entity_id as string,
              deleted: Boolean(r.deleted),
            });
            out.push({ entity_id: r.entity_id, updated_at });
          } else {
            out.push({ updated_at });
          }
        }
        upserting = null;
        return { data: out, error: null };
      }
      if (table === "user_entities") {
        const rows = Array.from(entities.values())
          .filter((r) => r.kind === filters.kind)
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
      return { data: [], error: null };
    };
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (k: string, v: unknown) => {
        filters[k] = v;
        return b;
      },
      order: () => b,
      limit: () => b,
      gt: (_k: string, v: string) => {
        gtId = v;
        return b;
      },
      upsert: (rows: unknown) => {
        upserting = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[];
        return b;
      },
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => {
        const r = run();
        return { data: r.data[0], error: null };
      },
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return b;
  };
  const sb = {
    getChannels: () => [],
    channel: () => channel,
    removeChannel: async () => "ok",
    from,
  } as unknown as SupabaseClient;
  /** Another device writes the row (this tab isn't told). */
  const put = (id: string, payload: unknown, deleted = false) => {
    entities.set(`${STORY}|${id}`, {
      kind: STORY,
      entity_id: id,
      payload: clone(payload),
      deleted,
      updated_at: stamp(),
      client_id: "peer",
    });
  };
  return {
    sb,
    put,
    /** Another device creates the story, and this tab hears it live. */
    putLive(id: string, payload: unknown) {
      put(id, payload);
      const row = clone(entities.get(`${STORY}|${id}`)!);
      realtime.get("user_entities")?.({ eventType: "INSERT", new: row, old: null });
    },
    /** The realtime channel comes back (CHANNEL_ERROR -> SUBSCRIBED). */
    reconnect: () => status?.("SUBSCRIBED"),
    story: (id: string) => entities.get(`${STORY}|${id}`),
    storyUpserts: () => upserts.filter((u) => u.kind === STORY),
  };
}

const S1 = { id: "s1", title: "Delete me (or undo)", status: "todo" };
const S2 = { id: "s2", title: "Another story", status: "todo" };
const S3 = { id: "s3", title: "Made on another device", status: "todo" };

let stopEngine: (() => void) | null = null;
afterEach(() => {
  stopEngine?.();
  stopEngine = null;
});

/** A fresh page whose cache holds what the cloud holds (s1, s2). */
async function openPage() {
  const cloud = makeCloud();
  cloud.put("s1", S1);
  cloud.put("s2", S2);
  localStorage.clear();
  localStorage.setItem(
    WS_KEY,
    JSON.stringify({ version: 1, state: { ...emptyWorkspace, stories: [S1, S2] } })
  );
  vi.resetModules();
  const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const { syncEngine } = await import("@/lib/sync/engine");
  const { deleteStoryKeepingUndo } = await import("@/lib/stories/delete");
  for (let i = 0; i < 300; i++) {
    if (useWorkspaceStore.persist.hasHydrated() && _debugListAdapters().entities.includes(STORY))
      break;
    await sleep(10);
  }
  if (!_debugListAdapters().entities.includes(STORY)) throw new Error("registrations missing");
  stopEngine = () => syncEngine.stop();
  const ids = () => useWorkspaceStore.getState().stories.map((s) => s.id);
  /** The window gets focus back: the engine pulls every collection. */
  const focusPull = async () => {
    window.dispatchEvent(new Event("focus"));
    await sleep(30);
  };
  /** Sign-in sync: the initial pull, then whatever push it scheduled. */
  const signIn = async () => {
    await syncEngine.start(cloud.sb, OWNER);
    await syncEngine.whenReady();
    await syncEngine.flushAllNow();
  };
  /** The story edit a user makes before anything else, already sent. */
  const editS2 = async () => {
    useWorkspaceStore.getState().upsertStory({ ...S2, title: "Another story (edited)" } as never);
    await syncEngine.flushAllNow();
  };
  return { cloud, syncEngine, deleteStoryKeepingUndo, ids, focusPull, signIn, editS2 };
}

/** Signed in and in step with the cloud: nothing was uploaded. */
async function openSyncedPage() {
  const page = await openPage();
  await page.signIn();
  expect(page.cloud.storyUpserts()).toEqual([]);
  return page;
}

describe("a delete with a pull before its push", () => {
  it("is sent when it is the first change after the page loaded (focus pull)", async () => {
    const p = await openSyncedPage();
    p.deleteStoryKeepingUndo("s1");
    await p.focusPull(); // inside the 1 s push debounce
    expect(p.ids()).toEqual(["s2"]);
    await p.syncEngine.flushAllNow();
    await p.focusPull(); // any later pull

    expect(p.cloud.storyUpserts()).toEqual([{ kind: STORY, id: "s1", deleted: true }]);
    expect(p.cloud.story("s1")?.deleted).toBe(true);
    expect(p.ids()).toEqual(["s2"]);
  }, 30_000);

  it("is sent when the pull comes from a realtime reconnect", async () => {
    const p = await openSyncedPage();
    p.deleteStoryKeepingUndo("s1");
    p.cloud.reconnect();
    await sleep(30);
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.storyUpserts()).toEqual([{ kind: STORY, id: "s1", deleted: true }]);
    expect(p.ids()).toEqual(["s2"]);
  }, 30_000);

  it("is sent when made before the sign-in's first pull", async () => {
    const p = await openPage();
    p.deleteStoryKeepingUndo("s1");
    await p.signIn();
    await p.focusPull();

    expect(p.cloud.storyUpserts()).toEqual([{ kind: STORY, id: "s1", deleted: true }]);
    expect(p.ids()).toEqual(["s2"]);
  }, 30_000);

  it("is sent for a story another device created that this tab got live", async () => {
    const p = await openSyncedPage();
    p.cloud.putLive("s3", S3);
    expect(p.ids()).toEqual(["s1", "s2", "s3"]);
    p.deleteStoryKeepingUndo("s3");
    await p.focusPull();
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.storyUpserts()).toEqual([{ kind: STORY, id: "s3", deleted: true }]);
    expect(p.cloud.story("s3")?.deleted).toBe(true);
    expect(p.ids()).toEqual(["s1", "s2"]);
  }, 30_000);

  // This tab missed the realtime event, so only a pull told it about s3: the
  // record a pull keeps of what this tab holds is the only one with s3 in it.
  it("is sent for a story another device created that this tab got from a pull", async () => {
    const p = await openSyncedPage();
    p.cloud.put("s3", S3);
    await p.focusPull();
    expect(p.ids()).toEqual(["s1", "s2", "s3"]);
    p.deleteStoryKeepingUndo("s3");
    await p.focusPull(); // inside the 1 s push debounce
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.storyUpserts()).toEqual([{ kind: STORY, id: "s3", deleted: true }]);
    expect(p.cloud.story("s3")?.deleted).toBe(true);
    expect(p.ids()).toEqual(["s1", "s2"]);
  }, 30_000);
});

describe("an Undo with a pull before the push", () => {
  it("keeps the story, here and in the cloud, when the Undo came inside the debounce", async () => {
    const p = await openSyncedPage();
    await p.editS2();
    const undo = p.deleteStoryKeepingUndo("s1");
    undo?.();
    expect(p.ids()).toEqual(["s1", "s2"]);
    await p.focusPull(); // inside the debounce after the Undo
    expect(p.ids()).toEqual(["s1", "s2"]);
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.storyUpserts().filter((u) => u.id === "s1")).toEqual([]);
    expect(p.cloud.story("s1")?.deleted).toBe(false);
    expect(p.ids()).toEqual(["s1", "s2"]);
  }, 30_000);

  it("keeps the story when the delete was the first change after the page loaded", async () => {
    const p = await openSyncedPage();
    const undo = p.deleteStoryKeepingUndo("s1");
    undo?.();
    await p.focusPull();
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.story("s1")?.deleted).toBe(false);
    expect(p.ids()).toEqual(["s1", "s2"]);
  }, 30_000);
});

// The Undo toast stays up for 8 s; the tombstone is pushed 1 s after the
// delete. An Undo after that push used to be reversed by the next pull: the
// push had dropped the story from the adapter's record of what the server
// holds, so the pull took this tab's own tombstone for someone else's.
describe("an Undo clicked after the deletion was sent", () => {
  it("brings the story back, here and in the cloud, through a pull before the re-upload", async () => {
    const p = await openSyncedPage();
    const undo = p.deleteStoryKeepingUndo("s1");
    await p.syncEngine.flushAllNow(); // the tombstone is sent
    expect(p.cloud.story("s1")?.deleted).toBe(true);
    undo?.();
    await p.focusPull(); // inside the debounce after the Undo
    expect(p.ids()).toEqual(["s1", "s2"]);
    await p.syncEngine.flushAllNow();
    await p.focusPull();

    expect(p.cloud.story("s1")?.deleted).toBe(false);
    expect(p.cloud.storyUpserts()).toEqual([
      { kind: STORY, id: "s1", deleted: true },
      { kind: STORY, id: "s1", deleted: false },
    ]);
    expect(p.ids()).toEqual(["s1", "s2"]);
  }, 30_000);

  it("still gives way to another device's later delete", async () => {
    const p = await openSyncedPage();
    const undo = p.deleteStoryKeepingUndo("s1");
    await p.syncEngine.flushAllNow();
    undo?.();
    p.cloud.put("s1", {}, true); // another device deletes it after this tab did
    await p.focusPull();
    await p.syncEngine.flushAllNow();

    expect(p.ids()).toEqual(["s2"]);
    expect(p.cloud.story("s1")?.deleted).toBe(true);
  }, 30_000);
});
