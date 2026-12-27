/**
 * An edit made while a blob store's pull or push is in flight is kept and
 * reaches the cloud.
 *
 * Before: the pull checked `dirty` only before its request, so the response
 * overwrote an edit made meanwhile (and applyRemote's `dirty = false`
 * dropped it from sync); the push cleared `dirty` on its acknowledgement
 * even when the store had changed since its snapshot, so the newer edit
 * counted as saved, was never sent, and the next reload pulled the older
 * cloud row over it. A revision counter bumped by markDirty now tells a
 * response whether the store changed while it waited.
 *
 * Real paths: createPersistedStore (-> registerBlobStore), the workspace
 * scalars blob (setTeamName), and useCloudPersisted (usePersisted), driven
 * by the real syncEngine: start() (initial pull), the window `focus` wake
 * handler, register() on a lazy mount, and the real 1 s push debounce. Only
 * Supabase is a double: reads snapshot the row at request time, writes
 * commit at request time, and a per-key gate holds one RESPONSE open.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act, cleanup, fireEvent, screen } from "@testing-library/react";
import { useEffect } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { UNSYNCED_BLOBS_KEY } from "@/lib/sync/unsynced-blobs";

const OWNER = "owner-1";
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Longer than the 1000 ms default push debounce. */
const DEBOUNCE = 1250;

type Row = { payload: unknown; updated_at: string; client_id: string };

interface Gate {
  arrived: boolean;
  release: () => void;
  released: Promise<void>;
}
function makeGate(): Gate {
  let release!: () => void;
  const released = new Promise<void>((r) => {
    release = r;
  });
  return { arrived: false, release, released };
}

function makeCloud() {
  const rows = new Map<string, Row>();
  const sent: Array<{ key: string; payload: unknown }> = [];
  const pullGates = new Map<string, Gate>();
  const pushGates = new Map<string, Gate>();
  const failingPushes = new Set<string>();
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
  const from = () => {
    const filters: Record<string, unknown> = {};
    let upsertRow: Record<string, unknown> | null = null;
    const q: Record<string, unknown> = {};
    Object.assign(q, {
      select: () => q,
      eq: (col: string, val: unknown) => {
        filters[col] = val;
        return q;
      },
      order: () => q,
      limit: () => q,
      gt: () => q,
      upsert: (row: Record<string, unknown>) => {
        upsertRow = row;
        return q;
      },
      // user_state read (blob pull / reconcile)
      maybeSingle: () => {
        const key = filters.store_key as string;
        const row = rows.get(key);
        const result = { data: row ? clone(row) : null, error: null };
        const gate = pullGates.get(key);
        if (gate) {
          pullGates.delete(key);
          gate.arrived = true;
          return gate.released.then(() => result);
        }
        return Promise.resolve(result);
      },
      // user_state upsert(...).select("updated_at").single() (blob push)
      single: () => {
        const r = upsertRow!;
        const key = r.store_key as string;
        const gate = pushGates.get(key);
        if (gate) pushGates.delete(key);
        let result: { data: { updated_at: string } | null; error: { message: string } | null };
        if (failingPushes.has(key)) {
          result = { data: null, error: { message: "Failed to fetch" } };
        } else {
          const updated_at = stamp();
          rows.set(key, {
            payload: clone(r.payload),
            updated_at,
            client_id: r.client_id as string,
          });
          sent.push({ key, payload: clone(r.payload) });
          result = { data: { updated_at }, error: null };
        }
        if (gate) {
          gate.arrived = true;
          return gate.released.then(() => result);
        }
        return Promise.resolve(result);
      },
      // user_entities queries are awaited directly: no rows.
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(res, rej),
    });
    return q;
  };
  const client = {
    from,
    channel: () => channel,
    getChannels: () => [],
    removeChannel: async () => "ok",
  } as unknown as SupabaseClient;
  /** Seed the row, or a peer's write this tab's realtime feed missed. */
  const put = (key: string, payload: unknown) =>
    rows.set(key, { payload: clone(payload), updated_at: stamp(), client_id: "peer" });
  const holdPull = (key: string) => {
    const g = makeGate();
    pullGates.set(key, g);
    return g;
  };
  const holdPush = (key: string) => {
    const g = makeGate();
    pushGates.set(key, g);
    return g;
  };
  const sentFor = (key: string, field?: string) =>
    sent
      .filter((s) => s.key === key)
      .map((s) => (field ? (s.payload as Record<string, unknown>)[field] : s.payload));
  const cloudValue = (key: string, field?: string) => {
    const p = rows.get(key)?.payload;
    return field ? (p as Record<string, unknown>)[field] : p;
  };
  return { client, put, holdPull, holdPush, failingPushes, sentFor, cloudValue };
}

/** Fresh module graph = a fresh page load (engine, registry, adapters). */
async function loadPage() {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { createPersistedStore } = await import("@/lib/stores/create-persisted-store");
  const { useCloudPersisted } = await import("@/lib/sync/use-cloud-persisted");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const page = { syncEngine, createPersistedStore, useCloudPersisted, _debugListAdapters };
  pages.push(page);
  return page;
}
type Page = Awaited<ReturnType<typeof loadPage>>;
/** Every page loaded in a test, to stop its engine afterwards. */
let pages: Array<{ syncEngine: { stop(): void } }> = [];

async function makeTitleStore(page: Page, name: string, rehydrate = false) {
  const store = page.createPersistedStore(name, { title: "A" });
  // A page load: rehydrated from localStorage before the sync registration's
  // dynamic import resolves, so hydration marks nothing dirty.
  if (rehydrate) void store.persist.rehydrate();
  await vi.waitFor(() =>
    expect(page._debugListAdapters().blobs).toContain(`agile-toolkit:${name}`)
  );
  return store;
}

function pending(page: Page, key: string): boolean {
  const adapters = (
    page.syncEngine as unknown as { adapters: Map<string, { hasPendingWrites(): boolean }> }
  ).adapters;
  return adapters.get(`blob:${key}`)!.hasPendingWrites();
}

/** A tool component using the page's useCloudPersisted (usePersisted). */
function makeTool(page: Page, key: string) {
  const handle: { value: string | null; set: ((v: string) => void) | null } = {
    value: null,
    set: null,
  };
  function Tool() {
    const [value, set] = page.useCloudPersisted<string>(key, "default");
    useEffect(() => {
      handle.value = value;
      handle.set = set;
    });
    return null;
  }
  return { Tool, handle };
}

let seq = 0;
const freshName = () => `in-flight-${++seq}-${Date.now()}`;

beforeEach(() => {
  localStorage.clear();
  pages = [];
});

afterEach(() => {
  cleanup();
  pages.forEach((p) => p.syncEngine.stop());
});

describe("an edit made while a blob pull is in flight", () => {
  it("control: an edit made before a focus pull starts is kept and pushed", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    cloud.put(key, { title: "peer" });
    store.setState({ title: "B" });
    window.dispatchEvent(new Event("focus"));
    await sleep(30);
    expect(store.getState().title).toBe("B");
    await sleep(DEBOUNCE);
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
  }, 20_000);

  it("survives a focus pull's response and is pushed", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    cloud.put(key, { title: "peer" }); // missed over realtime while hidden
    const gate = cloud.holdPull(key);
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(gate.arrived).toBe(true));
    store.setState({ title: "B" }); // edited while the read is in flight
    gate.release();
    await sleep(30);
    expect(store.getState().title).toBe("B");
    expect(pending(page, key)).toBe(true);
    await sleep(DEBOUNCE); // B's own debounce
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
    expect(cloud.cloudValue(key, "title")).toBe("B");
  }, 20_000);

  it("survives the initial pull on sign-in, with nothing changed in the cloud", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" }); // the same as local
    const store = await makeTitleStore(page, name);
    const gate = cloud.holdPull(key);
    const started = page.syncEngine.start(cloud.client, OWNER);
    await vi.waitFor(() => expect(gate.arrived).toBe(true));
    store.setState({ title: "B" });
    gate.release();
    await started;
    expect(store.getState().title).toBe("B");
    await sleep(DEBOUNCE); // the flush start() schedules for held edits
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
  }, 20_000);

  it("survives a usePersisted tool's first pull when it mounts", async () => {
    const cloud = makeCloud();
    const key = `agile-toolkit:${freshName()}`;
    cloud.put(key, "A"); // the same as local
    localStorage.setItem(key, JSON.stringify("A"));
    const page = await loadPage();
    await page.syncEngine.start(cloud.client, OWNER); // already running
    const gate = cloud.holdPull(key);
    const { Tool, handle } = makeTool(page, key);
    render(<Tool />); // mounts -> registerBlobStore -> register() -> pull
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    act(() => handle.set!("B")); // edited as the tool opens
    await act(async () => {
      gate.release();
      await sleep(30);
    });
    expect(handle.value).toBe("B");
    await act(async () => {
      await sleep(DEBOUNCE);
    });
    expect(cloud.sentFor(key)).toEqual(["B"]);
  }, 20_000);
});

describe("an edit made while a blob push is in flight", () => {
  it("control: an edit made after the push response is pushed by its own debounce", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    store.setState({ title: "A2" });
    await page.syncEngine.flushAllNow();
    store.setState({ title: "B" });
    await sleep(DEBOUNCE);
    expect(cloud.sentFor(key, "title")).toEqual(["A2", "B"]);
  }, 20_000);

  it("stays pending after a quick acknowledgement, is pushed, and a reload keeps it", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    const gate = cloud.holdPush(key);
    store.setState({ title: "A2" });
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    store.setState({ title: "B" }); // lands while the upsert's response is pending
    gate.release(); // well before B's own 1 s debounce
    await sleep(30);
    expect(pending(page, key)).toBe(true);
    await sleep(DEBOUNCE); // B's own debounce fires
    expect(cloud.sentFor(key, "title")).toEqual(["A2", "B"]);
    expect(pending(page, key)).toBe(false);

    // Reload: a fresh module graph, the store rehydrated from localStorage.
    page.syncEngine.stop();
    const page2 = await loadPage();
    const store2 = await makeTitleStore(page2, name, true);
    await page2.syncEngine.start(cloud.client, OWNER);
    expect(store2.getState().title).toBe("B");
  }, 25_000);

  it("is pushed when its debounce fires before a slow acknowledgement", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    const gate = cloud.holdPush(key);
    store.setState({ title: "A2" });
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    store.setState({ title: "B" });
    await sleep(DEBOUNCE); // B's timer fires while the A2 push is still open
    gate.release();
    await sleep(DEBOUNCE); // the follow-up flush pendingFlushAfter schedules
    expect(cloud.sentFor(key, "title")).toEqual(["A2", "B"]);
    expect(pending(page, key)).toBe(false);
  }, 25_000);

  it("reaches the cloud for the workspace team name", async () => {
    const cloud = makeCloud();
    vi.resetModules();
    const { syncEngine } = await import("@/lib/sync/engine");
    const { _debugListAdapters } = await import("@/lib/sync/register");
    const { useWorkspaceStore } = await import("@/lib/stores/workspace-store");
    pages.push({ syncEngine } as unknown as Page);
    const key = "agile-toolkit:workspace:scalars";
    cloud.put(key, { teamName: "A", maturityLevel: null });
    await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(key));
    await syncEngine.start(cloud.client, OWNER);
    expect(useWorkspaceStore.getState().teamName).toBe("A");

    const gate = cloud.holdPush(key);
    useWorkspaceStore.getState().setTeamName("A2");
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    useWorkspaceStore.getState().setTeamName("B");
    gate.release();
    await sleep(DEBOUNCE);
    expect(useWorkspaceStore.getState().teamName).toBe("B");
    expect(cloud.sentFor(key, "teamName")).toEqual(["A2", "B"]);
    expect(cloud.cloudValue(key, "teamName")).toBe("B");
  }, 25_000);

  it("reaches the cloud for a usePersisted tool, and a reload keeps it", async () => {
    const cloud = makeCloud();
    const key = `agile-toolkit:${freshName()}`;
    cloud.put(key, "A");
    localStorage.setItem(key, JSON.stringify("A"));
    const page = await loadPage();
    const { Tool, handle } = makeTool(page, key);
    render(<Tool />);
    await vi.waitFor(() => expect(page._debugListAdapters().blobs).toContain(key));
    await act(async () => {
      await page.syncEngine.start(cloud.client, OWNER);
    });

    const gate = cloud.holdPush(key);
    act(() => handle.set!("A2"));
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    act(() => handle.set!("B"));
    await act(async () => {
      gate.release();
      await sleep(DEBOUNCE);
    });
    expect(cloud.sentFor(key)).toEqual(["A2", "B"]);

    // Reload. The hook's hydration marks nothing dirty (BUG-S24), so the
    // initial pull would have applied a cloud row that never got B.
    cleanup();
    page.syncEngine.stop();
    const page2 = await loadPage();
    const t2 = makeTool(page2, key);
    render(<t2.Tool />);
    await vi.waitFor(() => expect(page2._debugListAdapters().blobs).toContain(key));
    await act(async () => {
      await page2.syncEngine.start(cloud.client, OWNER);
      await sleep(30);
    });
    expect(t2.handle.value).toBe("B");
  }, 30_000);

  it("control: a failed push stays pending and its retry sends the newest value", async () => {
    const cloud = makeCloud();
    const page = await loadPage();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "A" });
    const store = await makeTitleStore(page, name);
    await page.syncEngine.start(cloud.client, OWNER);

    cloud.failingPushes.add(key); // offline
    const gate = cloud.holdPush(key);
    store.setState({ title: "A2" });
    const failing = page.syncEngine.flushAllNow();
    await vi.waitFor(() => expect(gate.arrived).toBe(true));
    store.setState({ title: "B" }); // lands while the failing push waits
    gate.release();
    await failing;
    expect(pending(page, key)).toBe(true);
    expect(cloud.sentFor(key)).toEqual([]);

    cloud.failingPushes.delete(key); // back online: the retry
    await page.syncEngine.flushAllNow();
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
    expect(pending(page, key)).toBe(false);
  }, 20_000);
});

/**
 * Loading this browser's saved copy into a tool store (the persist
 * rehydrate a tool page runs on mount) is not an edit. Counted as one, the
 * in-flight guard above kept the old saved copy when it loaded during the
 * store's first pull and pushed it over another device's newer cloud row;
 * before sign-in it marked the store as edited while sync was off, so the
 * first sync merged the old copy over the cloud row, local winning.
 */
describe("a tool store loading this browser's saved copy", () => {
  const saveCopy = (key: string, title: string) =>
    localStorage.setItem(key, JSON.stringify({ state: { title }, version: 0 }));

  it("takes the cloud row when the copy loads during the store's first pull, and uploads nothing", async () => {
    const cloud = makeCloud();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "peer" }); // another device's later edit
    saveCopy(key, "stale");
    const page = await loadPage();
    await page.syncEngine.start(cloud.client, OWNER); // signed in already

    // The tool page opens: its store registers and register() pulls...
    const gate = cloud.holdPull(key);
    const store = page.createPersistedStore(name, { title: "A" });
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    // ...while its mount effect loads the saved copy.
    void store.persist.rehydrate();
    expect(store.getState().title).toBe("stale");
    gate.release();
    await sleep(30);
    expect(store.getState().title).toBe("peer");
    expect(pending(page, key)).toBe(false);

    await sleep(DEBOUNCE);
    expect(cloud.sentFor(key)).toEqual([]);
    expect(cloud.cloudValue(key, "title")).toBe("peer");
  }, 20_000);

  it("takes the cloud's newer row on sign-in when the copy loaded before it, and uploads nothing", async () => {
    const cloud = makeCloud();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "peer" });
    saveCopy(key, "stale");
    const page = await loadPage();
    const store = await makeTitleStore(page, name);
    // A page load: the tool's mount effect runs before sign-in finishes.
    void store.persist.rehydrate();
    expect(store.getState().title).toBe("stale");
    expect(localStorage.getItem(UNSYNCED_BLOBS_KEY)).toBeNull();

    await page.syncEngine.start(cloud.client, OWNER);
    await page.syncEngine.flushAllNow();
    expect(store.getState().title).toBe("peer");
    expect(cloud.sentFor(key)).toEqual([]);
    expect(cloud.cloudValue(key, "title")).toBe("peer");
  }, 20_000);

  it("control: an edit made after the copy loads, before sign-in, is still merged and sent", async () => {
    const cloud = makeCloud();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "peer" });
    saveCopy(key, "stale");
    const page = await loadPage();
    const store = await makeTitleStore(page, name);
    void store.persist.rehydrate();
    store.setState({ title: "B" }); // edited while sync is off
    expect(localStorage.getItem(UNSYNCED_BLOBS_KEY)).toContain(key);

    await page.syncEngine.start(cloud.client, OWNER);
    await page.syncEngine.flushAllNow();
    expect(store.getState().title).toBe("B");
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
  }, 20_000);

  it("still keeps and sends an edit made after the copy loads during the first pull", async () => {
    const cloud = makeCloud();
    const name = freshName();
    const key = `agile-toolkit:${name}`;
    cloud.put(key, { title: "peer" });
    saveCopy(key, "stale");
    const page = await loadPage();
    await page.syncEngine.start(cloud.client, OWNER);

    const gate = cloud.holdPull(key);
    const store = page.createPersistedStore(name, { title: "A" });
    await vi.waitFor(() => expect(gate.arrived).toBe(true), { timeout: 3000 });
    void store.persist.rehydrate();
    store.setState({ title: "B" }); // edited as the tool opens
    gate.release();
    await sleep(30);
    expect(store.getState().title).toBe("B");

    await sleep(DEBOUNCE);
    expect(cloud.sentFor(key, "title")).toEqual(["B"]);
  }, 20_000);
});

describe("words still being typed as the page closes", () => {
  it("go up with its last push, so the next load doesn't put the older row over them", async () => {
    const cloud = makeCloud();
    const key = `agile-toolkit:${freshName()}`;
    cloud.put(key, "A");
    localStorage.setItem(key, JSON.stringify("A"));
    /** The page, its sync running and its first pull answered. */
    const open = async () => {
      const page = await loadPage();
      const { useSaveTypingOnLeave } = await import("@/hooks/use-save-typing-on-leave");
      const { BlurTextarea } = await import("@/components/shared/blur-fields");
      await page.syncEngine.start(cloud.client, OWNER);
      function Tool() {
        useSaveTypingOnLeave();
        const [value, set] = page.useCloudPersisted<string>(key, "");
        return <BlurTextarea value={value} onCommit={set} aria-label="Decision" />;
      }
      render(<Tool />);
      await vi.waitFor(() => expect(page._debugListAdapters().blobs).toContain(key));
      await act(() => sleep(30));
      return page;
    };

    const page = await open();
    const box = screen.getByLabelText("Decision");
    act(() => box.focus());
    fireEvent.input(box, { target: { value: "We will use SSE" } });
    // A page closes in this order, and nothing waiting on a timer runs after.
    await act(async () => void window.dispatchEvent(new Event("beforeunload")));
    act(() => void window.dispatchEvent(new Event("pagehide")));
    expect(cloud.sentFor(key)).toEqual(["We will use SSE"]);
    page.syncEngine.stop();
    cleanup();

    await open();
    expect(screen.getByLabelText("Decision")).toHaveValue("We will use SSE");
  }, 20_000);
});
