/**
 * The owner's RFC Tracker, 1:1 notes and the other usePersisted tools open in
 * two tabs of one browser, with cloud sync running in both.
 *
 * The hooks follow the other tabs through localStorage, so the rules the
 * createPersistedStore stores have hold here too (blob-adapter.ts,
 * `thisBrowser`; blob-rows-from-this-browser.test.ts is their test): a row
 * this browser pushed is old news to its tabs, and another device's row waits
 * while a tab has an edit still to send. Without them, following alone would
 * let a tab write an older cloud row over the edit in the shared storage, and
 * the tab that made the edit take it from there.
 *
 * Two tabs = two module instances (vi.resetModules), each with its own sync
 * engine, sharing this jsdom localStorage and one fake cloud table. `storage`
 * events and realtime rows are handed over by hand.
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import type { Dispatch, SetStateAction } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stateWrites } from "./state-writes";

const KEY = "agile-toolkit:two-tab-tool";

interface Row {
  user_id: string;
  store_key: string;
  payload: unknown;
  updated_at: string;
  client_id: string;
}

/** The account's rows, shared by every tab. */
const cloud = { rows: new Map<string, Row>(), clock: 0 };

/** The server's timestamp: later on every write. */
function stamp(): string {
  cloud.clock += 1;
  return new Date(Date.UTC(2026, 11, 16, 12) + cloud.clock * 1000).toISOString();
}

function fakeSupabase() {
  const handlers: Array<(payload: { eventType: string; new: Row; old: null }) => void> = [];
  const client = {
    from: () => {
      let key = "";
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          if (col === "store_key") key = val;
          return query;
        },
        maybeSingle: async () => ({ data: cloud.rows.get(key) ?? null, error: null }),
        ...stateWrites({
          read: (storeKey) => cloud.rows.get(storeKey),
          save: (row) => {
            const updated_at = stamp();
            cloud.rows.set(row.store_key, { ...(row as unknown as Row), updated_at });
            return updated_at;
          },
        }),
      };
      return query;
    },
    getChannels: () => [],
    removeChannel: async () => "ok",
    channel: () => {
      const ch = {
        topic: "realtime:user-sync:owner-1",
        on: (_type: string, filter: { table: string }, cb: (typeof handlers)[number]) => {
          if (filter.table === "user_state") handlers.push(cb);
          return ch;
        },
        subscribe: () => ch,
      };
      return ch;
    },
  };
  return {
    client: client as unknown as SupabaseClient,
    receive: (row: Row) => handlers.forEach((h) => h({ eventType: "UPDATE", new: row, old: null })),
  };
}

interface Tab {
  value: () => string[];
  set: Dispatch<SetStateAction<string[]>>;
  sync: (typeof import("@/lib/sync/engine"))["syncEngine"];
  receive: (row: Row) => void;
}

const tabs: Tab[] = [];
const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/** A page load with the owner signed in, then the tool opening in it. */
async function openTab(): Promise<Tab> {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { useCloudPersisted } = await import("@/lib/sync/use-cloud-persisted");
  const fake = fakeSupabase();
  await syncEngine.start(fake.client, "owner-1");
  const { result } = renderHook(() => useCloudPersisted<string[]>(KEY, []));
  await settle();
  const tab: Tab = {
    value: () => result.current[0],
    set: (next) => result.current[1](next),
    sync: syncEngine,
    receive: fake.receive,
  };
  tabs.push(tab);
  return tab;
}

/** The browser's `storage` event, when the key changed since `before`. */
function tellOtherTabs(before: string | null) {
  const now = localStorage.getItem(KEY);
  if (now === before) return;
  act(() => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: KEY,
        oldValue: before,
        newValue: now,
        storageArea: localStorage,
      })
    );
  });
}

/** An edit in `tab`, saved and announced to the other tabs. */
function add(tab: Tab, item: string) {
  const before = localStorage.getItem(KEY);
  act(() => tab.set((prev) => [...prev, item]));
  tellOtherTabs(before);
}

/** Realtime hands every open tab the row; what they write is announced. */
function everyTabReceives(row: Row) {
  const before = localStorage.getItem(KEY);
  act(() => tabs.forEach((t) => t.receive(row)));
  tellOtherTabs(before);
}

const flush = (tab: Tab) => act(() => tab.sync.flushAllNow());
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
const cloudRow = () => cloud.rows.get(KEY) as Row;
const phoneSaves = (payload: string[]): Row => {
  const row = {
    user_id: "owner-1",
    store_key: KEY,
    payload,
    updated_at: stamp(),
    client_id: "c_phone",
  };
  cloud.rows.set(KEY, row);
  return row;
};

beforeEach(() => {
  localStorage.clear();
  cloud.rows.clear();
  cloud.clock = 0;
});
afterEach(async () => {
  tabs.splice(0).forEach((t) => t.sync.stop());
  await settle();
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("a usePersisted tool open in two tabs, with cloud sync on", () => {
  it("keeps both tabs' rows, here and in the account", async () => {
    const a = await openTab();
    const b = await openTab();
    add(b, "from b");
    await flush(b);
    expect(a.value()).toEqual(["from b"]);
    add(a, "from a");
    await flush(a);
    expect(b.value()).toEqual(["from b", "from a"]);
    expect(cloudRow().payload).toEqual(["from b", "from a"]);
  });

  it("keeps a newer edit still to send when the row pushed before it comes back to both tabs", async () => {
    const a = await openTab();
    const b = await openTab();
    add(a, "one");
    await flush(a);
    const one = cloudRow();
    add(a, "two"); // its push waits for its debounce

    everyTabReceives(one);
    expect(stored()).toEqual(["one", "two"]);
    expect(a.value()).toEqual(["one", "two"]);
    expect(b.value()).toEqual(["one", "two"]);
    await flush(a);
    expect(cloudRow().payload).toEqual(["one", "two"]);
  });

  it("keeps the newer edit when a tab opens and pulls the row pushed before it", async () => {
    const a = await openTab();
    add(a, "one");
    await flush(a);
    add(a, "two");

    const before = localStorage.getItem(KEY);
    const c = await openTab();
    tellOtherTabs(before);
    expect(c.value()).toEqual(["one", "two"]);
    expect(a.value()).toEqual(["one", "two"]);
    await flush(c); // nothing of its own to send
    expect(cloudRow().payload).toEqual(["one"]);
    await flush(a);
    expect(cloudRow().payload).toEqual(["one", "two"]);
  });

  it("leaves another device's row alone while a tab has an edit still to send, then takes in both", async () => {
    const a = await openTab();
    const b = await openTab();
    add(a, "mine");
    everyTabReceives(phoneSaves(["phone"]));
    expect(a.value()).toEqual(["mine"]);
    expect(b.value()).toEqual(["mine"]);
    expect(stored()).toEqual(["mine"]);
    // The edit used to go up over the phone's, and the phone then lost it too.
    await flush(a);
    expect(cloudRow().payload).toEqual(["mine", "phone"]);
    expect(a.value()).toEqual(["mine", "phone"]);
  });

  it("sends nothing over the account's row when another tab clears this browser's data", async () => {
    const a = await openTab();
    await openTab();
    add(a, "one");
    await flush(a);
    add(a, "two");
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
    });
    expect(a.value()).toEqual([]);
    for (const t of tabs) await flush(t);
    expect(cloudRow().payload).toEqual(["one"]);
  });

  it("CONTROL: takes a row another device pushed, in both tabs, and sends nothing back", async () => {
    const a = await openTab();
    const b = await openTab();
    everyTabReceives(phoneSaves(["phone"]));
    expect(a.value()).toEqual(["phone"]);
    expect(b.value()).toEqual(["phone"]);
    expect(stored()).toEqual(["phone"]);
    for (const t of tabs) await flush(t);
    expect(cloudRow().client_id).toBe("c_phone");
  });

  it("CONTROL: opening the tool on an older saved copy takes the account's newer row", async () => {
    localStorage.setItem(KEY, JSON.stringify(["old"]));
    phoneSaves(["newer"]);
    const a = await openTab();
    expect(a.value()).toEqual(["newer"]);
    await flush(a);
    expect(cloudRow().client_id).toBe("c_phone");
  });
});
