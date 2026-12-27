/**
 * usePersistedLocal and another tab's saves. A value both tabs add to (who
 * is out of today's standup) is followed when the caller asks for it, or the
 * next change in one tab saves its older list over the other's. How a page
 * is shown isn't: two tabs may show two things.
 *
 * The other tab's save is written to localStorage, then the `storage` event
 * is fired by hand (jsdom doesn't fire it at the window that wrote).
 */

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  unsavedStorageValues,
} from "@/lib/stores/storage-health";
import { usePersistedLocal } from "@/lib/utils/use-persisted";

const KEY = "agile-toolkit:local-tabs";
const saved = () => JSON.parse(localStorage.getItem(KEY) ?? "null");
function otherTabSaves(value: unknown) {
  if (value === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify(value));
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: KEY, storageArea: localStorage }));
  });
}
const open = (followTabs?: boolean) =>
  renderHook(() => usePersistedLocal<string[]>(KEY, [], { followTabs })).result;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const key of Array.from(unsavedStorageValues().keys())) reportStorageWriteSuccess(key);
});

describe("usePersistedLocal in two tabs", () => {
  it("keeps what the other tab saved when this one changes next", () => {
    const page = open(true);
    act(() => page.current[1](["Alice"]));
    otherTabSaves(["Alice", "Bo"]);
    expect(page.current[0]).toEqual(["Alice", "Bo"]);
    act(() => page.current[1]((names) => [...names, "Cy"]));
    expect(saved()).toEqual(["Alice", "Bo", "Cy"]);
  });

  it("writes nothing back, and doesn't bring a cleared value back", () => {
    const page = open(true);
    act(() => page.current[1](["Alice"]));
    const writes = vi.spyOn(Storage.prototype, "setItem");
    otherTabSaves(["Bo"]);
    expect(writes).toHaveBeenCalledTimes(1);
    otherTabSaves(null);
    expect(page.current[0]).toEqual([]);
    expect(saved()).toBeNull();
    // A later change here saves, also one back to what was last taken.
    act(() => page.current[1](["Cy"]));
    expect(saved()).toEqual(["Cy"]);
  });

  it("saves a change back to the value it last took", () => {
    const page = renderHook(() =>
      usePersistedLocal<string>(KEY, "off", { followTabs: true })
    ).result;
    otherTabSaves("on");
    act(() => page.current[1]("off"));
    act(() => page.current[1]("on"));
    expect(saved()).toBe("on");
  });

  it("keeps its own value while that one isn't saved (storage full)", () => {
    const page = open(true);
    act(() => page.current[1](["Alice"]));
    reportStorageWriteFailure(KEY, JSON.stringify(["Alice"]));
    otherTabSaves(["Bo"]);
    expect(page.current[0]).toEqual(["Alice"]);
  });

  it("CONTROL: leaves a page's own view alone unless it asks to follow", () => {
    const page = open();
    act(() => page.current[1](["board"]));
    otherTabSaves(["list"]);
    expect(page.current[0]).toEqual(["board"]);
  });
});
