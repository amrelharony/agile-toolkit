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

/** The account's user_state rows, shared by every tab; `offline`, none can reach it. */
const cloud = { rows: new Map<string, Row>(), clock: 0, offline: false };

/** What supabase-js answers when the request never got through. */
const NO_CONNECTION = { message: "TypeError: Failed to fetch", code: "" };

/** The server's timestamp: later on every write. */
function stamp(): string {
  cloud.clock += 1;
  return new Date(Date.UTC(2026, 11, 16, 12) + cloud.clock * 1000).toISOString();
}

/** A slow network: a request's answer waits for a gate (see `gate`). */
interface Slow {
  /** A select reads the row when asked; its answer waits for this. */
  select?: Promise<void>;
  /** An upsert reaches the server, and answers, only when this resolves. */
  upsert?: Promise<void>;
  /** An upsert lands at once; its answer waits for this. */
  upsertAnswer?: Promise<void>;
}

function fakeSupabase(slow: Slow = {}) {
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
          if (cloud.offline) return { data: null, error: NO_CONNECTION };
          const row = cloud.rows.get(filters.store_key) ?? null;
          if (slow.select) await slow.select;
          return { data: row, error: null };
        },
        upsert: (row: Row) => {
          if (cloud.offline) {
            return {
              select: () => ({ single: async () => ({ data: null, error: NO_CONNECTION }) }),
            };
          }
          const land = () => {
            const saved = { ...row, updated_at: stamp() };
            cloud.rows.set(row.store_key, saved);
            return saved;
          };
          const arrives = slow.upsert;
          const answers = slow.upsertAnswer;
          const saved = arrives ? null : land();
          return {
            select: () => ({
              single: async () => {
                if (arrives) await arrives;
                if (answers) await answers;
                return { data: { updated_at: (saved ?? land()).updated_at }, error: null };
              },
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
  /** The store keys this tab has pulled, one entry per pull. */
  selects: string[];
}

const tabs: Tab[] = [];

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Every gate still shut, opened after each test. */
const gates: Array<() => void> = [];

/** A gate for a slow request: `promise` resolves on `release()`. */
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  gates.push(release);
  return { promise, release };
}

/**
 * A tab whose sync is already running when Team Mixer's store loads, as on
 * a page load: the store registers, its first pull runs, and then (unless
 * `open: false`) the tool reads its saved copy.
 */
async function openTab({ open = true, fake = fakeSupabase() } = {}): Promise<Tab> {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  await syncEngine.start(fake.client, "owner-1");
  const mixer = await import("@/lib/team-mixer/store");
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  await vi.waitFor(() => expect(fake.selects).toContain(KEY));
  await settle();
  if (open) await mixer.loadMixer();
  const tab = { mixer, sync: syncEngine, receive: fake.receive, selects: fake.selects };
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
  cloud.offline = false;
});

afterEach(async () => {
  gates.splice(0).forEach((release) => release());
  await settle();
  tabs.splice(0).forEach((t) => t.sync.stop());
  vi.useRealTimers();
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

/** Keys edited while sync was off (unsynced-blobs.ts). */
const UNSYNCED = "agile-toolkit:sync:unsynced-blobs";

/** What this browser saved under the key, as the store saves it. */
function saveHere(state: Partial<MixerState>) {
  localStorage.setItem(KEY, JSON.stringify({ state: { ...MIXER_INITIAL, ...state }, version: 0 }));
}

/** The owner saves Team Mixer on another device. */
function phoneSaves(state: Partial<MixerState>) {
  cloud.rows.set(KEY, {
    user_id: "owner-1",
    store_key: KEY,
    payload: { ...MIXER_INITIAL, ...state },
    updated_at: stamp(),
    client_id: "c_phone",
  });
}

/** The page closes: its sync stops. */
function close(tab: Tab) {
  tab.sync.stop();
  tabs.splice(tabs.indexOf(tab), 1);
}

/**
 * A page load where Team Mixer is open before sync starts (the owner check
 * still settling): the tool reads its saved copy, then sync starts and
 * makes its first pull.
 */
async function openToolThenSync(): Promise<Tab> {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const fake = fakeSupabase();
  const mixer = await import("@/lib/team-mixer/store");
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  await mixer.loadMixer();
  await syncEngine.start(fake.client, "owner-1");
  await settle();
  const tab = { mixer, sync: syncEngine, receive: fake.receive, selects: fake.selects };
  tabs.push(tab);
  return tab;
}

/**
 * A page load where Team Mixer is open while sync is off (signed out): the
 * tool reads its saved copy; `start` signs in later in the same page.
 */
async function toolOpenSyncOff() {
  vi.resetModules();
  const { syncEngine } = await import("@/lib/sync/engine");
  const { _debugListAdapters } = await import("@/lib/sync/register");
  const fake = fakeSupabase();
  const mixer = await import("@/lib/team-mixer/store");
  await vi.waitFor(() => expect(_debugListAdapters().blobs).toContain(KEY));
  await mixer.loadMixer();
  const tab = { mixer, sync: syncEngine, receive: fake.receive, selects: fake.selects };
  tabs.push(tab);
  return {
    tab,
    start: async () => {
      await syncEngine.start(fake.client, "owner-1");
      await settle();
    },
  };
}

/** Writes under `key` fail as a full localStorage does; other keys save. */
function storageFullFor(key: string) {
  const setItem = Storage.prototype.setItem;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (k === key) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    setItem.call(this, k, v);
  });
}

describe("a key recorded as edited while sync was off, with nothing stored under it", () => {
  // The record outlives the edits it describes when the key goes without it
  // (a restored backup that lacks the tool, a signed-out save that didn't
  // fit in storage), or when merely opening the tool before sync started
  // recorded it. Its push was dropped (nothing of this browser's to send)
  // and the record stayed, so every load reconciled again; once another
  // device wrote the account's row, this browser merged its starting state
  // over it, showed that, and its first edit sent it to every device.

  it("is cleared, and nothing is sent, when the account has no row", async () => {
    localStorage.setItem(UNSYNCED, JSON.stringify([KEY]));
    const a = await openTab();
    await a.sync.flushAllNow();
    expect(localStorage.getItem(UNSYNCED)).toBeNull();
    expect(cloud.rows.has(KEY)).toBe(false);
  });

  it("is cleared when the key goes while the signed-out copy waits to be sent", async () => {
    // Signed out, this browser saved Team Mixer; the account has no row.
    saveHere({ title: "Signed out" });
    localStorage.setItem(UNSYNCED, JSON.stringify([KEY]));
    const a = await openTab();
    expect(title(a)).toBe("Signed out");

    // Before the push, another tab's restore removes the key.
    const before = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    tellOtherTabs(before);
    await a.sync.flushAllNow();
    expect(cloud.rows.has(KEY)).toBe(false);
    expect(localStorage.getItem(UNSYNCED)).toBeNull();

    // The next load takes the row another device wrote since.
    close(a);
    phoneSaves({ title: "From the phone", size: 6 });
    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("From the phone");
    expect(b.mixer.readMixer().size).toBe(6);
  });

  it("leaves the next load to take the row another device wrote, and an edit there keeps it", async () => {
    localStorage.setItem(UNSYNCED, JSON.stringify([KEY]));
    const a = await openTab();
    await a.sync.flushAllNow();
    close(a);
    phoneSaves({ title: "From the phone", size: 6 });

    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("From the phone");
    expect(b.mixer.readMixer().size).toBe(6);

    b.mixer.updateMixer((s) => ({ ...s, title: "From the phone, renamed here" }));
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("From the phone, renamed here");
    expect((cloudRow().payload as MixerState).size).toBe(6);
  });

  it("opened, not edited, before sync started: a later load takes the other device's row", async () => {
    // Page load 1: the tool is open before sync starts; the account has no row.
    const a = await openToolThenSync();
    await a.sync.flushAllNow();
    close(a);
    phoneSaves({ title: "From the phone", size: 6 });

    // Page load 2.
    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("From the phone");
    expect(b.mixer.readMixer().size).toBe(6);
    b.mixer.updateMixer((s) => ({ ...s, title: "Renamed here" }));
    await b.sync.flushAllNow();
    expect((cloudRow().payload as MixerState).size).toBe(6);
  });

  it("takes the account's row as it is at its first sync, not merged under the starting state", async () => {
    localStorage.setItem(UNSYNCED, JSON.stringify([KEY]));
    phoneSaves({ title: "From the phone", size: 6, hosts: ["Ann"] });
    const phone = cloudRow();

    const a = await openTab();
    await a.sync.flushAllNow();
    expect(cloudRow()).toEqual(phone);
    expect(title(a)).toBe("From the phone");
    expect(a.mixer.readMixer().size).toBe(6);
    expect(localStorage.getItem(UNSYNCED)).toBeNull();
  });

  it("CONTROL: a signed-out edit that didn't fit in storage is merged and sent at sign-in", async () => {
    // Nothing is stored under the key here either, but the store is not in
    // step with storage (its write failed), so its copy is this browser's
    // own and goes out, merged with the account's row.
    phoneSaves({ title: "From the phone", size: 6, hosts: ["Ann"] });
    const { tab, start } = await toolOpenSyncOff();
    const full = storageFullFor(KEY);
    tab.mixer.updateMixer((s) => ({ ...s, title: "Offline, full", hosts: ["Bo"] }));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem(UNSYNCED)).toContain(KEY);

    await start();
    await tab.sync.flushAllNow();
    full.mockRestore();
    expect(cloudTitle()).toBe("Offline, full");
    expect((cloudRow().payload as MixerState).hosts).toEqual(["Bo", "Ann"]);
    expect(localStorage.getItem(UNSYNCED)).toBeNull();
  });

  it("CONTROL: a signed-out edit that didn't fit in storage is sent at sign-in when the account has no row", async () => {
    const { tab, start } = await toolOpenSyncOff();
    const full = storageFullFor(KEY);
    tab.mixer.updateMixer((s) => ({ ...s, title: "Offline, full" }));

    await start();
    await tab.sync.flushAllNow();
    full.mockRestore();
    expect(cloudTitle()).toBe("Offline, full");
    expect(localStorage.getItem(UNSYNCED)).toBeNull();
  });

  it("CONTROL: a signed-out save still stored is merged with the account's row", async () => {
    saveHere({ title: "Signed out", hosts: ["Bo"] });
    localStorage.setItem(UNSYNCED, JSON.stringify([KEY]));
    phoneSaves({ title: "From the phone", size: 6, hosts: ["Ann"] });

    const a = await openToolThenSync();
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Signed out");
    expect((cloudRow().payload as MixerState).hosts).toEqual(["Bo", "Ann"]);
    expect(localStorage.getItem(UNSYNCED)).toBeNull();
  });
});

/** The tab's push waits for its debounce: held here, it goes out only at flushAllNow. */
function holdPushes(tab: Tab) {
  vi.spyOn(tab.sync, "scheduleFlush").mockImplementation(() => {});
}

describe("another device's row, while another tab holds an edit not sent yet", () => {
  // Tab A applied the phone's row, then the owner edited; A's push waits for
  // its debounce. A tab with nothing of its own to send then applied the
  // phone's row (its first pull, a wake pull, a realtime row): that saved
  // the row over A's edit in localStorage, A took the copy, and A's push
  // found nothing new to send. The edit was gone from the page, storage and
  // the account.

  /** Tab A shows the phone's row, then the owner edits it there. */
  async function editedAfterThePhone(): Promise<Tab> {
    phoneSaves({ title: "Phone" });
    const a = await openTab({ open: false });
    holdPushes(a);
    await a.mixer.loadMixer();
    expect(title(a)).toBe("Phone");
    edit(a, "Mine");
    expect(storedTitle()).toBe("Mine");
    return a;
  }

  it("keeps the edit when a new tab pulls the phone's row before its tool opens", async () => {
    const a = await editedAfterThePhone();
    const before = localStorage.getItem(KEY);
    const b = await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");

    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");
    await b.mixer.loadMixer();
    expect(title(b)).toBe("Mine");
  });

  it("keeps the edit when a new tab with its tool open pulls the phone's row", async () => {
    const a = await editedAfterThePhone();
    const before = localStorage.getItem(KEY);
    const b = await openTab();
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");
    expect(title(b)).toBe("Mine");

    await a.sync.flushAllNow();
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");
  });

  it("keeps the edit when a tab that missed the phone's row pulls it as it wakes", async () => {
    const [a, b] = await twoTabs();
    holdPushes(a);
    phoneSaves({ title: "Phone" });
    // Realtime brings the phone's row to tab A only: tab B's connection had dropped.
    let before = localStorage.getItem(KEY);
    a.receive(cloudRow());
    tellOtherTabs(before);
    expect(title(b)).toBe("Phone");
    edit(a, "Mine");
    expect(title(b)).toBe("Mine");

    // Tab B comes to the front: its wake pull runs at once.
    before = localStorage.getItem(KEY);
    const pulls = b.selects.length;
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(b.selects.length).toBe(pulls + 1));
    await settle();
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");
    expect(title(b)).toBe("Mine");

    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");
  });

  it("keeps the edit when tab A's push lands while a new tab's first pull is out", async () => {
    const a = await editedAfterThePhone();
    // A new tab's first pull reads the phone's row, but the page, busy
    // loading, handles the answer late.
    const answer = gate();
    const b = await openTab({ open: false, fake: fakeSupabase({ select: answer.promise }) });
    // Meanwhile tab A's push lands.
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");

    let before = localStorage.getItem(KEY);
    answer.release();
    await settle();
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");

    // Tab A's row reaches both tabs; then the page is reloaded.
    before = localStorage.getItem(KEY);
    everyTabReceives(cloudRow());
    tellOtherTabs(before);
    await b.mixer.loadMixer();
    expect(title(b)).toBe("Mine");
    expect(title(await openTab())).toBe("Mine");
  });

  it("keeps the edit while tab A's push is slow to land, long after the edit", async () => {
    const slow: Slow = {};
    const a = await openTab({ fake: fakeSupabase(slow) });
    const b = await openTab();
    await a.sync.flushAllNow();
    await b.sync.flushAllNow();
    phoneSaves({ title: "Phone" });
    // Realtime brings the phone's row to tab A only: tab B's connection had dropped.
    let before = localStorage.getItem(KEY);
    a.receive(cloudRow());
    tellOtherTabs(before);
    expect(title(b)).toBe("Phone");

    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    edit(a, "Mine");
    // Tab A's push goes out on a slow network, and is still on its way
    // past the time a stamp counts.
    const lands = gate();
    slow.upsert = lands.promise;
    const pushing = a.sync.flushAllNow();
    const { PENDING_FOR_MS } = await import("@/lib/sync/pending-blobs");
    const now = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => now() + PENDING_FOR_MS + 1_000);
    vi.advanceTimersByTime(PENDING_FOR_MS);

    // Tab B comes to the front: its wake pull reads the phone's row.
    before = localStorage.getItem(KEY);
    const pulls = b.selects.length;
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(b.selects.length).toBe(pulls + 1));
    await settle();
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");
    expect(title(b)).toBe("Mine");

    lands.release();
    await pushing;
    expect(cloudTitle()).toBe("Mine");
  });

  it("takes the phone's next row once tab A, closed as its push went out, is gone", async () => {
    phoneSaves({ title: "Phone" });
    const answer = gate();
    const a = await openTab({ open: false, fake: fakeSupabase({ upsertAnswer: answer.promise }) });
    holdPushes(a);
    await a.mixer.loadMixer();
    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("Phone");
    edit(a, "Mine");

    // Tab A closes: the flush as it unloads sends its push, which lands, but
    // the page is gone before the answer comes.
    void a.sync.flushAllNow();
    await settle();
    expect(cloudTitle()).toBe("Mine");
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));

    // The phone saves a moment later; realtime brings its row to tab B.
    phoneSaves({ title: "Phone later" });
    const before = localStorage.getItem(KEY);
    b.receive(cloudRow());
    tellOtherTabs(before);
    expect(title(b)).toBe("Phone later");
    expect(storedTitle()).toBe("Phone later");
  });

  it("keeps the edit when tab A comes back from the back/forward cache with its push still out", async () => {
    const slow: Slow = {};
    const a = await openTab({ fake: fakeSupabase(slow) });
    const b = await openTab();
    await a.sync.flushAllNow();
    await b.sync.flushAllNow();
    phoneSaves({ title: "Phone" });
    // Realtime brings the phone's row to tab A only: tab B's connection had dropped.
    let before = localStorage.getItem(KEY);
    a.receive(cloudRow());
    tellOtherTabs(before);
    edit(a, "Mine");
    const lands = gate();
    slow.upsert = lands.promise;
    const pushing = a.sync.flushAllNow();

    // Tab A goes into the back/forward cache, and comes back.
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));

    // Tab B comes to the front: its wake pull reads the phone's row.
    before = localStorage.getItem(KEY);
    const pulls = b.selects.length;
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(b.selects.length).toBe(pulls + 1));
    await settle();
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(b)).toBe("Mine");

    lands.release();
    await pushing;
    expect(cloudTitle()).toBe("Mine");
  });

  it("CONTROL: keeps the edit when tab A's push waits on its own debounce (not held by the test)", async () => {
    phoneSaves({ title: "Phone" });
    const a = await openTab();
    expect(title(a)).toBe("Phone");
    edit(a, "Mine");
    const before = localStorage.getItem(KEY);
    await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Mine");
    expect(title(a)).toBe("Mine");

    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");
  });

  it("CONTROL: with nothing left to send in tab A, a new tab takes the phone's newer row and A follows", async () => {
    const a = await editedAfterThePhone();
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Mine");
    phoneSaves({ title: "Phone again" });

    const before = localStorage.getItem(KEY);
    await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Phone again");
    expect(title(a)).toBe("Phone again");
  });

  it("CONTROL: a tab gone before its push went out holds the key only for a while", async () => {
    const a = await editedAfterThePhone();
    // Long after tab A's last stamp (gone without a pagehide: it crashed, say).
    const { PENDING_FOR_MS } = await import("@/lib/sync/pending-blobs");
    const now = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => now() + PENDING_FOR_MS);

    const before = localStorage.getItem(KEY);
    await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Phone");
    expect(title(a)).toBe("Phone");
  });

  it("CONTROL: a tab whose push isn't under way isn't stamped again, and holds the key only for a while", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    // Tab A's push waits on nothing the engine runs, as when its sync is
    // stopped or paused.
    const a = await editedAfterThePhone();
    const { PENDING_FOR_MS } = await import("@/lib/sync/pending-blobs");
    const now = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => now() + PENDING_FOR_MS);
    vi.advanceTimersByTime(PENDING_FOR_MS);

    const before = localStorage.getItem(KEY);
    await openTab({ open: false });
    tellOtherTabs(before);
    expect(storedTitle()).toBe("Phone");
    expect(title(a)).toBe("Phone");
  });
});

describe("an edit made with no connection, and the page closed before it got through", () => {
  // Only the page knew the edit was still to send. The next load kept it here
  // without sending it, so the other devices never had it; and when one of
  // them had saved the tool since, its row went over the edit.

  const hosts = () =>
    (JSON.parse(localStorage.getItem(KEY) as string) as { state: MixerState }).state.hosts;
  const cloudHosts = () => (cloudRow().payload as MixerState).hosts;
  const setHosts = (tab: Tab, next: string[]) => {
    const before = localStorage.getItem(KEY);
    tab.mixer.updateMixer((s) => ({ ...s, hosts: next }));
    tellOtherTabs(before);
  };

  /** Team Mixer open and in step with the account, then the connection goes. */
  async function thenOffline(): Promise<Tab> {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = await openTab();
    a.mixer.updateMixer((s) => ({ ...s, title: "One", hosts: ["Ann", "Bo"] }));
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("One");
    cloud.offline = true;
    return a;
  }

  /** The page's push fails, and it closes. */
  async function closedOffline(tab: Tab) {
    await tab.sync.flushAllNow();
    close(tab);
    await settle();
    window.dispatchEvent(new Event("pagehide"));
    cloud.offline = false;
  }

  it("goes up at the next load", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    await closedOffline(a);
    expect(cloudTitle()).toBe("One");

    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("Two");
    expect(cloudTitle()).toBe("Two");
  });

  it("is still here when another device saved the tool meanwhile, next to what it saved", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    phoneSaves({ title: "One", hosts: ["Ann", "Bo", "Cy"] });
    await closedOffline(a);

    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("Two");
    expect(cloudTitle()).toBe("Two");
    expect(hosts()).toEqual(["Ann", "Bo", "Cy"]);
    expect(cloudHosts()).toEqual(["Ann", "Bo", "Cy"]);

    // Sent: later loads take the phone's row as usual.
    close(b);
    phoneSaves({ title: "From the phone" });
    const c = await openTab();
    await c.sync.flushAllNow();
    expect(title(c)).toBe("From the phone");
    expect(cloudTitle()).toBe("From the phone");
  });

  it("goes up at the next load when the account has no row for the tool", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = await openTab();
    cloud.offline = true;
    edit(a, "First");
    await closedOffline(a);

    const b = await openTab();
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("First");
  });

  it("waits for a load that reaches the account", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    await closedOffline(a);
    phoneSaves({ title: "One", hosts: ["Ann", "Bo", "Cy"] });

    // Loaded again with still no connection; then it's back, and the phone's
    // row comes by realtime before the next pull.
    cloud.offline = true;
    const b = await openTab();
    cloud.offline = false;
    b.receive(cloudRow());
    expect(title(b)).toBe("Two");
    window.dispatchEvent(new Event("focus"));
    await settle();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("Two");
    expect(cloudTitle()).toBe("Two");
    expect(cloudHosts()).toEqual(["Ann", "Bo", "Cy"]);
  });

  it("a name taken off stays off", async () => {
    const a = await thenOffline();
    setHosts(a, ["Ann"]);
    await closedOffline(a);

    const b = await openTab();
    await b.sync.flushAllNow();
    expect(b.mixer.readMixer().hosts).toEqual(["Ann"]);
    expect(cloudHosts()).toEqual(["Ann"]);
  });

  it("CONTROL: a name taken off stays off with a second tab open as the connection returns", async () => {
    const a = await thenOffline();
    cloud.offline = false;
    const b = await openTab();
    cloud.offline = true;
    setHosts(a, ["Ann"]);
    await a.sync.flushAllNow();
    expect(b.mixer.readMixer().hosts).toEqual(["Ann"]);

    // Tab B looks at the account before tab A tries again.
    cloud.offline = false;
    window.dispatchEvent(new Event("focus"));
    await settle();
    await b.sync.flushAllNow();
    await a.sync.flushAllNow();
    expect(a.mixer.readMixer().hosts).toEqual(["Ann"]);
    expect(b.mixer.readMixer().hosts).toEqual(["Ann"]);
    expect(cloudHosts()).toEqual(["Ann"]);
  });

  it("is merged too when the tool is edited again before the account was reached", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    await closedOffline(a);
    phoneSaves({ title: "One", hosts: ["Ann", "Bo", "Cy"] });

    // Loaded with still no connection, and edited there: the push then runs
    // before any pull has seen the phone's row.
    cloud.offline = true;
    const b = await openTab();
    edit(b, "Three");
    await b.sync.flushAllNow();
    cloud.offline = false;
    await b.sync.flushAllNow();
    expect(title(b)).toBe("Three");
    expect(hosts()).toEqual(["Ann", "Bo", "Cy"]);
    expect(cloudTitle()).toBe("Three");
    expect(cloudHosts()).toEqual(["Ann", "Bo", "Cy"]);
  });

  it("is merged too when the tool is edited while the first pull is out", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    await closedOffline(a);
    phoneSaves({ title: "One", hosts: ["Ann", "Bo", "Cy"] });

    const slow = gate();
    const b = await openTab({ fake: fakeSupabase({ select: slow.promise }) });
    edit(b, "Three");
    slow.release();
    await settle();
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("Three");
    expect(cloudHosts()).toEqual(["Ann", "Bo", "Cy"]);
  });

  it("CONTROL: edited again over this browser's own last copy, a name taken off stays off", async () => {
    const a = await thenOffline();
    setHosts(a, ["Ann"]);
    await closedOffline(a);

    cloud.offline = true;
    const b = await openTab();
    edit(b, "Three");
    await b.sync.flushAllNow();
    cloud.offline = false;
    await b.sync.flushAllNow();
    expect(cloudTitle()).toBe("Three");
    expect(cloudHosts()).toEqual(["Ann"]);
  });

  it("goes up as the connection returns to a page loaded without one, with no row in the account", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = await openTab();
    cloud.offline = true;
    edit(a, "First");
    await closedOffline(a);

    cloud.offline = true;
    await openTab();
    cloud.offline = false;
    // Back to the page: it looks at the account again, and nothing is edited.
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(cloud.rows.has(KEY)).toBe(true), { timeout: 3000 });
    expect(cloudTitle()).toBe("First");
  });

  it("so does an edit made while sync was off", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = await openTab();
    a.sync.stop();
    edit(a, "Signed out");
    close(a);

    cloud.offline = true;
    await openTab();
    cloud.offline = false;
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(cloud.rows.has(KEY)).toBe(true), { timeout: 3000 });
    expect(cloudTitle()).toBe("Signed out");
  });

  it("CONTROL: one that gets through on a later try leaves nothing to merge", async () => {
    const a = await thenOffline();
    edit(a, "Two");
    await a.sync.flushAllNow();
    cloud.offline = false;
    await a.sync.flushAllNow();
    expect(cloudTitle()).toBe("Two");
    close(a);

    phoneSaves({ title: "From the phone", hosts: [] });
    const b = await openTab();
    await b.sync.flushAllNow();
    expect(title(b)).toBe("From the phone");
    expect(b.mixer.readMixer().hosts).toEqual([]);
  });
});
