/**
 * Audit V3 DATA-09 (review follow-up), with DATA-05's sync baseline: a
 * workspace saved by a newer version of the app must not make this browser
 * revert another device's edit in the cloud.
 *
 * The first fix refused every workspace save while the stored copy was
 * newer, but the sync baseline is its own key and kept moving after each
 * pull, realtime row and push. So the cached copy froze while the baseline
 * moved on, and on the next load each entity whose cache differed from it
 * counted as an unsent local edit and was uploaded over the newer cloud row,
 * again on every reload. Now the newer copy is kept aside
 * (lib/stores/newer-copy) and saving goes on, so cache and baseline agree.
 *
 * The harness is the reviewer's probe, from
 * test/sync/entity-adapter-stale-cache.test.ts: localStorage -> the
 * workspace store's load -> its import of sync/register (the real entity
 * adapters) -> the real sync engine. Only Supabase is a double. It needs
 * nothing from the DATA-05 baseline, so it runs on master and on the
 * integration branches alike.
 */

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Workspace } from "@/lib/stores/workspace-types";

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

type Story = { id: string; title: string; status: string };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** A payload as Postgres jsonb hands it back: keys by length, then bytewise. */
const jsonbOrder = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(jsonbOrder);
  if (v === null || typeof v !== "object") return v;
  const keys = Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(keys.map((k) => [k, jsonbOrder((v as Record<string, unknown>)[k])]));
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function makeCloud() {
  const entities = new Map<string, EntityRow>();
  const upserts: Array<{ kind: string; id: string; deleted: boolean; payload: unknown }> = [];
  const realtime = new Map<string, (p: { eventType: string; new: unknown; old: null }) => void>();
  /** offline: writes fail. readFails: user_entities reads fail. jsonb: reads
   *  hand payload keys back in jsonb's order, as the real server does. */
  const state = { offline: false, readFails: false, jsonb: false };
  let clock = Date.parse("2026-12-10T00:00:00.000Z");
  const stamp = () => new Date(++clock).toISOString();
  const channel = {
    topic: `realtime:user-sync:${OWNER}`,
    on(_type: string, filter: { table: string }, cb: (p: never) => void) {
      realtime.set(filter.table, cb as never);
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
        if (state.offline) {
          upserting = null;
          return { data: null, error: { message: "Failed to fetch" } };
        }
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
              payload: clone(r.payload),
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
        if (state.readFails) return { data: null, error: { message: "Failed to fetch" } };
        const rows = Array.from(entities.values())
          .filter((r) => r.kind === filters.kind)
          .filter((r) => gtId === null || r.entity_id > gtId)
          .sort((a, b) => (a.entity_id < b.entity_id ? -1 : 1))
          .map((r) => ({
            entity_id: r.entity_id,
            payload: state.jsonb ? jsonbOrder(clone(r.payload)) : clone(r.payload),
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
        return { data: (r.data as unknown[] | null)?.[0] ?? null, error: r.error };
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
  /** Another device or an MCP agent writes the row (this tab isn't told).
   *  `at` sets an older updated_at (a row the server rolled back to). */
  const put = (id: string, payload: unknown, clientId: string, deleted = false, at?: string) => {
    entities.set(`${STORY}|${id}`, {
      kind: STORY,
      entity_id: id,
      payload: clone(payload),
      deleted,
      updated_at: at ?? stamp(),
      client_id: clientId,
    });
  };
  return {
    sb,
    state,
    upserts,
    put,
    /** A peer's write that reaches this tab over realtime. */
    putLive(id: string, payload: unknown, clientId: string) {
      put(id, payload, clientId);
      const row = clone(entities.get(`${STORY}|${id}`)!);
      if (state.jsonb) row.payload = jsonbOrder(row.payload);
      realtime.get("user_entities")?.({ eventType: "UPDATE", new: row, old: null });
    },
    story: (id: string) => entities.get(`${STORY}|${id}`),
    storyTitle: (id: string) =>
      (entities.get(`${STORY}|${id}`)?.payload as { title?: string })?.title,
  };
}
type Cloud = ReturnType<typeof makeCloud>;

/** A fresh page load over whatever localStorage holds now. */
async function openPage() {
  vi.resetModules();
  const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
  // A build whose shell loads the workspace (not its module) needs the load asked for.
  if (!useWorkspaceStore.persist.hasHydrated()) await useWorkspaceStore.persist.rehydrate();
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const { syncEngine } = await import("@/lib/sync/engine");
  for (let i = 0; i < 300; i++) {
    if (useWorkspaceStore.persist.hasHydrated() && _debugListAdapters().entities.includes(STORY))
      break;
    await sleep(10);
  }
  if (!_debugListAdapters().entities.includes(STORY)) throw new Error("registrations missing");
  open.push(syncEngine);
  const titles = () =>
    useWorkspaceStore
      .getState()
      .stories.map((s) => ({ id: s.id, title: (s as unknown as Story).title }));
  const setStories = (stories: Story[]) =>
    useWorkspaceStore.setState({ stories: stories as unknown as Workspace["stories"] });
  return { useWorkspaceStore, syncEngine, titles, setStories };
}
type Page = Awaited<ReturnType<typeof openPage>>;

/** Sign-in sync: the initial pull, then the push the engine schedules. */
async function sync(page: Page, cloud: Cloud) {
  await page.syncEngine.start(cloud.sb, OWNER);
  await page.syncEngine.whenReady();
  await page.syncEngine.flushAllNow();
}

let open: Array<{ stop(): void }> = [];

beforeEach(() => {
  localStorage.clear();
  open = [];
});

afterEach(() => {
  open.forEach((engine) => engine.stop());
});

const story = (id: string, title: string, status = "todo"): Story => ({ id, title, status });
const cached = () =>
  JSON.parse(localStorage.getItem(WS_KEY)!) as {
    state: { stories: Story[] };
    version: number;
  };

describe("a workspace saved by a newer version, with cloud sync (DATA-09)", () => {
  it("(control) a current copy that got B's edit live takes B's later state on the next load", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    localStorage.setItem(
      WS_KEY,
      JSON.stringify({ state: { stories: [story("s1", "first")] }, version: 1 })
    );
    const page1 = await openPage();
    await sync(page1, cloud);
    cloud.putLive("s1", story("s1", "B's edit"), "peer-B");
    expect(page1.titles()).toEqual([{ id: "s1", title: "B's edit" }]);
    window.dispatchEvent(new Event("pagehide"));
    page1.syncEngine.stop();
    const page2 = await openPage();
    await sync(page2, cloud);
    expect(cloud.storyTitle("s1")).toBe("B's edit");
    expect(cloud.upserts).toEqual([]);
  }, 30_000);

  it("doesn't revert B's edit on the next load, and keeps the newer copy aside", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    // A newer build saved this browser's workspace (version 2).
    const newer = JSON.stringify({ state: { stories: [story("s1", "first")] }, version: 2 });
    localStorage.setItem(WS_KEY, newer);
    const page1 = await openPage();
    await sync(page1, cloud);
    cloud.putLive("s1", story("s1", "B's edit"), "peer-B");
    expect(page1.titles()).toEqual([{ id: "s1", title: "B's edit" }]);
    window.dispatchEvent(new Event("pagehide"));
    page1.syncEngine.stop();
    // Saving went on: the copy in use holds B's edit, and the newer copy is aside as saved.
    expect(cached().state.stories[0].title).toBe("B's edit");
    expect(localStorage.getItem(`${WS_KEY}:newer-copy`)).toBe(newer);

    const page2 = await openPage();
    await sync(page2, cloud);
    expect(cloud.storyTitle("s1")).toBe("B's edit");
    expect(cloud.upserts).toEqual([]);
    // And again on the load after that.
    page2.syncEngine.stop();
    const page3 = await openPage();
    await sync(page3, cloud);
    expect(cloud.storyTitle("s1")).toBe("B's edit");
    expect(cloud.upserts).toEqual([]);
  }, 30_000);
});
