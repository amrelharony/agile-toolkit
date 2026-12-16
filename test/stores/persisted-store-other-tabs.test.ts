/**
 * Tool stores (createPersistedStore) follow what other tabs save. Each
 * store read its key once and then saved the whole store from memory, so a
 * tab left open with an older copy put it back over another tab's save at
 * its next edit, however much later.
 *
 * The other tab is played the way a browser shows it to this one: its
 * persist middleware rewrites the whole key in the shared localStorage,
 * then this window gets a `storage` event (jsdom doesn't fire it at the
 * window that wrote, so it is dispatched by hand).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sync = vi.hoisted(() => ({
  adapters: [] as { storeKey: string; subscribe: (onChange: () => void) => () => void }[],
}));
vi.mock("@/lib/sync/register", () => ({
  registerBlobStore: (opts: (typeof sync.adapters)[number]) => sync.adapters.push(opts),
}));

import { createPersistedStore } from "@/lib/stores/create-persisted-store";

interface Notes {
  notes: string[];
  title: string;
}
const INITIAL: Notes = { notes: [], title: "" };

let n = 0;
/** A fresh tool store, read back the way its page does on mount. */
async function openStore() {
  n += 1;
  const name = `other-tabs-${n}`;
  const store = createPersistedStore<Notes>(name, INITIAL);
  await store.persist.rehydrate();
  return { store, key: `agile-toolkit:${name}` };
}

/** Another tab saves `state` under `key` (null: removes the key). */
function otherTabSaves(key: string, state: Notes | null) {
  const oldValue = localStorage.getItem(key);
  const newValue = state === null ? null : JSON.stringify({ state, version: 0 });
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  window.dispatchEvent(
    new StorageEvent("storage", { key, oldValue, newValue, storageArea: localStorage })
  );
}

const disk = (key: string) =>
  (JSON.parse(localStorage.getItem(key) as string) as { state: Notes }).state;

const data = (s: Notes) => ({ notes: s.notes, title: s.title });

beforeEach(() => {
  localStorage.clear();
  sync.adapters.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("a tool store and another tab's saves", () => {
  it("takes what another tab saved, so an edit here keeps it", async () => {
    const { store, key } = await openStore();
    store.setState({ notes: ["Mine"] });

    otherTabSaves(key, { notes: ["Mine", "Theirs"], title: "Their title" });
    expect(data(store.getState())).toEqual({ notes: ["Mine", "Theirs"], title: "Their title" });

    // Any later edit here starts from the other tab's save.
    store.setState({ title: "My title" });
    expect(disk(key)).toEqual({ notes: ["Mine", "Theirs"], title: "My title" });
  });

  it("goes back to its starting state when another tab removes the key, and leaves it removed", async () => {
    const { store, key } = await openStore();
    store.setState({ notes: ["Old"], title: "Old title" });
    expect(disk(key).notes).toEqual(["Old"]);

    otherTabSaves(key, null);
    expect(data(store.getState())).toEqual(INITIAL);
    expect(localStorage.getItem(key)).toBeNull();

    // The next edit here doesn't bring the removed notes back.
    store.setState({ title: "New" });
    expect(disk(key)).toEqual({ notes: [], title: "New" });
  });

  it("goes back to its starting state when another tab clears the storage", async () => {
    const { store, key } = await openStore();
    store.setState({ notes: ["Old"] });

    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
    expect(data(store.getState())).toEqual(INITIAL);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("treats another tab's save as no edit here: nothing written back, no cloud push", async () => {
    const { store, key } = await openStore();
    await vi.waitFor(() => expect(sync.adapters.some((a) => a.storeKey === key)).toBe(true));
    let pushes = 0;
    sync.adapters
      .find((a) => a.storeKey === key)!
      .subscribe(() => {
        pushes += 1;
      });
    const writes = vi.spyOn(Storage.prototype, "setItem");

    otherTabSaves(key, { notes: ["Theirs"], title: "" });
    expect(store.getState().notes).toEqual(["Theirs"]);
    otherTabSaves(key, null);
    // The only write is the other tab's own save (the removal isn't a write).
    expect(writes.mock.calls.filter(([k]) => k === key)).toHaveLength(1);
    expect(pushes).toBe(0);
    otherTabSaves(key, { notes: ["Theirs again"], title: "" });
    expect(store.getState().notes).toEqual(["Theirs again"]);
    expect(pushes).toBe(0);

    // An edit made here still writes and pushes.
    store.setState({ title: "Mine" });
    expect(disk(key)).toEqual({ notes: ["Theirs again"], title: "Mine" });
    expect(pushes).toBe(1);
  });

  it("listens once per store, however often the page reads it", async () => {
    const listen = vi.spyOn(window, "addEventListener");
    const { store } = await openStore();
    await store.persist.rehydrate();
    store.setState({ title: "x" });
    expect(listen.mock.calls.filter(([type]) => type === "storage")).toHaveLength(1);
  });

  it("CONTROL: ignores other keys, sessionStorage, and a store this page hasn't read", async () => {
    const { store, key } = await openStore();
    store.setState({ title: "Mine" });
    otherTabSaves("agile-toolkit:something-else", { notes: ["x"], title: "x" });
    window.dispatchEvent(
      new StorageEvent("storage", { key, newValue: null, storageArea: sessionStorage })
    );
    expect(data(store.getState())).toEqual({ notes: [], title: "Mine" });

    // Not read yet: its own first read gets the latest copy.
    n += 1;
    const unread = createPersistedStore<Notes>(`other-tabs-${n}`, INITIAL);
    const unreadKey = `agile-toolkit:other-tabs-${n}`;
    otherTabSaves(unreadKey, { notes: ["Saved"], title: "" });
    expect(unread.persist.hasHydrated()).toBe(false);
    expect(unread.getState().notes).toEqual([]);
    await unread.persist.rehydrate();
    expect(unread.getState().notes).toEqual(["Saved"]);
  });
});
