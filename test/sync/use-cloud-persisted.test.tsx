/**
 * usePersisted (useCloudPersisted): what one hook saves, and what it does
 * when another tab of the browser saves under the same key.
 *
 * Reading the saved value back is not an edit (BUG-S24): a mount that counted
 * as one pushed this browser's older copy over the account's newer row. But
 * only the first look at that value is excused. An edit that comes back to
 * it later (an Undo) is an edit like any other.
 *
 * The other tab is played as in test/stores/persisted-store-other-tabs: it
 * writes the shared localStorage, then this window gets the `storage` event
 * the browser would send it. With cloud sync running in both tabs, see
 * persisted-hook-two-tabs-cloud.test.tsx.
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Adapter {
  storeKey: string;
  getSnapshot: () => unknown;
  setSnapshot: (next: unknown) => void;
  subscribe: (onChange: () => void) => () => void;
}
const sync = vi.hoisted(() => ({ dirty: [] as string[], adapters: new Map<string, Adapter>() }));
vi.mock("@/lib/sync/register", () => ({
  registerBlobStore: (o: Adapter) => {
    sync.adapters.set(o.storeKey, o);
    o.subscribe(() => sync.dirty.push(o.storeKey));
  },
}));

import { reportStorageWriteSuccess, unsavedStorageValues } from "@/lib/stores/storage-health";
import {
  resetCloudPersistedRegistry,
  setCloudPersistedValue,
  useCloudPersisted,
} from "@/lib/sync/use-cloud-persisted";

let n = 0;
/** Its own key per test: the hook keeps what it knows of a key for the page's life. */
const freshKey = () => `agile-toolkit:hook-test-${++n}`;
const saved = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
const open = (key: string, initial: string[] = []) =>
  renderHook(() => useCloudPersisted<string[]>(key, initial));

/** Another tab saves `value` under `key` (undefined: removes it), and this tab hears of it. */
function otherTabSaves(key: string, value: unknown) {
  const newValue = value === undefined ? null : JSON.stringify(value);
  if (newValue === null) localStorage.removeItem(key);
  else localStorage.setItem(key, newValue);
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key, newValue, storageArea: localStorage }));
  });
}

beforeEach(() => {
  localStorage.clear();
  sync.dirty.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const key of Array.from(unsavedStorageValues().keys())) reportStorageWriteSuccess(key);
});

describe("a usePersisted hook reading its saved value", () => {
  it("writes nothing and sends nothing by mounting, alone or beside another", () => {
    const key = freshKey();
    localStorage.setItem(key, JSON.stringify(["kept"]));
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const a = open(key);
    const b = open(key);
    expect(a.result.current[0]).toEqual(["kept"]);
    expect(b.result.current[0]).toEqual(["kept"]);
    expect(writes.mock.calls.filter(([k]) => k === key)).toEqual([]);
    expect(sync.dirty).toEqual([]);
  });

  it("saves an Undo back to the very value it read", () => {
    const key = freshKey();
    localStorage.setItem(key, JSON.stringify(["kept"]));
    const { result } = open(key);
    const before = result.current[0];
    act(() => result.current[1](["changed"]));
    expect(saved(key)).toEqual(["changed"]);
    act(() => result.current[1](before));
    expect(saved(key)).toEqual(["kept"]);
    expect(sync.dirty).toEqual([key, key]);
  });

  it("sends one edit once, with every hook on the key showing it", () => {
    const key = freshKey();
    const a = open(key);
    const b = open(key);
    act(() => a.result.current[1]((prev) => [...prev, "one"]));
    expect(b.result.current[0]).toEqual(["one"]);
    act(() => b.result.current[1]((prev) => [...prev, "two"]));
    expect(a.result.current[0]).toEqual(["one", "two"]);
    expect(saved(key)).toEqual(["one", "two"]);
    expect(sync.dirty).toEqual([key, key]);
  });
});

describe("a usePersisted hook and another tab's saves", () => {
  it("takes what another tab saved, so an edit here keeps it", () => {
    const key = freshKey();
    const { result } = open(key);
    act(() => result.current[1](["mine"]));
    otherTabSaves(key, ["mine", "theirs"]);
    expect(result.current[0]).toEqual(["mine", "theirs"]);
    act(() => result.current[1]((prev) => [...prev, "mine too"]));
    expect(saved(key)).toEqual(["mine", "theirs", "mine too"]);
  });

  it("treats another tab's save as no edit here: nothing written back, nothing to send", () => {
    const key = freshKey();
    const { result } = open(key);
    const peer = open(key);
    const writes = vi.spyOn(Storage.prototype, "setItem");
    otherTabSaves(key, ["theirs"]);
    otherTabSaves(key, ["theirs", "again"]);
    expect(peer.result.current[0]).toEqual(["theirs", "again"]);
    expect(sync.dirty).toEqual([]);
    // The two writes are the other tab's own.
    expect(writes.mock.calls.filter(([k]) => k === key)).toHaveLength(2);

    act(() => result.current[1]((prev) => [...prev, "mine"]));
    expect(sync.dirty).toEqual([key]);
  });

  it("goes back to where the tool starts when another tab removes the key, and leaves it removed", () => {
    const key = freshKey();
    const { result } = open(key, ["start"]);
    act(() => result.current[1](["mine"]));
    otherTabSaves(key, undefined);
    expect(result.current[0]).toEqual(["start"]);
    expect(localStorage.getItem(key)).toBeNull();
    expect(sync.dirty).toEqual([key]); // the edit alone
  });

  it("does the same when another tab clears the storage", () => {
    const key = freshKey();
    const { result } = open(key);
    act(() => result.current[1](["mine"]));
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: localStorage }));
    });
    expect(result.current[0]).toEqual([]);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("never hands a tool nothing when the cloud's copy is deleted", () => {
    const key = freshKey();
    const { result } = open(key, ["start"]);
    act(() => result.current[1](["mine"]));
    act(() => sync.adapters.get(key)!.setSnapshot(undefined));
    expect(result.current[0]).toEqual(["start"]);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it("keeps what this tab couldn't save, and follows again once it has saved", () => {
    const key = freshKey();
    const { result } = open(key);
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string
    ) {
      if (k === key) throw new DOMException("full", "QuotaExceededError");
      setItem.call(this, k, v);
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => result.current[1](["only in memory"]));
    full.mockRestore();

    otherTabSaves(key, ["theirs"]);
    expect(result.current[0]).toEqual(["only in memory"]);

    act(() => result.current[1]((prev) => [...prev, "saved"]));
    otherTabSaves(key, ["only in memory", "saved", "theirs"]);
    expect(result.current[0]).toEqual(["only in memory", "saved", "theirs"]);
  });

  it("keeps the value to send in step with no tool open, and after a push from another tool", () => {
    const key = freshKey();
    const first = open(key);
    act(() => setCloudPersistedValue(key, ["pushed here"]));
    first.unmount();
    otherTabSaves(key, ["pushed here", "theirs"]);
    expect(sync.adapters.get(key)!.getSnapshot()).toEqual(["pushed here", "theirs"]);
  });

  it("goes on following after a sign-out on the same page", () => {
    const key = freshKey();
    const { result } = open(key);
    act(() => resetCloudPersistedRegistry());
    otherTabSaves(key, ["theirs"]);
    expect(result.current[0]).toEqual(["theirs"]);
    act(() => result.current[1]((prev) => [...prev, "mine"]));
    expect(saved(key)).toEqual(["theirs", "mine"]);
  });

  it("CONTROL: ignores other keys, sessionStorage, and text that isn't JSON", () => {
    const key = freshKey();
    const { result } = open(key);
    act(() => result.current[1](["mine"]));
    otherTabSaves("agile-toolkit:something-else", ["x"]);
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key, newValue: null, storageArea: sessionStorage })
      );
    });
    localStorage.setItem(key, "{oops");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", { key, newValue: "{oops", storageArea: localStorage })
      );
    });
    expect(result.current[0]).toEqual(["mine"]);
  });

  it("listens once per key, however many hooks read it and however often", () => {
    const listen = vi.spyOn(window, "addEventListener");
    const key = freshKey();
    open(key).unmount();
    open(key);
    open(key);
    expect(listen.mock.calls.filter(([type]) => type === "storage")).toHaveLength(1);
  });
});
