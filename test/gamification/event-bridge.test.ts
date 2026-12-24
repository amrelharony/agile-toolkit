import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The event bridge listens to no input: no click, hover, key, scroll or
 * popstate listeners, no session-minute interval, and `history.pushState` /
 * `replaceState` stay untouched. Tool visits come from the provider's
 * `usePathname` through `trackPathVisit`. The history-log parts (retro
 * formats, outcome bridge) still run.
 */

const h = vi.hoisted(() => ({
  dispatch: vi.fn(),
  ingestToolVisit: vi.fn(),
  detachOutcomes: vi.fn(),
  installOutcomeBridge: vi.fn(),
}));

vi.mock("@/lib/gamification/engine", () => ({ dispatch: h.dispatch }));
vi.mock("@/lib/gamification/ledger", () => ({ ingestToolVisit: h.ingestToolVisit }));
vi.mock("@/lib/gamification/outcome-bridge", () => ({
  installOutcomeBridge: h.installOutcomeBridge,
}));

import {
  __resetPathVisitForTests,
  installEventBridge,
  trackPathVisit,
} from "@/lib/gamification/event-bridge";
import { useHistoryStore } from "@/lib/history/history-store";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { useSonificationStore } from "@/lib/stores/sonification-store";
import type { HistoryEvent } from "@/lib/history/types";

const INPUT_EVENTS = ["click", "pointerover", "keydown", "scroll", "popstate"];

/** A retro format picked, as the history log keeps it. */
const ev = (id: string, format: string) =>
  ({
    id,
    clientEventId: id,
    clientId: "c",
    toolRunId: "r",
    userId: null,
    toolId: "retro",
    action: "format_changed",
    payload: { format },
    isMilestone: false,
    occurredAt: new Date().toISOString(),
    syncedAt: null,
  }) as HistoryEvent;

let detach: () => void = () => {};

beforeEach(() => {
  h.dispatch.mockClear();
  h.ingestToolVisit.mockClear();
  h.detachOutcomes.mockClear();
  h.installOutcomeBridge.mockReset();
  h.installOutcomeBridge.mockReturnValue(h.detachOutcomes);
  __resetPathVisitForTests();
  useHistoryStore.setState({ events: [] });
  useVDnaStore.setState({ counters: {} });
});

afterEach(() => {
  detach();
  vi.restoreAllMocks();
});

describe("installEventBridge", () => {
  it("registers no input listeners and no interval", () => {
    const add = vi.spyOn(window, "addEventListener");
    const docAdd = vi.spyOn(document, "addEventListener");
    const interval = vi.spyOn(window, "setInterval");
    detach = installEventBridge();
    const types = [...add.mock.calls, ...docAdd.mock.calls].map((c) => c[0]);
    for (const t of INPUT_EVENTS) expect(types).not.toContain(t);
    expect(interval).not.toHaveBeenCalled();
  });

  it("leaves history.pushState and replaceState untouched", () => {
    const push = window.history.pushState;
    const replace = window.history.replaceState;
    detach = installEventBridge();
    expect(window.history.pushState).toBe(push);
    expect(window.history.replaceState).toBe(replace);
    window.history.pushState({}, "", "/retro");
    expect(h.ingestToolVisit).not.toHaveBeenCalled();
    detach();
    expect(window.history.pushState).toBe(push);
    window.history.replaceState({}, "", "/");
  });

  it("dispatches nothing on clicks, hovers, keys or scrolling", () => {
    detach = installEventBridge();
    h.dispatch.mockClear();
    const btn = document.createElement("button");
    document.body.appendChild(btn);
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    btn.dispatchEvent(new Event("pointerover", { bubbles: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    window.dispatchEvent(new Event("scroll"));
    btn.remove();
    expect(h.dispatch).not.toHaveBeenCalled();
    expect(useVDnaStore.getState().counters).toEqual({});
  });

  it("no longer marks audio modes in the stripped counters", () => {
    detach = installEventBridge();
    useSonificationStore.setState({ enabled: true, mode: "full" });
    const counters = useVDnaStore.getState().counters;
    expect(counters["audio-modes-used"]).toBeUndefined();
    expect(counters["audio-mode:full"]).toBeUndefined();
    expect(h.dispatch).not.toHaveBeenCalled();
    useSonificationStore.setState({ enabled: false });
  });

  it("still counts distinct retro formats from the history log", () => {
    detach = installEventBridge();
    useHistoryStore.setState({ events: [ev("a", "starfish"), ev("b", "4ls"), ev("c", "4ls")] });
    expect(useVDnaStore.getState().counters["retro-formats-used"]).toBe(2);
    expect(h.dispatch).toHaveBeenCalledWith({ name: "retro-format-used" });
  });

  // A tab that was asleep gets what the others saved one key at a time: the
  // log arrives while this tab still holds its older profile.
  it("doesn't save its older profile when another tab's log arrives before its profile", async () => {
    const PROFILE = "agile-toolkit:vdna";
    const LOG = "agile-toolkit:history";
    const change = (key: string, state: object) => {
      const now = JSON.parse(localStorage.getItem(key)!) as { state: object };
      localStorage.setItem(key, JSON.stringify({ ...now, state: { ...now.state, ...state } }));
    };
    const arrives = (key: string) =>
      window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }));
    await useVDnaStore.persist.rehydrate();
    useVDnaStore.setState({ xp: 10 });
    detach = installEventBridge();
    h.dispatch.mockClear();

    change(PROFILE, { xp: 500, counters: { "retro-formats-used": 1 } });
    change(LOG, { events: [ev("a", "starfish")] });
    const saved = localStorage.getItem(PROFILE);
    arrives(LOG);
    expect(useHistoryStore.getState().events).toHaveLength(1);
    expect(localStorage.getItem(PROFILE)).toBe(saved);
    expect(h.dispatch).not.toHaveBeenCalled();
    arrives(PROFILE);
    expect(useVDnaStore.getState()).toMatchObject({
      xp: 500,
      counters: { "retro-formats-used": 1 },
    });

    // The next format picked here counts on from there.
    useHistoryStore.getState().addEvent(ev("b", "4ls"));
    expect(useVDnaStore.getState().counters["retro-formats-used"]).toBe(2);
    expect(useVDnaStore.getState().xp).toBe(500);
  });

  it("installs the outcome bridge and detaches it", () => {
    detach = installEventBridge();
    expect(h.installOutcomeBridge).toHaveBeenCalledTimes(1);
    detach();
    expect(h.detachOutcomes).toHaveBeenCalledTimes(1);
  });

  it("is idempotent while installed", () => {
    detach = installEventBridge();
    installEventBridge();
    expect(h.installOutcomeBridge).toHaveBeenCalledTimes(1);
  });
});

describe("trackPathVisit", () => {
  it("records a visit for a tool route", () => {
    trackPathVisit("/retro");
    expect(h.ingestToolVisit).toHaveBeenCalledWith("retro");
  });

  it("counts the same path once in a row, and again after leaving", () => {
    trackPathVisit("/retro");
    trackPathVisit("/retro");
    expect(h.ingestToolVisit).toHaveBeenCalledTimes(1);
    trackPathVisit("/planning-poker");
    trackPathVisit("/retro");
    expect(h.ingestToolVisit.mock.calls.map((c) => c[0])).toEqual([
      "retro",
      "planning-poker",
      "retro",
    ]);
  });

  it("ticks the day on every route change, the home page included", () => {
    trackPathVisit("/");
    trackPathVisit("/");
    trackPathVisit("/comics/n001");
    expect(h.dispatch.mock.calls).toEqual([[{ name: "app-active" }], [{ name: "app-active" }]]);
    expect(h.ingestToolVisit).not.toHaveBeenCalled();
    trackPathVisit(null);
    expect(h.dispatch).toHaveBeenCalledTimes(2);
  });

  it("ignores non-tool routes, nested routes, VIP tools and empty paths", () => {
    trackPathVisit("/");
    trackPathVisit("/history");
    trackPathVisit("/retro/room");
    trackPathVisit("/squad-session");
    trackPathVisit(null);
    trackPathVisit("");
    expect(h.ingestToolVisit).not.toHaveBeenCalled();
  });
});
