/**
 * The browser's storage is full, and the banner says changes are lost only
 * when the page closes or reloads. A visitor who opens another tool and comes
 * back has done neither: the tool must read what the page still holds, not
 * the older saved copy. (The same promise as the workspace's,
 * workspace-rehydrate-storage-full.test.tsx.)
 *
 * Every way a tool reads its data when it opens: usePersisted, the
 * this-device usePersistedLocal, a createPersistedStore store and one on
 * safeJSONStorage, both of which many pages rehydrate on mount.
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { collectBackup } from "@/lib/data/backup";
import { createPersistedStore } from "@/lib/stores/create-persisted-store";
import { safeJSONStorage } from "@/lib/stores/safe-storage";
import { reportStorageWriteSuccess, unsavedStorageValues } from "@/lib/stores/storage-health";
import { usePersisted, usePersistedLocal } from "@/lib/utils/use-persisted";

/** Writes under `key` fail as a full localStorage does; other keys save. */
function storageFullFor(key: string) {
  const setItem = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (k === key) throw new DOMException("full", "QuotaExceededError");
    setItem.call(this, k, v);
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const key of Array.from(unsavedStorageValues().keys())) reportStorageWriteSuccess(key);
});

describe.each([
  ["usePersisted", usePersisted],
  ["usePersistedLocal", usePersistedLocal],
])("a %s tool opened again with the storage full", (name, useValue) => {
  const key = `agile-toolkit:reopen-${name}`;
  const open = () => renderHook(() => useValue<string[]>(key, []));

  it("still holds what didn't save, and the next change and the backup keep it", () => {
    const first = open();
    act(() => first.result.current[1](["saved"]));
    const full = storageFullFor(key);
    act(() => first.result.current[1](["saved", "unsaved"]));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["saved"]);
    first.unmount(); // another tool

    const again = open();
    expect(again.result.current[0]).toEqual(["saved", "unsaved"]);
    act(() => again.result.current[1]((prev) => [...prev, "more"]));
    expect(JSON.parse(collectBackup().keys[key])).toEqual(["saved", "unsaved", "more"]);

    // Room again: everything is saved.
    full.mockRestore();
    act(() => again.result.current[1]((prev) => [...prev, "last"]));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["saved", "unsaved", "more", "last"]);
  });

  it("holds a value too big to save, and leaves the saved copy where it is", () => {
    const big = "x".repeat(5 * 1024 * 1024);
    const first = open();
    act(() => first.result.current[1](["saved"]));
    storageFullFor(key);
    act(() => first.result.current[1](["saved", big]));
    first.unmount();
    expect(open().result.current[0]).toEqual(["saved", big]);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(["saved"]);
  });
});

describe("a tool store read again with the storage full", () => {
  const stores = {
    createPersistedStore: () =>
      createPersistedStore<{ notes: string[] }>("reopen-factory", { notes: [] }),
    safeJSONStorage: () =>
      create<{ notes: string[] }>()(
        persist(() => ({ notes: [] as string[] }), {
          name: "agile-toolkit:reopen-safe",
          storage: safeJSONStorage("reopen-safe"),
          skipHydration: true,
        })
      ),
  };

  it.each(Object.entries(stores))("keeps what didn't save (%s)", async (_, make) => {
    const store = make();
    const key = store.persist.getOptions().name!;
    await store.persist.rehydrate();
    store.setState({ notes: ["saved"] });
    storageFullFor(key);
    store.setState({ notes: ["saved", "unsaved"] });

    await store.persist.rehydrate(); // the tool opens again
    expect(store.getState().notes).toEqual(["saved", "unsaved"]);
  });
});
