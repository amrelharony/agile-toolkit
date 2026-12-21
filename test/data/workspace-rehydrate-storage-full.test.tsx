/**
 * Once the browser stops saving (storage full), the workspace store keeps
 * working in memory and the banner says changes are lost only on close or
 * reload. A second read of the saved copy would put that older copy over
 * the work in memory (zustand persist merges the stored state over the
 * current one), so nothing may read it again once it has loaded:
 *
 * - InsightsEngine, mounted by every tool page, on a client-side move to
 *   another tool (audit V3 SYS-05, the second reviewer's probe);
 * - the app shell, which mounts again when a page change crosses from a
 *   bare route (sign-in, join, guest) to a full one, and the canvas pages,
 *   all through `hydrateWorkspace`;
 * - another tab's save, which this tab otherwise follows.
 *
 * Only Storage.setItem is doubled, and only for the workspace key (as in
 * test/data/storage-health.test.tsx).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { cleanup, render } from "@testing-library/react";

import { InsightsEngine } from "@/components/shared/insights-engine";
import { hydrateWorkspace, useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useStorageHealth } from "@/lib/stores/storage-health";
import type { StaceyItem } from "@/lib/stores/workspace-types";

const KEY = "agile-toolkit:workspace";
const st = () => useWorkspaceStore.getState();
const ids = () => (st().staceyItems ?? []).map((s) => s.id);
const diskIds = () => {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  return ((JSON.parse(raw).state.staceyItems ?? []) as StaceyItem[]).map((s) => s.id);
};
const item = (id: string): StaceyItem => ({
  id,
  title: id,
  agreement: 0.2,
  certainty: 0.2,
  region: "chaotic",
  loggedAt: "2026-12-15T10:00:00.000Z",
});

const realSetItem = Storage.prototype.setItem;
let quota: ReturnType<typeof vi.spyOn> | null = null;
function storageFull() {
  quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string
  ) {
    if (k === KEY) throw new DOMException("full", "QuotaExceededError");
    return realSetItem.call(this, k, v);
  });
}

/** What another tab saves under the workspace key, and the event this tab gets for it. */
function anotherTabSaves(staceyIds: string[]) {
  const value = JSON.stringify({
    state: { ...JSON.parse(localStorage.getItem(KEY)!).state, staceyItems: staceyIds.map(item) },
    version: 1,
  });
  realSetItem.call(localStorage, KEY, value);
  window.dispatchEvent(
    new StorageEvent("storage", { key: KEY, newValue: value, storageArea: localStorage })
  );
}

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.clear();
  useStorageHealth.setState({ writeFailed: false, dismissed: false });
  st().resetWorkspace();
  await useWorkspaceStore.persist.rehydrate();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  quota?.mockRestore();
  quota = null;
  warn.mockRestore();
  localStorage.clear();
});

/** The next tool page opens (client-side navigation): its wrapper mounts InsightsEngine. */
async function openAnotherToolPage() {
  await act(async () => {
    render(<InsightsEngine toolId="rice-scoring" limit={2} />);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe("a page change after the browser stopped saving", () => {
  it("keeps the work the banner says is still in memory", async () => {
    st().upsertStaceyItem(item("saved-before-full"));
    st().setTeamName("Saved name");
    expect(diskIds()).toEqual(["saved-before-full"]);

    storageFull();
    st().upsertStaceyItem(item("added-after-full"));
    st().setTeamName("Renamed after full");
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    expect(diskIds()).toEqual(["saved-before-full"]);

    await openAnotherToolPage();

    expect(ids()).toEqual(["saved-before-full", "added-after-full"]);
    expect(st().teamName).toBe("Renamed after full");
  });

  it("control: without a page change the in-memory work stays", async () => {
    st().upsertStaceyItem(item("saved-before-full"));
    storageFull();
    st().upsertStaceyItem(item("added-after-full"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(ids()).toEqual(["saved-before-full", "added-after-full"]);
  });

  it("control: with healthy storage the same page change loses nothing", async () => {
    st().upsertStaceyItem(item("a"));
    st().upsertStaceyItem(item("b"));
    await openAnotherToolPage();
    expect(ids()).toEqual(["a", "b"]);
  });

  it("hydrateWorkspace (app shell, canvas) leaves a loaded store as it is", async () => {
    st().upsertStaceyItem(item("saved-before-full"));
    storageFull();
    st().upsertStaceyItem(item("added-after-full"));

    await hydrateWorkspace();

    expect(ids()).toEqual(["saved-before-full", "added-after-full"]);
  });

  it("hydrateWorkspace still loads a store that hasn't read its saved copy", async () => {
    st().upsertStaceyItem(item("saved"));
    st().resetWorkspace(); // memory only: the saved copy still holds "saved"
    realSetItem.call(
      localStorage,
      KEY,
      JSON.stringify({ state: { staceyItems: [item("saved")] }, version: 1 })
    );
    const hasHydrated = vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(false);

    await hydrateWorkspace();
    hasHydrated.mockRestore();

    expect(ids()).toEqual(["saved"]);
  });
});

describe("another tab's save", () => {
  it("doesn't replace work this tab couldn't save", () => {
    st().upsertStaceyItem(item("saved-before-full"));
    storageFull();
    st().upsertStaceyItem(item("added-after-full"));
    vi.useFakeTimers();

    anotherTabSaves(["saved-before-full", "from-other-tab"]);
    vi.advanceTimersByTime(300);

    expect(ids()).toEqual(["saved-before-full", "added-after-full"]);
  });

  it("control: with healthy storage this tab takes the other tab's save", () => {
    st().upsertStaceyItem(item("mine"));
    vi.useFakeTimers();

    anotherTabSaves(["mine", "from-other-tab"]);
    vi.advanceTimersByTime(300);

    expect(ids()).toEqual(["mine", "from-other-tab"]);
  });
});

describe("who reads the saved workspace", () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) return sourceFiles(full);
      return /\.tsx?$/.test(name) ? [full] : [];
    });
  }

  it("only the workspace store calls its rehydrate; pages go through hydrateWorkspace", () => {
    const callers = sourceFiles(path.join(process.cwd(), "src"))
      .filter((file) => readFileSync(file, "utf8").includes("useWorkspaceStore.persist.rehydrate("))
      .map((file) => path.relative(process.cwd(), file).split(path.sep).join("/"));
    expect(callers).toEqual(["src/lib/stores/workspace-store.ts"]);
  });
});
