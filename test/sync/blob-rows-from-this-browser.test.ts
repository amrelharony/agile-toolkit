/**
 * The owner's Team Mixer open in two tabs of one browser, with cloud sync
 * running in both. The tool stores follow each other's saves through
 * localStorage, so a cloud row pushed from this browser is old news here:
 * localStorage already holds it, or something newer.
 *
 * Sync client ids were per tab, so such a row reached the OTHER tab as
 * someone else's change. That tab (no edits of its own) applied it, which
 * wrote the older copy back into localStorage; the tab still holding a
 * newer, unpushed edit then took that copy and lost the edit, and its
 * pending push found nothing new to send. A tab opening in that moment did
 * the same through its first pull.
 *
 * Two tabs = two module instances (vi.resetModules), each with its own
 * sync engine and per-tab id, sharing this jsdom localStorage and one fake
 * cloud table. After a write the browser fires `storage` at the other
 * tabs; jsdom doesn't, so it is dispatched by hand. Realtime rows are
 * handed to a tab by hand too.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MIXER_INITIAL, type MixerState } from "@/lib/team-mixer/state";

const KEY = "agile-toolkit:team-mixer";
const BROWSER_ID_KEY = "agile-toolkit:sync:browser-id";

type Row = {
  user_id: string;
  store_key: string;
  payload: unknown;
  updated_at: string;
  client_id: string;
};

/** The account's user_state rows, shared by every tab. */
const cloud = { rows: new Map<string, Row>(), clock: 0 };

/** The server's timestamp: later on every write. */
function stamp(): string {
  cloud.clock += 1;
  return new Date(Date.UTC(2026, 11, 16, 12) + cloud.clock * 1000).toISOString();
}

function fakeSupabase() {
  const handlers: Array<(payload: { eventType: string; new: Row; old: null }) => void> = [];
  const selects: string[] = [];
  const client = {
    from: (table: string) => {
      expect(table).toBe("user_state");
      const filters: Record<string, string> = {};
      const query = {
        select: () => query,
        eq: (col: string, val: string) => {
          filters[col] = val;
          return query;
        },
        maybeSingle: async () => {
          selects.push(filters.store_key);
          return { data: cloud.rows.get(filters.store_key) ?? null, error: null };
        },
        upsert: (row: Row) => {
          const saved = { ...row, updated_at: stamp() };
          cloud.rows.set(row.store_key, saved);
          return {
            select: () => ({
              single: async () => ({ data: { updated_at: saved.updated_at }, error: null }),
            }),
          };
        },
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
    selects,
    receive: (row: Row) => handlers.forEach((h) => h({ eventType: "UPDATE", new: row, old: null })),
  };
}

interface Tab {
  mixer: typeof import("@/lib/team-mixer/store");
  sync: (typeof import("@/lib/sync/engine"))["syncEngine"];
  /** Realtime hands this tab a user_state row. */
  receive: (row: Row) => void;
}

const tabs: Tab[] = [];

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A tab whose sync is already running when Team Mixer's store loads, as on
 * a page load: the store registers, its first pull runs, and then (unless
 * `open: false`) the tool reads its saved copy.
 */
async function openTab({ open = true } = {}): Promise<Tab> {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const fake = fakeSupabase();
  await syncEngine.start(fake.client, "owner-1");
  const mixer = await import("@/lib/team-mixer/store");
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  await vi.waitFor(() => expect(fake.selects).toContain(KEY));
  await settle();
  if (open) await mixer.loadMixer();
  const tab = { mixer, sync: syncEngine, receive: fake.receive };
  tabs.push(tab);
  return tab;
}

/** What the browser does after a write: tell the other tabs, if it changed. */
function tellOtherTabs(oldValue: string | null) {
  const newValue = localStorage.getItem(KEY);
  if (newValue === oldValue) return;
  window.dispatchEvent(
    new StorageEvent("storage", { key: KEY, oldValue, newValue, storageArea: localStorage })
  );
}

/** An edit in `tab`, saved and announced to the other tabs. */
function edit(tab: Tab, title: string) {
  const before = localStorage.getItem(KEY);
  tab.mixer.updateMixer((s) => ({ ...s, title }));
  tellOtherTabs(before);
}

/** Realtime hands every open tab the row; they react, and their writes are announced. */
function everyTabReceives(row: Row) {
  const before = localStorage.getItem(KEY);
  tabs.forEach((t) => t.receive(row));
  tellOtherTabs(before);
}

const storedTitle = () =>
  (JSON.parse(localStorage.getItem(KEY) as string) as { state: MixerState }).state.title;
const cloudRow = () => cloud.rows.get(KEY) as Row;
const cloudTitle = () => (cloudRow().payload as MixerState).title;
const title = (tab: Tab) => tab.mixer.readMixer().title;

/** Both tabs open, and the pushes their first read caused are done. */
async function twoTabs(): Promise<[Tab, Tab]> {
  const a = await openTab();
  const b = await openTab();
  await a.sync.flushAllNow();
  await b.sync.flushAllNow();
  return [a, b];
}

beforeEach(() => {
  localStorage.clear();
  cloud.rows.clear();
  cloud.clock = 0;
});

afterEach(() => {
  tabs.splice(0).forEach((t) => t.sync.stop());
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("cloud rows this browser pushed, with the tool open in two tabs", () => {
  it("keeps a newer, unpushed edit when the row pushed before it reaches the other tab", async () => {
    const [a, b] = await twoTabs();
    edit(a, "One");
    await a.sync.flushAllNow();
    const one = cloudRow();
    expect(cloudTitle()).toBe("One");

    // Tab A edits again; the push waits for its debounce.
    edit(a, "Two");
    expect(title(b)).toBe("Two");

    // Realtime now brings the row for "One".
    everyTabReceives(one);
    expect(storedTitle()).toBe("Two");
    expect(title(a)).toBe("Two");
    expect(title(b)).toBe("Two");

    // And tab A's pending push sends it.
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Two");
  });

  it("keeps a newer, unpushed edit when a tab opens and pulls the row pushed before it", async () => {
    const a = await openTab();
    await a.sync.flushAllNow();
    edit(a, "One");
    await a.sync.flushAllNow();
    edit(a, "Two");

    // A new tab: its sync pulls the cloud row as the page loads, before
    // Team Mixer is opened there.
    const before = localStorage.getItem(KEY);
    const c = await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Two");
    expect(title(a)).toBe("Two");

    await c.mixer.loadMixer();
    expect(title(c)).toBe("Two");
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Two");
  });

  it("CONTROL: a tab that missed the other tab's save catches up when the row comes back", async () => {
    const [a, b] = await twoTabs();
    // Tab B was frozen in the background: no storage event reached it.
    a.mixer.updateMixer((s) => ({ ...s, title: "While you were away" }));
    expect(title(b)).toBe("");
    await a.sync.flushAllNow();

    everyTabReceives(cloudRow());
    expect(title(b)).toBe("While you were away");
  });

  it("CONTROL: still takes a row another device pushed, and the open tabs follow", async () => {
    const [a, b] = await twoTabs();
    const phone: Row = {
      user_id: "owner-1",
      store_key: KEY,
      payload: { ...MIXER_INITIAL, title: "From the phone" },
      updated_at: stamp(),
      client_id: "c_phone",
    };
    everyTabReceives(phone);
    expect(title(a)).toBe("From the phone");
    expect(title(b)).toBe("From the phone");
    expect(storedTitle()).toBe("From the phone");
  });

  it("CONTROL: takes a row this browser pushed once nothing is stored under the key", async () => {
    const [a, b] = await twoTabs();
    edit(a, "One");
    await a.sync.flushAllNow();
    const one = cloudRow();

    // The key goes (a restored backup that didn't have Team Mixer, say),
    // and the open tabs follow.
    const before = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    tellOtherTabs(before);
    expect(title(b)).toBe("");

    everyTabReceives(one);
    expect(title(b)).toBe("One");
    expect(storedTitle()).toBe("One");
  });

  it("sends nothing over the account's row when another tab clears this browser's data during an unsent edit", async () => {
    const [a, b] = await twoTabs();
    edit(a, "One");
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("One");

    // Tab A edits again; its push waits for the debounce.
    edit(a, "Two");
    // Tab B's Clear data: every key goes, and the open tabs follow.
    localStorage.clear();
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: null,
        oldValue: null,
        newValue: null,
        storageArea: localStorage,
      })
    );
    expect(title(a)).toBe("");
    expect(title(b)).toBe("");

    // Tab A's pending push (or the flush on its reload) sends no empty Team Mixer.
    await a.sync.flushAllNow();
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("One");
  });

  it("CONTROL: a save that didn't reach storage goes out as the tab's own, and its row doesn't undo it", async () => {
    const [a, b] = await twoTabs();
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string
    ) {
      if (k === KEY) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      setItem.call(this, k, v);
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    a.mixer.updateMixer((s) => ({ ...s, title: "Only in memory" }));
    await a.sync.flushAllNow();
    full.mockRestore();

    const row = cloudRow();
    expect(row.client_id).not.toBe(localStorage.getItem(BROWSER_ID_KEY));
    everyTabReceives(row);
    expect(title(a)).toBe("Only in memory");
    expect(title(b)).toBe("Only in memory");
  });
});
