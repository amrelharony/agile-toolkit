import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Audit V3 DATA-09: a workspace saved by a newer version of the app (a
 * version above the store's) was migrated "down" by passing it through and
 * written straight back stamped as the current version, on load, on every
 * later edit, after a restore and when another tab saved it. This tab now
 * never writes over a newer copy: it still loads it, says once that its
 * changes won't be saved, and leaves the newer copy whole. A current or
 * older copy loads and saves as before.
 */

const toastSpy = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { collectBackup, parseBackup, restoreBackup, serializeBackup } from "@/lib/data/backup";

const KEY = "agile-toolkit:workspace";
const disk = () => JSON.parse(localStorage.getItem(KEY) ?? "null");
const hydrate = () => useWorkspaceStore.persist.rehydrate();
const settle = () => new Promise((r) => setTimeout(r, 20));

/** Record the workspace writes `fn` makes. */
async function writesDuring(fn: () => unknown): Promise<string[]> {
  const writes: string[] = [];
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string) {
    if (k === KEY) writes.push(v);
    return orig.call(this, k, v);
  };
  try {
    await fn();
  } finally {
    Storage.prototype.setItem = orig;
  }
  return writes;
}

beforeEach(async () => {
  localStorage.clear();
  await hydrate();
  localStorage.clear();
});

describe("a workspace saved by a newer version (DATA-09)", () => {
  it("loads it without writing it back as the current version, then keeps edits off it", async () => {
    const future = {
      version: 2,
      state: { teamName: "Future", futureOnlyField: { kept: true }, stories: [] },
    };
    localStorage.setItem(KEY, JSON.stringify(future));

    expect(await writesDuring(hydrate)).toEqual([]);
    expect(useWorkspaceStore.getState().teamName).toBe("Future");
    expect(disk()).toEqual(future);

    // An edit on this page doesn't overwrite the newer copy either.
    expect(await writesDuring(() => useWorkspaceStore.setState({ teamName: "Older tab" }))).toEqual(
      []
    );
    expect(disk()).toEqual(future);

    // Said once, not on every refused write.
    await settle();
    expect(toastSpy.error).toHaveBeenCalledTimes(1);
    expect(toastSpy.error).toHaveBeenCalledWith(
      "A newer version of the toolkit saved this workspace",
      expect.objectContaining({ description: expect.stringMatching(/aren't saved/) })
    );
  });

  it("keeps a restored newer workspace through the reload's load", async () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, state: { teamName: "Here" } }));
    const file = collectBackup(localStorage);
    file.keys[KEY] = JSON.stringify({ version: 2, state: { teamName: "Future", stories: [] } });
    const parsed = parseBackup(serializeBackup(file));
    if (!parsed.ok) throw new Error("the backup didn't parse");
    restoreBackup(parsed.backup, localStorage);
    await hydrate();
    expect(disk()?.version).toBe(2);
  });

  it("doesn't write over another tab's newer save", async () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 1, state: { teamName: "Here" } }));
    await hydrate();
    // As zustand's createJSONStorage writes it: the state, then the version.
    const newValue = JSON.stringify({ state: { teamName: "PeerNewer", stories: [] }, version: 2 });
    localStorage.setItem(KEY, newValue);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue }));
    // An edit before this tab reloads the other tab's save (a 250 ms debounce).
    useWorkspaceStore.setState({ teamName: "Typed meanwhile" });
    expect(disk()?.version).toBe(2);
    await new Promise((r) => setTimeout(r, 350));
    expect(useWorkspaceStore.getState().teamName).toBe("PeerNewer");
    expect(disk()?.version).toBe(2);
    expect(disk()?.state.teamName).toBe("PeerNewer");
  });
});

describe("a current or older workspace (control)", () => {
  it("migrates a v0 workspace to v1 and saves it", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: 0, state: { teamName: "Old", whiteboardSavedTemplates: null } })
    );
    await hydrate();
    expect(useWorkspaceStore.getState().whiteboardSavedTemplates).toEqual([]);
    expect(disk()?.version).toBe(1);
  });

  it("loads a v1 workspace with no write, and saves the next edit", async () => {
    const raw = JSON.stringify({ version: 1, state: { teamName: "Current", stories: [] } });
    localStorage.setItem(KEY, raw);
    await hydrate();
    expect(localStorage.getItem(KEY)).toBe(raw);
    useWorkspaceStore.setState({ teamName: "Renamed" });
    expect(disk()?.version).toBe(1);
    expect(disk()?.state.teamName).toBe("Renamed");
  });

  it("saves again once the newer copy is gone (another tab cleared or restored an older one)", async () => {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, state: { teamName: "Future" } }));
    await hydrate();
    localStorage.setItem(KEY, JSON.stringify({ version: 1, state: { teamName: "Back" } }));
    await hydrate();
    useWorkspaceStore.setState({ teamName: "Edited" });
    expect(disk()?.version).toBe(1);
    expect(disk()?.state.teamName).toBe("Edited");
  });
});
