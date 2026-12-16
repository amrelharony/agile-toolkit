/**
 * A browser that reopens with a clean cached copy of an entity must take
 * the cloud's newer row, not upload its old copy over it.
 *
 * The entity adapter's `lastPushed` lives in memory, so on a cold load
 * every cached entity that differed from the cloud looked like an edit made
 * here and never sent: it was kept and uploaded, silently reverting another
 * device's or an MCP agent's edit. A baseline stored per user and kind
 * (lib/sync/entity-baseline.ts) now tells a clean copy (take the cloud row)
 * from a real offline edit (keep it and push it, as before).
 *
 * Real path end to end: localStorage -> workspace-store rehydrate -> its
 * dynamic import of sync/register (the real entity adapters) -> the real
 * syncEngine start/whenReady -> flushAllNow (the push the engine schedules).
 * Each "page" is a fresh module graph over the same localStorage. Only
 * Supabase is a double: an in-memory user_entities table whose upsert stamps
 * updated_at like the 0005 trigger (now(), no conflict check), plus the
 * realtime callbacks the engine subscribes.
 */

import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyWorkspace, type Workspace } from "@/lib/stores/workspace-types";
import {
  entityBaselineKey,
  flushEntityBaselineWrites,
  hashEntityJson,
  loadEntityBaseline,
  replaceEntityBaseline,
  sameEntityJson,
  saveEntityBaseline,
  writeEntityBaselineSoon,
} from "@/lib/sync/entity-baseline";
import { forgetLocalDataInMemory } from "@/lib/utils/clear-local-data";

const OWNER = "owner-1";
const WS_KEY = "agile-toolkit:workspace";
const STORY = "workspace:story";
const STORY_BASELINE = entityBaselineKey(STORY);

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

describe("a clean cached entity on a cold load", () => {
  it("takes another device's later edit and uploads nothing", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    expect(page1.titles()).toEqual([{ id: "s1", title: "first" }]);
    page1.syncEngine.stop();

    // B edits the story while this browser is closed.
    cloud.put("s1", story("s1", "B's later edit", "done"), "peer-B");
    const page2 = await openPage();
    expect(page2.titles()).toEqual([{ id: "s1", title: "first" }]); // the cache
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "B's later edit" }]);
    expect(cloud.upserts).toEqual([]);
    expect(cloud.storyTitle("s1")).toBe("B's later edit");
  }, 30_000);

  it("keeps an MCP agent's server-side edit made while the browser was closed", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "before the agent ran"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();

    cloud.put("s1", story("s1", "renamed by agent via MCP", "in-progress"), "server-mcp");
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "renamed by agent via MCP" }]);
    expect(cloud.upserts).toEqual([]);
    expect(cloud.storyTitle("s1")).toBe("renamed by agent via MCP");
  }, 30_000);

  it("takes the later edit when this browser last got the story over realtime", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    // B's edit reaches this tab live, then the tab is closed straight away.
    cloud.putLive("s1", story("s1", "B's first edit"), "peer-B");
    expect(page1.titles()).toEqual([{ id: "s1", title: "B's first edit" }]);
    window.dispatchEvent(new Event("pagehide"));
    page1.syncEngine.stop();

    cloud.put("s1", story("s1", "B's second edit"), "peer-B");
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "B's second edit" }]);
    expect(cloud.upserts).toEqual([]);
  }, 30_000);

  it("takes the later edit after this browser's own push of the story", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.setStories([story("s1", "A's edit")]);
    await page1.syncEngine.flushAllNow();
    expect(cloud.storyTitle("s1")).toBe("A's edit");
    page1.syncEngine.stop();

    cloud.put("s1", story("s1", "B's later edit"), "peer-B");
    const before = cloud.upserts.length;
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "B's later edit" }]);
    expect(cloud.upserts.slice(before)).toEqual([]);
  }, 30_000);

  it("takes the later edit when the cloud handed the cached copy back with its keys in another order", async () => {
    const cloud = makeCloud();
    cloud.state.jsonb = true;
    const page1 = await openPage();
    await sync(page1, cloud);
    // Created here with its keys in an order jsonb doesn't keep ({id, title, status}).
    page1.setStories([{ id: "s1", status: "todo", title: "A's story" } as Story]);
    await page1.syncEngine.flushAllNow();
    expect(cloud.storyTitle("s1")).toBe("A's story");
    // A pull on focus stores the record from the cloud's copy, and the tab
    // goes before anything is sent again.
    window.dispatchEvent(new Event("focus"));
    await sleep(100);
    cloud.state.offline = true;
    window.dispatchEvent(new Event("pagehide"));
    page1.syncEngine.stop();
    await sleep(20);
    cloud.state.offline = false;

    cloud.put("s1", story("s1", "B's later edit", "done"), "peer-B");
    const before = cloud.upserts.length;
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "B's later edit" }]);
    expect(cloud.upserts.slice(before)).toEqual([]);
  }, 30_000);

  it("is not uploaded when the first pull fails and another entity is edited", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    cloud.put("s2", story("s2", "second"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();

    cloud.put("s1", story("s1", "B's later edit"), "peer-B");
    cloud.state.readFails = true; // a flaky load: the first pull fails
    const page2 = await openPage();
    // Every collection's failed pull logs a warning.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await sync(page2, cloud);
    } finally {
      warn.mockRestore();
    }
    expect(page2.titles()).toEqual([
      { id: "s1", title: "first" },
      { id: "s2", title: "second" },
    ]);
    page2.setStories([story("s1", "first"), story("s2", "A's edit")]);
    await page2.syncEngine.flushAllNow();

    expect(cloud.upserts.map((u) => u.id)).toEqual(["s2"]);
    expect(cloud.storyTitle("s1")).toBe("B's later edit");

    // The next load, with reads working again, still takes B's edit.
    cloud.state.readFails = false;
    page2.syncEngine.stop();
    const page3 = await openPage();
    await sync(page3, cloud);
    expect(page3.titles()).toEqual([
      { id: "s1", title: "B's later edit" },
      { id: "s2", title: "A's edit" },
    ]);
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s2"]);
  }, 30_000);

  it("takes the cloud row for a copy the record counts as clean besides, and never uploads it while the first pull fails", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "restored"), "peer-B");
    cloud.put("s2", story("s2", "second"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();
    // An owner's restore stored s1's record naming the copy from before it
    // (restore-account.ts), and a page that hadn't reloaded saved that copy.
    const at = Date.parse(cloud.story("s1")!.updated_at);
    const restored = hashEntityJson(JSON.stringify(story("s1", "restored")));
    const before = hashEntityJson(JSON.stringify(story("s1", "from before")));
    saveEntityBaseline(
      STORY,
      OWNER,
      new Map([["s1", { u: at, h: restored, was: [before] }]]),
      () => true
    );
    page1.setStories([story("s1", "from before"), story("s2", "second")]);

    cloud.state.readFails = true;
    const page2 = await openPage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await sync(page2, cloud);
    } finally {
      warn.mockRestore();
    }
    page2.setStories([story("s1", "from before"), story("s2", "A's edit")]);
    await page2.syncEngine.flushAllNow();
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s2"]);
    expect(cloud.storyTitle("s1")).toBe("restored");

    cloud.state.readFails = false;
    page2.syncEngine.stop();
    const page3 = await openPage();
    await sync(page3, cloud);
    expect(page3.titles()).toEqual([
      { id: "s1", title: "restored" },
      { id: "s2", title: "A's edit" },
    ]);
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s2"]);
  }, 30_000);

  it("takes the later edit when another tab of this browser pushed the copy it holds", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "v1"), "peer-B");
    const tabA = await openPage();
    await sync(tabA, cloud);
    const tabB = await openPage();
    await sync(tabB, cloud);
    // Tab A edits the story and pushes it. Tab B gets the new copy through
    // the shared workspace storage (its storage listener rehydrates), not
    // as an acknowledgement of its own.
    tabA.setStories([story("s1", "v2")]);
    await tabA.syncEngine.flushAllNow();
    await tabB.useWorkspaceStore.persist.rehydrate();
    expect(tabB.titles()).toEqual([{ id: "s1", title: "v2" }]);
    // Tab B then stores its baseline (another device's story reached it
    // live) as the browser is closed.
    cloud.putLive("s2", story("s2", "from B"), "peer-B");
    window.dispatchEvent(new Event("pagehide"));
    tabA.syncEngine.stop();
    tabB.syncEngine.stop();

    cloud.put("s1", story("s1", "v3 from B"), "peer-B");
    const before = cloud.upserts.length;
    const page = await openPage();
    await sync(page, cloud);

    expect(page.titles()).toEqual([
      { id: "s1", title: "v3 from B" },
      { id: "s2", title: "from B" },
    ]);
    expect(cloud.upserts.slice(before)).toEqual([]);
  }, 30_000);

  it("still honours a story another device deleted meanwhile", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();

    cloud.put("s1", {}, "peer-B", true);
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([]);
    expect(cloud.upserts).toEqual([]);
  }, 30_000);
});

describe("edits made here are still kept and sent", () => {
  it("pushes an offline edit the cloud never got", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    // Offline: the edit's push fails, then the tab is closed.
    cloud.state.offline = true;
    page1.setStories([story("s1", "A's offline edit")]);
    await page1.syncEngine.flushAllNow();
    page1.syncEngine.stop();
    await sleep(0);
    cloud.state.offline = false;
    expect(cloud.storyTitle("s1")).toBe("first");

    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "A's offline edit" }]);
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s1"]);
    expect(cloud.storyTitle("s1")).toBe("A's offline edit");
  }, 30_000);

  it("keeps an offline edit over a newer cloud row, as before", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();
    // Edited while signed out of sync (nothing could be sent).
    page1.setStories([story("s1", "A's offline edit")]);

    cloud.put("s1", story("s1", "B's edit"), "peer-B");
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "A's offline edit" }]);
    expect(cloud.storyTitle("s1")).toBe("A's offline edit");
  }, 30_000);

  it("sends a clean copy again when the cloud row is older than its acknowledged write", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.setStories([story("s1", "A's edit")]);
    await page1.syncEngine.flushAllNow();
    page1.syncEngine.stop();

    // The server lost that write: it holds an older row again.
    cloud.put("s1", story("s1", "first"), "peer-B", false, "2026-12-09T00:00:00.000Z");
    const before = cloud.upserts.length;
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([{ id: "s1", title: "A's edit" }]);
    expect(cloud.upserts.slice(before).map((u) => u.id)).toEqual(["s1"]);
    expect(cloud.storyTitle("s1")).toBe("A's edit");
  }, 30_000);

  it("uploads a story created here and never sent, and only that one", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page1 = await openPage();
    await sync(page1, cloud);
    page1.syncEngine.stop();
    page1.setStories([story("s1", "first"), story("s2", "created offline")]);

    cloud.put("s1", story("s1", "B's edit"), "peer-B");
    const page2 = await openPage();
    await sync(page2, cloud);

    expect(page2.titles()).toEqual([
      { id: "s1", title: "B's edit" },
      { id: "s2", title: "created offline" },
    ]);
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s2"]);
  }, 30_000);

  it("with no stored baseline (never synced here) still treats a difference as an edit", async () => {
    // A cache with no baseline beside it: the first load after the baseline
    // shipped. Nothing tells a clean copy from an offline edit, so the old
    // behaviour stands: the cached copy is kept and uploaded.
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "cloud"), "peer-B");
    localStorage.setItem(
      WS_KEY,
      JSON.stringify({ version: 1, state: { ...emptyWorkspace, stories: [story("s1", "cached")] } })
    );
    const page = await openPage();
    await sync(page, cloud);

    expect(page.titles()).toEqual([{ id: "s1", title: "cached" }]);
    expect(cloud.upserts.map((u) => u.id)).toEqual(["s1"]);
    // ...and from now on there is a baseline.
    expect(loadEntityBaseline(STORY, OWNER)?.has("s1")).toBe(true);
  }, 30_000);

  it("a fresh browser takes the cloud and uploads nothing", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "cloud"), "peer-B");
    const page = await openPage();
    await sync(page, cloud);
    expect(page.titles()).toEqual([{ id: "s1", title: "cloud" }]);
    expect(cloud.upserts).toEqual([]);
  }, 30_000);
});

describe("an open page with a story created here, which the cloud hands back in another key order", () => {
  /** Signed in, then s1 created here as {id, status, title}, an order jsonb
   *  doesn't keep, and pushed. `pushed` is the upload count after that. */
  async function createdHere(cloud: Cloud) {
    cloud.state.jsonb = true;
    const page = await openPage();
    await sync(page, cloud);
    page.setStories([{ id: "s1", status: "todo", title: "A's story" } as Story]);
    await page.syncEngine.flushAllNow();
    expect(cloud.storyTitle("s1")).toBe("A's story");
    return { page, pushed: cloud.upserts.length };
  }
  /** A pull, as on focus (visibility and the realtime channel coming back pull too). */
  async function pullOnFocus() {
    window.dispatchEvent(new Event("focus"));
    await sleep(100);
  }

  it("is not uploaded again by each pull", async () => {
    const cloud = makeCloud();
    const { page, pushed } = await createdHere(cloud);
    for (let i = 0; i < 3; i++) {
      await pullOnFocus();
      await page.syncEngine.flushAllNow();
    }
    expect(cloud.upserts.length).toBe(pushed);
    expect(page.titles()).toEqual([{ id: "s1", title: "A's story" }]);
  }, 30_000);

  it("takes another device's edit that arrives live just after a pull", async () => {
    const cloud = makeCloud();
    const { page, pushed } = await createdHere(cloud);
    await pullOnFocus();
    cloud.putLive("s1", story("s1", "B's edit", "done"), "peer-B");
    expect(page.titles()).toEqual([{ id: "s1", title: "B's edit" }]);
    await page.syncEngine.flushAllNow();

    expect(cloud.storyTitle("s1")).toBe("B's edit");
    expect(cloud.upserts.length).toBe(pushed);
  }, 30_000);

  it("takes an MCP agent's edit that only the next pull brings, after the wire was down", async () => {
    const cloud = makeCloud();
    const { page, pushed } = await createdHere(cloud);
    await pullOnFocus();
    // Offline for a moment: whatever this tab sends now fails.
    cloud.state.offline = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await page.syncEngine.flushAllNow();
    } finally {
      warn.mockRestore();
    }
    cloud.state.offline = false;
    // An agent renames the story meanwhile; no realtime row reaches this tab.
    cloud.put("s1", story("s1", "renamed by agent via MCP", "in-progress"), "server-mcp");
    await pullOnFocus();
    await page.syncEngine.flushAllNow();

    expect(page.titles()).toEqual([{ id: "s1", title: "renamed by agent via MCP" }]);
    expect(cloud.storyTitle("s1")).toBe("renamed by agent via MCP");
    expect(cloud.upserts.length).toBe(pushed);
  }, 30_000);

  it("still sends an edit made here after a pull", async () => {
    const cloud = makeCloud();
    const { page, pushed } = await createdHere(cloud);
    await pullOnFocus();
    page.setStories([{ id: "s1", status: "done", title: "A's edit" } as Story]);
    await page.syncEngine.flushAllNow();

    expect(cloud.storyTitle("s1")).toBe("A's edit");
    expect(cloud.upserts.length).toBe(pushed + 1);
  }, 30_000);
});

describe("the stored baseline", () => {
  it("is written when a push is acknowledged, not on every local change", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page = await openPage();
    await sync(page, cloud);

    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const baselineWrites = () => setItem.mock.calls.filter(([k]) => k === STORY_BASELINE).length;
    try {
      for (let i = 1; i <= 5; i++) page.setStories([story("s1", `drag ${i}`)]);
      expect(baselineWrites()).toBe(0);
      await page.syncEngine.flushAllNow();
      expect(baselineWrites()).toBe(1);
    } finally {
      setItem.mockRestore();
    }
    const stored = loadEntityBaseline(STORY, OWNER)!;
    expect(stored.get("s1")?.h).toBe(hashEntityJson(JSON.stringify(story("s1", "drag 5"))));
  }, 30_000);

  it("hashes an entity the same whatever order its keys are in", () => {
    const a = JSON.stringify({ id: "s1", status: "todo", title: "T", tags: [{ b: 1, a: 2 }] });
    const b = JSON.stringify({ tags: [{ a: 2, b: 1 }], title: "T", id: "s1", status: "todo" });
    expect(hashEntityJson(a)).toBe(hashEntityJson(b));
    expect(hashEntityJson(a)).not.toBe(hashEntityJson(a.replace('"T"', '"U"')));
  });

  it("tells a copy with its keys in another order from a changed one", () => {
    const a = JSON.stringify({ id: "s1", status: "todo", title: "T", tags: [{ b: 1, a: 2 }] });
    const b = JSON.stringify({ tags: [{ a: 2, b: 1 }], title: "T", id: "s1", status: "todo" });
    expect(sameEntityJson(a, b)).toBe(true);
    // Same length, one value changed.
    expect(sameEntityJson(a, b.replace('"T"', '"U"'))).toBe(false);
    // Array order is data.
    const c = JSON.stringify({ id: "s1", tags: ["x", "y"] });
    expect(sameEntityJson(c, JSON.stringify({ tags: ["y", "x"], id: "s1" }))).toBe(false);
    expect(sameEntityJson(c, JSON.stringify({ tags: ["x", "y"], id: "s1" }))).toBe(true);
    // Nothing recorded never matches.
    expect(sameEntityJson(undefined, a)).toBe(false);
  });

  it("drops a write still waiting when this browser's data is cleared", () => {
    const write = vi.fn();
    writeEntityBaselineSoon(STORY, write);
    // Clear data, Discard or a sign-out, then the reload's pagehide.
    forgetLocalDataInMemory("cleared");
    window.dispatchEvent(new Event("pagehide"));
    flushEntityBaselineWrites();
    expect(write).not.toHaveBeenCalled();
  });

  it("writes a write still waiting at once when a backup is restored", () => {
    const write = vi.fn();
    writeEntityBaselineSoon(STORY, write);
    forgetLocalDataInMemory("restored");
    expect(write).toHaveBeenCalledTimes(1);
    // ...and only once: the reload's pagehide finds nothing left.
    window.dispatchEvent(new Event("pagehide"));
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("is swept by Clear data even when another device's edit had just arrived", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page = await openPage();
    await sync(page, cloud);
    expect(localStorage.getItem(STORY_BASELINE)).not.toBeNull();
    // Its record waits a moment to be written.
    cloud.putLive("s1", story("s1", "B's edit"), "peer-B");
    const { clearLocalWorkspaceData } = await import("@/lib/utils/clear-local-data");
    clearLocalWorkspaceData({ broadcast: false });
    window.dispatchEvent(new Event("pagehide")); // the reload
    expect(localStorage.getItem(STORY_BASELINE)).toBeNull();
  }, 30_000);

  it("keeps what the server acknowledged last through a restored backup", async () => {
    const cloud = makeCloud();
    cloud.put("s1", story("s1", "first"), "peer-B");
    const page = await openPage();
    await sync(page, cloud);
    const { collectBackup, restoreBackup } = await import("@/lib/data/backup");
    const backup = collectBackup();
    // Another device's edit arrives live; its record waits a moment to be
    // written, and a backup is restored before that.
    cloud.putLive("s1", story("s1", "B's edit"), "peer-B");
    restoreBackup(backup);
    window.dispatchEvent(new Event("pagehide")); // the reload

    // The record stays beside this browser's cache, and says B's edit is
    // what the server holds.
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")?.h).toBe(
      hashEntityJson(JSON.stringify(story("s1", "B's edit")))
    );
    page.syncEngine.stop();

    // So the next load keeps the restored copy and sends it, as a change made
    // here. Left at "first", the record passed it for a clean copy, and B's
    // edit silently replaced it.
    const next = await openPage();
    await sync(next, cloud);
    expect(next.titles()).toEqual([{ id: "s1", title: "first" }]);
    expect(cloud.storyTitle("s1")).toBe("first");
  }, 30_000);

  it("belongs to one user: another user's is ignored", () => {
    saveEntityBaseline(STORY, "owner-1", new Map([["s1", { u: 1, h: "abc" }]]));
    expect(loadEntityBaseline(STORY, "owner-1")?.get("s1")).toEqual({ u: 1, h: "abc" });
    expect(loadEntityBaseline(STORY, "owner-2")).toBeNull();
    // ...and replaced, not merged, when another user stores theirs.
    saveEntityBaseline(STORY, "owner-2", new Map([["s2", { u: 2, h: "def" }]]), () => true);
    expect(loadEntityBaseline(STORY, "owner-1")).toBeNull();
    expect(Array.from(loadEntityBaseline(STORY, "owner-2")!.keys())).toEqual(["s2"]);
  });

  it("keeps another tab's later acknowledgement of an entity over this tab's older one", () => {
    // Tab A pushed v2; tab B only knows v1 was acknowledged.
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 2, h: "v2" }]]));
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "v1" }]]));
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")).toEqual({ u: 2, h: "v2" });
    // A later acknowledgement still replaces it.
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 3, h: "v3" }]]));
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")).toEqual({ u: 3, h: "v3" });
  });

  it("is replaced whole by a restore's record, a later acknowledgement another tab stored included", () => {
    // Another tab applied a later row for s1 than the restore's, and still
    // knew s9; the restore then wrote its own copy of s1 here.
    saveEntityBaseline(
      STORY,
      OWNER,
      new Map([
        ["s1", { u: 5, h: "theirs" }],
        ["s9", { u: 1, h: "old" }],
      ]),
      () => true
    );
    replaceEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored" }]]));
    expect(loadEntityBaseline(STORY, OWNER)).toEqual(new Map([["s1", { u: 4, h: "restored" }]]));
    replaceEntityBaseline(STORY, OWNER, new Map());
    expect(localStorage.getItem(STORY_BASELINE)).toBeNull();
  });

  it("keeps the other copies a restore's record counts as clean, as [u, h, ...was]", () => {
    replaceEntityBaseline(
      STORY,
      OWNER,
      new Map([
        ["s1", { u: 4, h: "restored", was: ["old", "older"] }],
        ["s2", { u: 4, h: "restored2" }],
      ])
    );
    expect(JSON.parse(localStorage.getItem(STORY_BASELINE) ?? "null").rows).toEqual({
      s1: [4, "restored", "old", "older"],
      s2: [4, "restored2"],
    });
    expect(loadEntityBaseline(STORY, OWNER)).toEqual(
      new Map([
        ["s1", { u: 4, h: "restored", was: ["old", "older"] }],
        ["s2", { u: 4, h: "restored2" }],
      ])
    );
  });

  it("keeps a restore's other clean copies when a tab stores the same write, and drops them with a later one", () => {
    replaceEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored", was: ["old"] }]]));
    // Another tab applied the restored row by realtime: the same write.
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored" }]]));
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")).toEqual({
      u: 4,
      h: "restored",
      was: ["old"],
    });
    // A later write replaces it, as any later acknowledgement does.
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 5, h: "edited" }]]));
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")).toEqual({ u: 5, h: "edited" });
  });

  it("drops a restore's other clean copies once a pull has read the account, and keeps another restore's later record", () => {
    replaceEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored", was: ["old"] }]]));
    // A pull read the restored row: the same write, read from the account.
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored" }]]), () => true, {
      pulled: true,
    });
    expect(JSON.parse(localStorage.getItem(STORY_BASELINE) ?? "null").rows).toEqual({
      s1: [4, "restored"],
    });
    // A restore that reached the account after that pull read it stays whole.
    replaceEntityBaseline(STORY, OWNER, new Map([["s1", { u: 6, h: "again", was: ["restored"] }]]));
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 4, h: "restored" }]]), () => true, {
      pulled: true,
    });
    expect(loadEntityBaseline(STORY, OWNER)?.get("s1")).toEqual({
      u: 6,
      h: "again",
      was: ["restored"],
    });
  });

  it("keeps another tab's entry for an entity still here, and drops it once the entity is gone", () => {
    saveEntityBaseline(STORY, OWNER, new Map([["s3", { u: 4, h: "a" }]])); // tab A's new story
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "v1" }]]), (id) => id === "s3");
    expect(loadEntityBaseline(STORY, OWNER)?.get("s3")).toEqual({ u: 4, h: "a" });
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "v1" }]]), () => false);
    expect(loadEntityBaseline(STORY, OWNER)?.has("s3")).toBe(false);
  });

  it("is removed when empty, and dropped when storage is full", () => {
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "abc" }]]));
    saveEntityBaseline(STORY, OWNER, new Map());
    expect(localStorage.getItem(STORY_BASELINE)).toBeNull();

    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "abc" }]]));
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 2, h: "def" }]]));
    } finally {
      setItem.mockRestore();
    }
    // An outdated record would be worse than none.
    expect(localStorage.getItem(STORY_BASELINE)).toBeNull();
  });

  it("stays as it was when a restore's record doesn't fit", () => {
    saveEntityBaseline(STORY, OWNER, new Map([["s1", { u: 1, h: "before" }]]));
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      replaceEntityBaseline(
        STORY,
        OWNER,
        new Map([["s1", { u: 2, h: "restored", was: ["before"] }]])
      );
    } finally {
      setItem.mockRestore();
    }
    // It still counts the copy from before the restore as clean; none would
    // count every copy here as an edit, to be sent over the restore.
    expect(loadEntityBaseline(STORY, OWNER)).toEqual(new Map([["s1", { u: 1, h: "before" }]]));
  });
});
