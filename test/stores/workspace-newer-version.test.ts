import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Audit V3 DATA-09: a workspace saved by a newer version of the app (a
 * version above the store's) was migrated "down" by passing it through and
 * written straight back stamped as the current version, on load, after a
 * restore and when another tab saved it, so the newer copy was lost.
 *
 * Refusing to save (the first fix) froze the cached copy while the sync
 * baseline moved on, which reverted other devices' edits in the cloud
 * (test/sync/workspace-newer-copy-sync.test.ts). Now the newer copy is kept
 * aside as it was saved (`<key>:newer-copy`, lib/stores/newer-copy) and
 * saving goes on as before. With no room for it, it is held in memory for
 * its download, and saving still goes on. A current or older copy loads and
 * saves as before, with nothing kept aside.
 *
 * A newer tab saves on every change: its saves are kept aside once after a
 * pause (the last of them), and a notice closed here stays closed for them;
 * only a copy from a still newer version opens it again.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { discardNewerCopy, newerCopyText, useNewerCopy } from "@/lib/stores/newer-copy";
import { collectBackup, parseBackup, restoreBackup, serializeBackup } from "@/lib/data/backup";

const KEY = "agile-toolkit:workspace";
const SIDE = `${KEY}:newer-copy`;
const disk = () => JSON.parse(localStorage.getItem(KEY) ?? "null");
const hydrate = () => useWorkspaceStore.persist.rehydrate();
/** A copy as zustand's createJSONStorage writes it: the state, then the version. */
const saved = (version: number, state: Record<string, unknown>) =>
  JSON.stringify({ state, version });

beforeEach(async () => {
  localStorage.clear();
  await hydrate();
  localStorage.clear();
  useNewerCopy.setState({ found: null, dismissed: false });
});

describe("a workspace saved by a newer version (DATA-09)", () => {
  it("keeps it aside as it was saved, then loads it and saves on as before", async () => {
    const newer = saved(2, { teamName: "Future", futureOnlyField: { kept: true }, stories: [] });
    localStorage.setItem(KEY, newer);
    await hydrate();

    expect(localStorage.getItem(SIDE)).toBe(newer);
    expect(useNewerCopy.getState().found).toEqual({
      key: KEY,
      version: 2,
      keptAside: true,
      earlier: false,
    });
    expect(useWorkspaceStore.getState().teamName).toBe("Future");
    // The copy in use is this build's, and edits keep saving to it.
    expect(disk()?.version).toBe(1);
    useWorkspaceStore.setState({ teamName: "Older tab" });
    expect(disk()?.state.teamName).toBe("Older tab");
    expect(localStorage.getItem(SIDE)).toBe(newer);
  });

  it("replaces the kept copy only with one from a version at least as new", async () => {
    const v3 = saved(3, { teamName: "Three" });
    localStorage.setItem(SIDE, v3);
    localStorage.setItem(KEY, saved(2, { teamName: "Two" }));
    await hydrate();
    expect(localStorage.getItem(SIDE)).toBe(v3);

    const v3Later = saved(3, { teamName: "Three, later" });
    localStorage.setItem(KEY, v3Later);
    await hydrate();
    expect(localStorage.getItem(SIDE)).toBe(v3Later);
  });

  it("keeps another tab's newer save aside before an edit here writes over it", async () => {
    localStorage.setItem(KEY, saved(1, { teamName: "Here" }));
    await hydrate();
    vi.useFakeTimers();
    try {
      const newValue = saved(2, { teamName: "PeerNewer", stories: [] });
      localStorage.setItem(KEY, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue }));
      // An edit before this tab loads the other tab's save (a 250 ms debounce).
      useWorkspaceStore.setState({ teamName: "Typed meanwhile" });
      expect(disk()?.state.teamName).toBe("Typed meanwhile");
      // Said at once, and offered from the event until it is kept aside.
      expect(useNewerCopy.getState().found?.version).toBe(2);
      expect(newerCopyText(KEY)).toBe(newValue);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(localStorage.getItem(SIDE)).toBe(newValue);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("keeps another tab's newer save aside when the page goes away before the pause ends", async () => {
    localStorage.setItem(KEY, saved(1, { teamName: "Here" }));
    await hydrate();
    vi.useFakeTimers();
    try {
      const newValue = saved(2, { teamName: "PeerNewer", stories: [] });
      localStorage.setItem(KEY, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue }));
      useWorkspaceStore.setState({ teamName: "Typed meanwhile" });
      window.dispatchEvent(new Event("pagehide"));
      expect(localStorage.getItem(SIDE)).toBe(newValue);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("keeps a restored newer workspace aside; backups leave the kept copy out, and restores leave it", async () => {
    localStorage.setItem(KEY, saved(1, { teamName: "Here" }));
    const file = collectBackup(localStorage);
    const newer = saved(2, { teamName: "Future", stories: [] });
    file.keys[KEY] = newer;
    const parsed = parseBackup(serializeBackup(file));
    if (!parsed.ok) throw new Error("the backup didn't parse");
    restoreBackup(parsed.backup, localStorage);
    await hydrate();
    expect(localStorage.getItem(SIDE)).toBe(newer);

    expect(Object.keys(collectBackup(localStorage).keys)).not.toContain(SIDE);
    restoreBackup(file, localStorage);
    expect(localStorage.getItem(SIDE)).toBe(newer);
  });

  it("with no room to keep it aside, holds it in memory, says so, and still saves", async () => {
    // A site this close to the quota has no room for a second workspace.
    localStorage.setItem("agile-toolkit:filler", "x".repeat(2_355_000));
    const newer = saved(2, { teamName: "Future", notes: "n".repeat(5_000), stories: [] });
    localStorage.setItem(KEY, newer);
    await hydrate();

    expect(localStorage.getItem(SIDE)).toBeNull();
    expect(useNewerCopy.getState().found).toEqual({
      key: KEY,
      version: 2,
      keptAside: false,
      earlier: false,
    });
    expect(newerCopyText(KEY)).toBe(newer);
    useWorkspaceStore.setState({ teamName: "Still saving" });
    expect(disk()?.state.teamName).toBe("Still saving");
  });

  it("when writing the kept copy fails, holds it in memory and still saves", async () => {
    const newer = saved(2, { teamName: "Future", stories: [] });
    localStorage.setItem(KEY, newer);
    const orig = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string
    ) {
      if (k === SIDE) throw new DOMException("full", "QuotaExceededError");
      return orig.call(this, k, v);
    });
    try {
      await hydrate();
    } finally {
      spy.mockRestore();
    }
    expect(useNewerCopy.getState().found?.keptAside).toBe(false);
    expect(newerCopyText(KEY)).toBe(newer);
    expect(disk()?.version).toBe(1);
  });
});

describe("a newer tab that keeps saving (DATA-09)", () => {
  /** The newer tab saves: its copy lands in storage, and this tab hears of it. */
  const peerSaves = async (version: number, teamName: string) => {
    const raw = saved(version, { teamName, stories: [] });
    localStorage.setItem(KEY, raw);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: raw }));
    await vi.advanceTimersByTimeAsync(100);
    return raw;
  };

  it("leaves a closed notice closed through the same version's saves, and opens it for a newer one", async () => {
    vi.useFakeTimers();
    try {
      await peerSaves(2, "Peer");
      expect(useNewerCopy.getState().found?.version).toBe(2);
      useNewerCopy.getState().dismiss();

      await peerSaves(2, "Peer, typing");
      await vi.advanceTimersByTimeAsync(1_000); // this tab loads it, and it is kept aside
      await peerSaves(2, "Peer, typing on");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(useNewerCopy.getState().dismissed).toBe(true);

      await peerSaves(3, "Peer, newer still");
      expect(useNewerCopy.getState().dismissed).toBe(false);
      expect(useNewerCopy.getState().found?.version).toBe(3);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("writes the kept copy once for a burst of saves, the last of them", async () => {
    vi.useFakeTimers();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    try {
      let last = "";
      for (let i = 1; i <= 5; i++) last = await peerSaves(2, `Peer ${i}`);
      expect(newerCopyText(KEY)).toBe(last);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(setItem.mock.calls.filter(([k]) => k === SIDE)).toHaveLength(1);
      expect(localStorage.getItem(SIDE)).toBe(last);
    } finally {
      setItem.mockRestore();
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("writes the kept copy once for saves 400 ms apart, though the store loads each at 250 ms", async () => {
    vi.useFakeTimers();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    try {
      let last = "";
      for (let i = 1; i <= 5; i++) {
        last = await peerSaves(2, `Peer, slower ${i}`);
        await vi.advanceTimersByTimeAsync(300); // past the store's own load of it
        expect(localStorage.getItem(SIDE), `after save ${i}`).toBeNull();
      }
      await vi.advanceTimersByTimeAsync(2_000);
      expect(setItem.mock.calls.filter(([k]) => k === SIDE)).toHaveLength(1);
      expect(localStorage.getItem(SIDE)).toBe(last);
    } finally {
      setItem.mockRestore();
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("lets a Discard made before the store's own load of the save stick", async () => {
    vi.useFakeTimers();
    try {
      await peerSaves(2, "Peer, discarded"); // 100 ms: the store loads it at 250
      expect(useNewerCopy.getState().found?.version).toBe(2);
      discardNewerCopy(KEY);
      window.dispatchEvent(new Event("pagehide"));
      await vi.advanceTimersByTimeAsync(1_000);
      expect(localStorage.getItem(SIDE)).toBeNull();
      expect(useNewerCopy.getState().found).toBeNull();
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });
});

describe("Discard and its Undo (DATA-09)", () => {
  /** The newer tab saves: its copy lands in storage, and this tab hears of it. */
  const peerSaves = (raw: string) => {
    localStorage.setItem(KEY, raw);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY, newValue: raw }));
  };
  /** A copy an earlier load kept aside, offered on this one. */
  const keptEarlier = (raw: string, version: number) => {
    localStorage.setItem(SIDE, raw);
    useNewerCopy.setState({ found: { key: KEY, version, keptAside: true, earlier: true } });
  };

  it("Undo puts the copy back as it was, byte for byte, when nothing was kept since", () => {
    const odd = '{"state":{"teamName":"Odd \\u00e9","n":1.50},  "version":2}';
    keptEarlier(odd, 2);
    const undo = discardNewerCopy(KEY);
    expect(localStorage.getItem(SIDE)).toBeNull();
    expect(useNewerCopy.getState().found).toBeNull();
    undo();
    expect(localStorage.getItem(SIDE)).toBe(odd);
    expect(useNewerCopy.getState().found).toEqual({
      key: KEY,
      version: 2,
      keptAside: true,
      earlier: true,
    });
  });

  it("Undo leaves a newer version's copy kept since, and the notice about it", async () => {
    vi.useFakeTimers();
    try {
      keptEarlier(saved(2, { teamName: "Two" }), 2);
      const undo = discardNewerCopy(KEY);
      const v3 = saved(3, { teamName: "Three" });
      peerSaves(v3); // the newer tab, still open, saves within the toast's 8 s
      await vi.advanceTimersByTimeAsync(1_000);
      expect(localStorage.getItem(SIDE)).toBe(v3);
      undo();
      expect(localStorage.getItem(SIDE)).toBe(v3);
      expect(useNewerCopy.getState().found?.version).toBe(3);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("Undo leaves a later save of the same version kept since", async () => {
    vi.useFakeTimers();
    try {
      keptEarlier(saved(2, { teamName: "Early" }), 2);
      const undo = discardNewerCopy(KEY);
      const later = saved(2, { teamName: "Later" });
      peerSaves(later);
      await vi.advanceTimersByTimeAsync(1_000);
      undo();
      expect(localStorage.getItem(SIDE)).toBe(later);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });

  it("Undo with no room left holds the copy in memory, and says so", () => {
    const v2 = saved(2, { teamName: "Two", notes: "n".repeat(5_000) });
    keptEarlier(v2, 2);
    const undo = discardNewerCopy(KEY);
    localStorage.setItem("agile-toolkit:filler", "x".repeat(2_355_000));
    undo();
    expect(localStorage.getItem(SIDE)).toBeNull();
    expect(newerCopyText(KEY)).toBe(v2);
    expect(useNewerCopy.getState().found?.keptAside).toBe(false);
  });

  it("offers the higher kept copy while a lower version's save waits for its pause", async () => {
    vi.useFakeTimers();
    try {
      const v3 = saved(3, { teamName: "Three" });
      localStorage.setItem(SIDE, v3);
      peerSaves(saved(2, { teamName: "Two" }));
      expect(newerCopyText(KEY)).toBe(v3);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(localStorage.getItem(SIDE)).toBe(v3);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });
});

describe("a current or older workspace (control)", () => {
  it("migrates a v0 workspace to v1 and saves it, keeping nothing aside", async () => {
    localStorage.setItem(KEY, saved(0, { teamName: "Old", whiteboardSavedTemplates: null }));
    await hydrate();
    expect(useWorkspaceStore.getState().whiteboardSavedTemplates).toEqual([]);
    expect(disk()?.version).toBe(1);
    expect(localStorage.getItem(SIDE)).toBeNull();
    expect(useNewerCopy.getState().found).toBeNull();
  });

  it("loads a v1 workspace with no write, and saves the next edit", async () => {
    const raw = saved(1, { teamName: "Current", stories: [] });
    localStorage.setItem(KEY, raw);
    await hydrate();
    expect(localStorage.getItem(KEY)).toBe(raw);
    useWorkspaceStore.setState({ teamName: "Renamed" });
    expect(disk()?.version).toBe(1);
    expect(disk()?.state.teamName).toBe("Renamed");
    expect(useNewerCopy.getState().found).toBeNull();
  });
});

describe("listeners when the module loads again (dev hot reload)", () => {
  it("hands a key's listeners to the module loaded last, so they don't pile up", async () => {
    const HMR_KEY = "test:hot-reload";
    const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    vi.useFakeTimers();
    try {
      vi.resetModules();
      const first = await import("@/lib/stores/newer-copy");
      first.keepNewerCopy(storage, { key: HMR_KEY, version: 1 });
      vi.resetModules();
      const second = await import("@/lib/stores/newer-copy");
      second.keepNewerCopy(storage, { key: HMR_KEY, version: 1 });

      const raw = saved(2, { teamName: "Peer" });
      window.dispatchEvent(new StorageEvent("storage", { key: HMR_KEY, newValue: raw }));
      expect(first.useNewerCopy.getState().found).toBeNull();
      expect(second.useNewerCopy.getState().found?.version).toBe(2);
      window.dispatchEvent(new Event("pagehide"));
      expect(localStorage.getItem(`${HMR_KEY}:newer-copy`)).toBe(raw);
    } finally {
      await vi.runOnlyPendingTimersAsync();
      vi.useRealTimers();
    }
  });
});
