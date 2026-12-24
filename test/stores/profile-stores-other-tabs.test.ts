/**
 * XP, badges and visited tools, the Activity rows and the moments shown
 * follow what other tabs save. Each tab counted from what it had when it was
 * opened, so the next click in the older one put its older profile back.
 *
 * The other tab is played as in tool-stores-other-tabs.test.ts: the key is
 * rewritten in localStorage and the `storage` event fired by hand.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVDnaStore, VDNA_PERSIST_VERSION } from "@/lib/stores/vdna-store";
import { useInboxStore } from "@/lib/notify/inbox-store";
import { ACTIVITY_STORAGE_KEY } from "@/lib/notify/inbox";
import { MOMENTS_STORAGE_KEY, useMomentStore } from "@/lib/notify/moment-scheduler";

const VDNA_KEY = "agile-toolkit:vdna";
type Saved = Record<string, unknown>;
const read = (key: string) =>
  JSON.parse(localStorage.getItem(key)!) as { state: Saved; version: number };

/** The other tab saves its copy: the stored one as `change` leaves it. */
function otherTabSaves(key: string, change: ((saved: Saved) => Saved) | null) {
  if (change === null) localStorage.removeItem(key);
  else {
    const now = read(key);
    localStorage.setItem(key, JSON.stringify({ ...now, state: change(now.state) }));
  }
  window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }));
}

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(
    VDNA_KEY,
    JSON.stringify({
      state: { ...useVDnaStore.getInitialState(), visitorId: "me", displayName: "Sam", xp: 10 },
      version: VDNA_PERSIST_VERSION,
    })
  );
  useInboxStore.setState(useInboxStore.getInitialState());
  useMomentStore.setState(useMomentStore.getInitialState());
  await useVDnaStore.persist.rehydrate();
  await useInboxStore.persist.rehydrate();
  await useMomentStore.persist.rehydrate();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("the visitor's profile in two tabs", () => {
  it("keeps the XP, badges, streak and tools earned in the other tab", () => {
    otherTabSaves(VDNA_KEY, (s) => ({
      ...s,
      xp: 135,
      lifetimeXp: 135,
      streak: 4,
      unlocked: ["first-click"],
      toolsVisited: ["retro"],
    }));
    expect(useVDnaStore.getState()).toMatchObject({ xp: 135, unlocked: ["first-click"] });

    const { toolsVisited, setToolsVisited } = useVDnaStore.getState();
    setToolsVisited([...toolsVisited, "kanban"]);
    expect(read(VDNA_KEY).state).toMatchObject({
      visitorId: "me",
      xp: 135,
      lifetimeXp: 135,
      streak: 4,
      unlocked: ["first-click"],
      toolsVisited: ["retro", "kanban"],
    });
  });

  it("drops a name that was cleared in the other tab", () => {
    expect(useVDnaStore.getState().displayName).toBe("Sam");
    otherTabSaves(VDNA_KEY, (s) => ({ ...s, displayName: undefined }));
    expect(useVDnaStore.getState().displayName).toBeUndefined();
  });

  it("starts a new visitor when the other tab clears the profile, and saves nothing for it", () => {
    otherTabSaves(VDNA_KEY, null);
    const { xp, visitorId } = useVDnaStore.getState();
    expect(xp).toBe(0);
    expect(visitorId).not.toBe("me");
    expect(visitorId).not.toBe("pending");
    expect(localStorage.getItem(VDNA_KEY)).toBeNull();
  });
});

describe("Activity in two tabs", () => {
  it("keeps the rows the other tab added and read when a new one lands here", () => {
    const { add } = useInboxStore.getState();
    add({ kind: "badge", title: "Here first", icon: "Award" });
    otherTabSaves(ACTIVITY_STORAGE_KEY, (s) => {
      const [first] = s.items as Saved[];
      return {
        ...s,
        items: [
          { ...first, id: "theirs", title: "There" },
          { ...first, read: true },
        ],
      };
    });
    add({ kind: "badge", title: "Here again", icon: "Award" });

    const items = read(ACTIVITY_STORAGE_KEY).state.items as { title: string; read: boolean }[];
    expect(items.map((i) => [i.title, i.read]).sort()).toEqual([
      ["Here again", false],
      ["Here first", true],
      ["There", false],
    ]);
  });
});

describe("moments in two tabs", () => {
  it("counts a moment shown in the other tab, and saves its count with the next change", () => {
    useMomentStore.setState({ day: { date: "2026-12-01", count: 0 } });
    otherTabSaves(MOMENTS_STORAGE_KEY, (s) => ({
      ...s,
      lastMomentAt: 1_000,
      day: { date: "2026-12-01", count: 1 },
    }));
    expect(useMomentStore.getState()).toMatchObject({ lastMomentAt: 1_000, day: { count: 1 } });
    useMomentStore.setState({ pending: [] });
    expect(read(MOMENTS_STORAGE_KEY).state).toMatchObject({
      lastMomentAt: 1_000,
      day: { date: "2026-12-01", count: 1 },
    });
  });
});
