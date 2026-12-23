/**
 * Saving a big workspace: written at a pause, not sixty times a second as
 * a note is dragged, and never lost with the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StateStorage } from "zustand/middleware";
import {
  MAX_WAIT_MS,
  PAUSE_MS,
  SLOW_WRITE_MS,
  flushPacedWrites,
  pacedJSONStorage,
} from "@/lib/stores/paced-storage";
import { forgetLocalDataInMemory } from "@/lib/utils/local-data-resets";

type State = { n: number };
let map: Map<string, string>;
let writes: number;
/** What one write takes on this phone, ms. */
let cost: number;
let clock: number;

const storage: StateStorage = {
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => {
    writes += 1;
    clock += cost;
    map.set(k, v);
  },
  removeItem: (k) => void map.delete(k),
};
const make = () =>
  pacedJSONStorage<State>(
    () => storage,
    () => clock
  );
const value = (n: number) => ({ state: { n }, version: 1 });
const stored = () => (map.has("w") ? (JSON.parse(map.get("w")!).state as State).n : null);
const pass = (ms: number) => {
  clock += ms;
  vi.advanceTimersByTime(ms);
};
const visibility = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  map = new Map();
  writes = 0;
  cost = SLOW_WRITE_MS * 5;
  clock = 1_000;
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, "visibilityState");
  window.dispatchEvent(new Event("pageshow"));
});

describe("a store that writes quickly", () => {
  it("is saved at each change, as ever", () => {
    cost = 0;
    const s = make();
    for (let n = 1; n <= 5; n++) {
      s.setItem("w", value(n));
      expect(stored()).toBe(n);
    }
    expect(s.getItem("w")).toEqual(value(5));
  });
});

describe("a store that takes a phone long to write", () => {
  it("is saved once changes pause", () => {
    const s = make();
    s.setItem("w", value(1));
    for (let n = 2; n <= 20; n++) {
      s.setItem("w", value(n));
      pass(16);
    }
    expect(writes).toBe(1);
    pass(PAUSE_MS);
    expect(writes).toBe(2);
    expect(stored()).toBe(20);
  });

  it("is saved every so often through a long drag", () => {
    const s = make();
    s.setItem("w", value(1));
    for (let n = 2; n * 16 <= MAX_WAIT_MS * 2; n++) {
      s.setItem("w", value(n));
      pass(16);
    }
    expect(writes).toBeGreaterThanOrEqual(2);
    expect(writes).toBeLessThanOrEqual(4);
  });

  it("is saved as the page hides or closes, and from then at each change", () => {
    const s = make();
    s.setItem("w", value(1));
    s.setItem("w", value(2));
    visibility("hidden");
    expect(stored()).toBe(2);
    // A draft saved by a listener that runs after this one.
    s.setItem("w", value(3));
    expect(stored()).toBe(3);
    visibility("visible");
    s.setItem("w", value(4));
    expect(stored()).toBe(3);
    window.dispatchEvent(new Event("pagehide"));
    expect(stored()).toBe(4);
  });

  it("is read back with what waits in it, unless another tab wrote since", () => {
    const s = make();
    s.setItem("w", value(1));
    s.setItem("w", value(2));
    expect(s.getItem("w")).toEqual(value(2));
    s.setItem("w", value(3));
    map.set("w", JSON.stringify(value(50)));
    expect(s.getItem("w")).toEqual(value(50));
    pass(MAX_WAIT_MS);
    expect(stored()).toBe(50);
  });

  it("can be asked to write now, for a backup", () => {
    const s = make();
    s.setItem("w", value(1));
    s.setItem("w", value(2));
    flushPacedWrites();
    expect(stored()).toBe(2);
  });

  it("writes nothing over data that was cleared or restored", () => {
    const s = make();
    s.setItem("w", value(1));
    s.setItem("w", value(2));
    forgetLocalDataInMemory("cleared");
    map.set("w", JSON.stringify(value(9)));
    pass(MAX_WAIT_MS);
    visibility("hidden");
    expect(stored()).toBe(9);
  });
});
