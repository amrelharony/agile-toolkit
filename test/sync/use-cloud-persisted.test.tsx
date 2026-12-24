/**
 * usePersisted (useCloudPersisted): what one hook saves, on its own page.
 *
 * Reading the saved value back is not an edit (BUG-S24): a mount that counted
 * as one pushed this browser's older copy over the account's newer row. But
 * only the first look at that value is excused. An edit that comes back to
 * it later (an Undo) is an edit like any other.
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sync = vi.hoisted(() => ({ dirty: [] as string[] }));
vi.mock("@/lib/sync/register", () => ({
  registerBlobStore: (o: { storeKey: string; subscribe: (onChange: () => void) => () => void }) => {
    o.subscribe(() => sync.dirty.push(o.storeKey));
  },
}));

import { useCloudPersisted } from "@/lib/sync/use-cloud-persisted";

let n = 0;
/** Its own key per test: the hook keeps what it knows of a key for the page's life. */
const freshKey = () => `agile-toolkit:hook-test-${++n}`;
const saved = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as unknown;

beforeEach(() => {
  localStorage.clear();
  sync.dirty.length = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a usePersisted hook reading its saved value", () => {
  it("writes nothing and sends nothing by mounting, alone or beside another", () => {
    const key = freshKey();
    localStorage.setItem(key, JSON.stringify(["kept"]));
    const writes = vi.spyOn(Storage.prototype, "setItem");
    const a = renderHook(() => useCloudPersisted<string[]>(key, []));
    const b = renderHook(() => useCloudPersisted<string[]>(key, []));
    expect(a.result.current[0]).toEqual(["kept"]);
    expect(b.result.current[0]).toEqual(["kept"]);
    expect(writes.mock.calls.filter(([k]) => k === key)).toEqual([]);
    expect(sync.dirty).toEqual([]);
  });

  it("saves an Undo back to the very value it read", () => {
    const key = freshKey();
    localStorage.setItem(key, JSON.stringify(["kept"]));
    const { result } = renderHook(() => useCloudPersisted<string[]>(key, []));
    const before = result.current[0];
    act(() => result.current[1](["changed"]));
    expect(saved(key)).toEqual(["changed"]);
    act(() => result.current[1](before));
    expect(saved(key)).toEqual(["kept"]);
    expect(sync.dirty).toEqual([key, key]);
  });

  it("sends one edit once, with every hook on the key showing it", () => {
    const key = freshKey();
    const a = renderHook(() => useCloudPersisted<string[]>(key, []));
    const b = renderHook(() => useCloudPersisted<string[]>(key, []));
    act(() => a.result.current[1]((prev) => [...prev, "one"]));
    expect(b.result.current[0]).toEqual(["one"]);
    act(() => b.result.current[1]((prev) => [...prev, "two"]));
    expect(a.result.current[0]).toEqual(["one", "two"]);
    expect(saved(key)).toEqual(["one", "two"]);
    expect(sync.dirty).toEqual([key, key]);
  });
});
