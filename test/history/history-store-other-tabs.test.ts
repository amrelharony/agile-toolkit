/**
 * The history log open in two tabs: an event one tab logs survives the
 * other tab's next event. The store read the log once and saved the whole
 * events array from memory, so the second tab's event erased the first
 * tab's (Feedback Studio's "History: 1 save" after two saves).
 *
 * Two tabs = two module instances of the real store (vi.resetModules),
 * sharing this jsdom localStorage. After a write the browser fires
 * `storage` at the other tabs; jsdom doesn't, so it is dispatched by hand.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEvent } from "@/lib/history/types";

type HistMod = typeof import("@/lib/history/history-store");

const KEY = "agile-toolkit:history";

async function openTab(): Promise<HistMod> {
  vi.resetModules();
  const mod = (await import("@/lib/history/history-store")) as HistMod;
  // The store reads the log when it is created (no skipHydration).
  expect(mod.useHistoryStore.persist.hasHydrated()).toBe(true);
  return mod;
}

function announce(oldValue: string | null) {
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: KEY,
      oldValue,
      newValue: localStorage.getItem(KEY),
      storageArea: localStorage,
    })
  );
}

function event(id: string): HistoryEvent {
  return {
    id,
    clientEventId: id,
    clientId: "client-1",
    toolRunId: `run-${id}`,
    userId: null,
    toolId: "feedback-studio",
    action: "note_saved",
    payload: { noteId: id },
    isMilestone: false,
    occurredAt: new Date().toISOString(),
    syncedAt: null,
  };
}

function log(tab: HistMod, id: string) {
  const oldValue = localStorage.getItem(KEY);
  tab.useHistoryStore.getState().addEvent(event(id));
  announce(oldValue);
}

const ids = (tab: HistMod) =>
  tab.useHistoryStore
    .getState()
    .events.map((e) => e.clientEventId)
    .sort();

beforeEach(() => {
  localStorage.clear();
});

describe("the history log in two tabs", () => {
  it("keeps the event one tab logged when the other logs one", async () => {
    const tabA = await openTab();
    const tabB = await openTab();
    log(tabA, "evt-A");
    expect(ids(tabB)).toEqual(["evt-A"]);
    log(tabB, "evt-B");
    expect(ids(await openTab())).toEqual(["evt-A", "evt-B"]);
  });

  it("empties when another tab removes the log, and the next event here doesn't bring it back", async () => {
    const tabA = await openTab();
    log(tabA, "evt-old");

    // Another tab clears the data: the key is removed.
    const oldValue = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    window.dispatchEvent(
      new StorageEvent("storage", { key: KEY, oldValue, newValue: null, storageArea: localStorage })
    );
    expect(ids(tabA)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();

    log(tabA, "evt-new");
    expect(ids(await openTab())).toEqual(["evt-new"]);
  });
});
