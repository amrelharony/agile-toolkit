/**
 * A pull that changes nothing writes nothing (DATA-11).
 *
 * Every window focus, tab return and realtime reconnect pulls every entity
 * collection (about 150 of them). Each pull used to write its slice back to
 * the workspace store even when nothing differed: a store notification, and
 * a serialisation of the whole persisted workspace into localStorage, per
 * collection, on every alt-tab. Now a pull writes only a collection the merge
 * actually changed.
 *
 * Real path: localStorage -> workspace-store rehydrate -> its dynamic import
 * of sync/register (the real entity adapters) -> the real syncEngine (its
 * focus handler and realtime callbacks). Only Supabase is a double: an
 * in-memory user_entities table stamped like the 0005 trigger.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyWorkspace, type Workspace } from "@/lib/stores/workspace-types";

const OWNER = "owner-1";
const WS_KEY = "agile-toolkit:workspace";
const STORY = "workspace:story";
const SPRINT = "workspace:sprint";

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
/** A payload as Postgres jsonb hands it back: keys by length, then bytewise. */
const jsonbOrder = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(jsonbOrder);
  if (v === null || typeof v !== "object") return v;
  const keys = Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(keys.map((k) => [k, jsonbOrder((v as Record<string, unknown>)[k])]));
};

function makeCloud() {
  const entities = new Map<string, EntityRow>();
  const upserts: Array<{ kind: string; id: string }> = [];
  let clock = Date.parse("2026-12-10T00:00:00.000Z");
  const stamp = () => new Date(++clock).toISOString();
  const channel = {
    topic: `realtime:user-sync:${OWNER}`,
    on() {
      return channel;
    },
    subscribe() {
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
            upserts.push({ kind: r.kind as string, id: r.entity_id as string });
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
            // As the real server does: jsonb keeps its own key order.
            payload: jsonbOrder(clone(r.payload)),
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
  return {
    sb,
    upserts,
    /** Another device writes the row (this tab isn't told). */
    put(kind: string, id: string, payload: unknown, deleted = false) {
      entities.set(`${kind}|${id}`, {
        kind,
        entity_id: id,
        payload: clone(payload),
        deleted,
        updated_at: stamp(),
        client_id: "peer",
      });
    },
  };
}
type Cloud = ReturnType<typeof makeCloud>;

// Keys in an order jsonb doesn't keep ({id, status, title} comes back as
// {id, title, status}).
const S1 = { id: "s1", status: "todo", title: "First story" };
const S2 = { id: "s2", status: "todo", title: "Second story" };
const SP = { id: "sp1", name: "Sprint 1", goal: "Ship it" };

let stopEngine: (() => void) | null = null;
afterEach(() => {
  stopEngine?.();
  stopEngine = null;
  vi.restoreAllMocks();
});

/** A fresh page load over whatever localStorage holds now. */
async function openPage(cloud: Cloud) {
  vi.resetModules();
  const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const { syncEngine } = await import("@/lib/sync/engine");
  for (let i = 0; i < 300; i++) {
    if (useWorkspaceStore.persist.hasHydrated() && _debugListAdapters().entities.includes(STORY))
      break;
    await sleep(10);
  }
  if (!_debugListAdapters().entities.includes(STORY)) throw new Error("registrations missing");
  stopEngine = () => syncEngine.stop();
  const signIn = async () => {
    await syncEngine.start(cloud.sb, OWNER);
    await syncEngine.whenReady();
    await syncEngine.flushAllNow();
  };
  return { useWorkspaceStore, syncEngine, signIn };
}

/** Counts what a step writes: workspace-key localStorage writes, store
 *  notifications, and which workspace slices got a new value. */
async function watchWrites(
  store: Awaited<ReturnType<typeof openPage>>["useWorkspaceStore"],
  step: () => Promise<void>
) {
  let storageWrites = 0;
  const realSet = Storage.prototype.setItem;
  const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (k === WS_KEY) storageWrites++;
    return realSet.call(this, k, v);
  });
  let notifications = 0;
  const before = store.getState() as unknown as Record<string, unknown>;
  const stop = store.subscribe(() => {
    notifications++;
  });
  try {
    await step();
  } finally {
    stop();
    spy.mockRestore();
  }
  const after = store.getState() as unknown as Record<string, unknown>;
  const changed = Object.keys(emptyWorkspace).filter((k) => after[k] !== before[k]);
  return { storageWrites, notifications, changed };
}

const focusPull = async () => {
  window.dispatchEvent(new Event("focus"));
  await sleep(30);
};

/** Signed in, every local entity already on the cloud and acknowledged. */
async function openSyncedPage() {
  const cloud = makeCloud();
  localStorage.clear();
  localStorage.setItem(
    WS_KEY,
    JSON.stringify({
      version: 1,
      state: { ...emptyWorkspace, stories: [S1, S2], sprints: [SP] },
    })
  );
  const page = await openPage(cloud);
  await page.signIn(); // uploads the cached entities the cloud didn't have
  await focusPull(); // the cloud hands them back in jsonb's key order
  expect(cloud.upserts.map((u) => u.id).sort()).toEqual(["s1", "s2", "sp1"]);
  return { cloud, ...page };
}

describe("a pull that changes nothing", () => {
  it("writes nothing to the store or to localStorage on a window focus", async () => {
    const p = await openSyncedPage();
    const seen = await watchWrites(p.useWorkspaceStore, focusPull);

    expect(seen).toEqual({ storageWrites: 0, notifications: 0, changed: [] });
    expect(p.cloud.upserts).toHaveLength(3); // nothing sent again either
  }, 30_000);

  it("writes nothing when a cold load's cache already holds what the cloud holds", async () => {
    const first = await openSyncedPage();
    first.syncEngine.stop();
    window.dispatchEvent(new Event("pagehide"));

    const page = await openPage(first.cloud); // the same localStorage
    const seen = await watchWrites(page.useWorkspaceStore, page.signIn);

    expect(seen.changed).toEqual([]);
    expect(seen.notifications).toBe(0);
    expect(seen.storageWrites).toBe(0);
    expect(first.cloud.upserts).toHaveLength(3);
  }, 30_000);
});

describe("a pull that changes something", () => {
  it("writes only the collection that changed", async () => {
    const p = await openSyncedPage();
    p.cloud.put(STORY, "s2", { ...S2, title: "Renamed on another device" });
    const seen = await watchWrites(p.useWorkspaceStore, focusPull);

    expect(seen.changed).toEqual(["stories"]);
    expect(seen.notifications).toBe(1);
    expect(seen.storageWrites).toBe(1);
    const stories = p.useWorkspaceStore.getState().stories as unknown as Workspace["stories"];
    expect(stories.map((s) => (s as unknown as { title: string }).title)).toEqual([
      "First story",
      "Renamed on another device",
    ]);
  }, 30_000);

  it("adds an entity another device created, and removes one it deleted", async () => {
    const p = await openSyncedPage();
    p.cloud.put(SPRINT, "sp2", { id: "sp2", name: "Sprint 2", goal: "More" });
    p.cloud.put(STORY, "s1", {}, true);
    const seen = await watchWrites(p.useWorkspaceStore, focusPull);

    expect(seen.changed.sort()).toEqual(["sprints", "stories"]);
    expect(seen.storageWrites).toBe(2);
    expect(p.useWorkspaceStore.getState().sprints.map((s) => s.id)).toEqual(["sp1", "sp2"]);
    expect(p.useWorkspaceStore.getState().stories.map((s) => s.id)).toEqual(["s2"]);
  }, 30_000);
});
