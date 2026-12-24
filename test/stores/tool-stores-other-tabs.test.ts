/**
 * The tools that keep their own saved store (safeJSONStorage) follow what
 * other tabs save, as the createPersistedStore tools do
 * (persisted-store-other-tabs.test.ts). Each read its key once and then
 * saved everything from memory, so the next edit in a tab left open put its
 * older copy back over what another tab had added.
 *
 * The other tab is played the way a browser shows it to this one: the key
 * is rewritten in the shared localStorage, then this window gets a
 * `storage` event (jsdom doesn't fire it at the window that wrote).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCycleTimeStore } from "@/app/(tools)/cycle-time/use-cycle-time-store";
import { useCFDStore } from "@/app/(tools)/cumulative-flow/use-cfd-store";
import { useWalkingSkeletonStore } from "@/app/(tools)/walking-skeleton/store";
import {
  RELEASE_PLANNER_STORAGE_KEY,
  useReleasePlannerStore,
} from "@/app/(tools)/release-planner/store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import {
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
  unsavedStorageValues,
} from "@/lib/stores/storage-health";

const sync = vi.hoisted(() => ({
  adapters: [] as { storeKey: string; subscribe: (onChange: () => void) => () => void }[],
}));
vi.mock("@/lib/sync/register", () => ({
  registerBlobStore: (opts: (typeof sync.adapters)[number]) => sync.adapters.push(opts),
}));

type Saved = Record<string, unknown>;
const disk = (key: string) => (JSON.parse(localStorage.getItem(key)!) as { state: Saved }).state;

function fireStorage(key: string | null) {
  window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }));
}
/** Another tab saves the stored copy as `change` leaves it (null: removes the key). */
function otherTabSaves(key: string, change: ((saved: Saved) => Saved) | null) {
  if (change === null) localStorage.removeItem(key);
  else {
    const now = JSON.parse(localStorage.getItem(key)!) as { state: Saved; version: number };
    localStorage.setItem(key, JSON.stringify({ ...now, state: change(now.state) }));
  }
  fireStorage(key);
}

const step = (id: string, text: string) => ({ id, text, layer: "ui", done: false });
const day = (id: string, date: string) => ({ id, date, counts: { todo: 3 } });

/** What each tool's tabs do: an edit here, the other tab's, another here. */
const TOOLS = [
  {
    tool: "Cycle Time",
    key: "agile-toolkit:cycle-time",
    names: () => useCycleTimeStore.getState().items.map((i) => i.name),
    editHere: (name: string) =>
      void useCycleTimeStore
        .getState()
        .addItem({ name, startDate: "2026-08-01", endDate: "2026-08-04" }),
    editThere: (s: Saved, name: string) => ({
      ...s,
      items: [
        ...(s.items as unknown[]),
        { id: name, name, startDate: "2026-08-02", endDate: "2026-08-05" },
      ],
    }),
    clear: () => useCycleTimeStore.setState(useCycleTimeStore.getInitialState(), true),
  },
  {
    tool: "Cumulative Flow",
    key: "agile-toolkit:cumulative-flow",
    names: () => useCFDStore.getState().entries.map((e) => e.date),
    editHere: (date: string) =>
      useCFDStore.setState((s) => ({ entries: [...s.entries, day(date, date)] })),
    editThere: (s: Saved, date: string) => ({
      ...s,
      entries: [...(s.entries as unknown[]), day(date, date)],
    }),
    clear: () => useCFDStore.setState(useCFDStore.getInitialState(), true),
  },
  {
    tool: "Walking Skeleton",
    key: "agile-toolkit:walking-skeleton",
    names: () => useWalkingSkeletonStore.getState().steps.map((s) => s.text),
    editHere: (text: string) =>
      useWalkingSkeletonStore.setState((s) => ({
        steps: [...s.steps, step(text, text) as (typeof s.steps)[number]],
      })),
    editThere: (s: Saved, text: string) => ({
      ...s,
      steps: [...(s.steps as unknown[]), step(text, text)],
    }),
    clear: () => useWalkingSkeletonStore.setState(useWalkingSkeletonStore.getInitialState(), true),
  },
  {
    tool: "Release Planner",
    key: RELEASE_PLANNER_STORAGE_KEY,
    names: () => useReleasePlannerStore.getState().config.velocityInput.split(",").filter(Boolean),
    editHere: (n: string) => {
      const { config, updateConfig } = useReleasePlannerStore.getState();
      updateConfig({ velocityInput: [config.velocityInput, n].filter(Boolean).join(",") });
    },
    editThere: (s: Saved, n: string) => {
      const config = s.config as { velocityInput: string };
      return { ...s, config: { ...config, velocityInput: `${config.velocityInput},${n}` } };
    },
    clear: () => useReleasePlannerStore.getState().reset(),
  },
];

beforeEach(() => {
  localStorage.clear();
  for (const key of Array.from(unsavedStorageValues().keys())) reportStorageWriteSuccess(key);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(TOOLS)("$tool open in two tabs", (t) => {
  beforeEach(() => t.clear());

  it("keeps what the other tab added when this one is edited next", () => {
    t.editHere("2026-09-01");
    otherTabSaves(t.key, (s) => t.editThere(s, "2026-09-02"));
    expect(t.names()).toEqual(["2026-09-01", "2026-09-02"]);

    t.editHere("2026-09-03");
    expect(t.names()).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"]);
    expect(JSON.stringify(disk(t.key))).toContain("2026-09-02");
  });

  it("starts empty again when the other tab clears the data, and doesn't bring it back", () => {
    t.editHere("2026-09-01");
    localStorage.clear();
    fireStorage(null);
    expect(t.names()).toEqual([]);
    expect(localStorage.getItem(t.key)).toBeNull();

    t.editHere("2026-09-03");
    expect(t.names()).toEqual(["2026-09-03"]);
    expect(JSON.stringify(disk(t.key))).not.toContain("2026-09-01");
  });

  it("writes nothing back for what the other tab saved", () => {
    t.editHere("2026-09-01");
    const writes = vi.spyOn(Storage.prototype, "setItem");
    otherTabSaves(t.key, (s) => t.editThere(s, "2026-09-02"));
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it("CONTROL: keeps its own work while that work isn't saved (storage full)", () => {
    t.editHere("2026-09-01");
    const saved = localStorage.getItem(t.key)!;
    reportStorageWriteFailure(t.key, saved);
    otherTabSaves(t.key, (s) => t.editThere(s, "2026-09-02"));
    expect(t.names()).toEqual(["2026-09-01"]);
  });
});

describe("Canvas open in two tabs", () => {
  const KEY = "agile-toolkit:canvas";
  const bookmarks = () => useCanvasStore.getState().frameBookmarks;

  beforeEach(() => {
    useCanvasStore.setState(useCanvasStore.getInitialState(), true);
    useCanvasStore.setState({ activeBoardId: "mine", camera: { x: 5, y: 6, zoom: 2 } });
  });

  it("keeps the frames bookmarked in the other tab when this one pans next", () => {
    useCanvasStore.getState().toggleFrameBookmark("mine", "f1");
    otherTabSaves(KEY, (s) => ({ ...s, frameBookmarks: { mine: ["f1"], theirs: ["f9"] } }));
    expect(bookmarks()).toEqual({ mine: ["f1"], theirs: ["f9"] });

    useCanvasStore.setState({ camera: { x: 7, y: 8, zoom: 2 } });
    expect(disk(KEY).frameBookmarks).toEqual({ mine: ["f1"], theirs: ["f9"] });
  });

  it("CONTROL: stays on its own board, view and tool", () => {
    useCanvasStore.setState({ tool: "freehand", showGrid: false });
    const before = useCanvasStore.getState();
    otherTabSaves(KEY, (s) => ({
      ...s,
      activeBoardId: "theirs",
      camera: { x: 0, y: 0, zoom: 1 },
      tool: "hand",
      showGrid: true,
    }));
    // Nothing it takes has changed, so nothing on the board draws again.
    expect(useCanvasStore.getState()).toBe(before);
  });

  it("drops the bookmarks when the other tab clears the data, and nothing else", () => {
    useCanvasStore.getState().toggleFrameBookmark("mine", "f1");
    otherTabSaves(KEY, null);
    expect(bookmarks()).toEqual({});
    expect(useCanvasStore.getState().activeBoardId).toBe("mine");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("sends nothing to the owner's cloud for the other tab's bookmarks", async () => {
    await vi.waitFor(() => expect(sync.adapters.some((a) => a.storeKey === KEY)).toBe(true));
    const onChange = vi.fn();
    const stop = sync.adapters.find((a) => a.storeKey === KEY)!.subscribe(onChange);
    useCanvasStore.getState().toggleFrameBookmark("mine", "f1");
    expect(onChange).toHaveBeenCalledTimes(1);
    otherTabSaves(KEY, (s) => ({ ...s, frameBookmarks: { mine: ["f1", "f2"] } }));
    expect(bookmarks()).toEqual({ mine: ["f1", "f2"] });
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });
});
