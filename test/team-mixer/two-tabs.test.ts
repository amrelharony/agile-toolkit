/**
 * Team Mixer open in two tabs: a change saved in one survives a later,
 * unrelated edit in the other. The store was read once (loadMixer is a
 * no-op after that) and every edit saved the whole state from memory, so
 * the older tab put back every field the other tab had changed, however
 * long after.
 *
 * This window plays tab A with the real store. Tab B is played the way a
 * browser shows it to tab A: B's persist middleware rewrites the whole key
 * in the shared localStorage, then tab A gets a `storage` event (jsdom
 * doesn't fire it at the window that wrote, so it is dispatched by hand).
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sync/register", () => ({ registerBlobStore: () => {} }));

const KEY = "agile-toolkit:team-mixer";

const disk = () =>
  (JSON.parse(localStorage.getItem(KEY) as string) as { state: Record<string, unknown> }).state;

/** Tab B saves `fields` over the stored state, then tab A is told. */
function otherTabSaves(fields: Record<string, unknown>) {
  const oldValue = localStorage.getItem(KEY);
  const raw = JSON.parse(oldValue as string) as { state: Record<string, unknown> };
  Object.assign(raw.state, fields);
  const newValue = JSON.stringify(raw);
  localStorage.setItem(KEY, newValue);
  window.dispatchEvent(
    new StorageEvent("storage", { key: KEY, oldValue, newValue, storageArea: localStorage })
  );
}

describe("Team Mixer and another tab's save", () => {
  it("keeps the other tab's title through this tab's later size-only edit", async () => {
    const tabA = await import("@/lib/team-mixer/store");
    await tabA.loadMixer();
    tabA.updateMixer((s) => ({ ...s, title: "First" }));
    expect(disk().title).toBe("First");

    otherTabSaves({ title: "Second" });

    // Control: a tab opened now reads the other tab's title.
    vi.resetModules();
    const fresh = await import("@/lib/team-mixer/store");
    await fresh.loadMixer();
    expect(fresh.readMixer().title).toBe("Second");

    // Tab A, still open: the page loads again on mount, then the size changes.
    await tabA.loadMixer();
    expect(tabA.readMixer().title).toBe("Second");
    tabA.updateMixer((s) => ({ ...s, size: 6 }));
    expect({ title: disk().title, size: disk().size }).toEqual({ title: "Second", size: 6 });
  });
});
