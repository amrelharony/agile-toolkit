import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderId } from "@/lib/llm/types";

/**
 * Your own AI keys with the site open in two tabs. Every change saves the
 * whole store, so a tab with an older copy wrote a key back that another tab
 * had removed, or had taken off the device; and a "Session only" tab's change
 * deleted the keys another tab keeps on this device.
 *
 * The store under test is one tab. The other tab is what it leaves in
 * localStorage (sessionStorage is each tab's own), with the browser's
 * `storage` event or, for a tab that was asleep, without it.
 */

const KEY = "agile-toolkit:llm";
type Providers = Partial<Record<ProviderId, { apiKey: string; model: string }>>;
const key = (apiKey: string) => ({ apiKey, model: "m" });
const ANTHROPIC = key("sk-ant-one");
const OPENAI = key("sk-two");

const blob = (storageMode: "device" | "session", providers: Providers) =>
  JSON.stringify({
    state: {
      storageMode,
      providers,
      activeProvider: Object.keys(providers)[0] ?? null,
      maxOutputTokens: 1024,
    },
    version: 0,
  });

/** What the other tab leaves on the device. */
function otherTab(value: string | null, { told = true } = {}) {
  if (value === null) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, value);
  if (told) {
    window.dispatchEvent(
      new StorageEvent("storage", { key: KEY, newValue: value, storageArea: localStorage })
    );
  }
}

/** This tab, opened now. */
async function openTab() {
  vi.resetModules();
  const { useLlmStore } = await import("@/lib/stores/llm-store");
  await useLlmStore.persist.rehydrate();
  return useLlmStore;
}

const onDevice = () => localStorage.getItem(KEY) ?? "";
const savedOnDevice = () =>
  (JSON.parse(localStorage.getItem(KEY) ?? "null") as { state: { providers: Providers } } | null)
    ?.state.providers;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("a key removed in another tab", () => {
  for (const told of [true, false]) {
    it(`stays removed after this tab's next change${told ? "" : ", when it missed the news"}`, async () => {
      localStorage.setItem(KEY, blob("device", { anthropic: ANTHROPIC, openai: OPENAI }));
      const tab = await openTab();
      otherTab(blob("device", { openai: OPENAI }), { told });
      if (told) expect(tab.getState().providers).toEqual({ openai: OPENAI });
      tab.getState().setMaxOutputTokens(2000);
      expect(savedOnDevice()).toEqual({ openai: OPENAI });
      expect(tab.getState()).toMatchObject({
        providers: { openai: OPENAI },
        activeProvider: "openai",
        maxOutputTokens: 2000,
      });
      tab.getState().setProvider("mistral", "sk-three", "m");
      expect(Object.keys(savedOnDevice() ?? {})).toEqual(["openai", "mistral"]);
    });

    it(`never comes back to the device once taken off it${told ? "" : ", when this tab missed the news"}`, async () => {
      localStorage.setItem(KEY, blob("device", { anthropic: ANTHROPIC }));
      const tab = await openTab();
      // The other tab chose "Session only": the keys are in that tab alone.
      otherTab(null, { told });
      tab.getState().setMaxOutputTokens(2000);
      tab.getState().setStorageMode("device");
      expect(onDevice()).not.toContain("sk-ant-one");
      expect(sessionStorage.getItem(KEY) ?? "").not.toContain("sk-ant-one");
      expect(tab.getState().providers).toEqual({});
    });
  }

  it("doesn't write anything while it takes the other tab's change", async () => {
    localStorage.setItem(KEY, blob("device", { anthropic: ANTHROPIC }));
    const tab = await openTab();
    otherTab(null);
    expect(tab.getState().providers).toEqual({});
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});

describe('a tab in "Session only" mode', () => {
  it("leaves the keys another tab keeps on the device alone, and keeps its own to itself", async () => {
    const tab = await openTab();
    tab.getState().setProvider("openai", "sk-two", "m");
    otherTab(blob("device", { anthropic: ANTHROPIC }));
    expect(tab.getState()).toMatchObject({ storageMode: "session", providers: { openai: OPENAI } });
    tab.getState().setMaxOutputTokens(2000);
    expect(savedOnDevice()).toEqual({ anthropic: ANTHROPIC });
    expect(onDevice()).not.toContain("sk-two");
    expect(sessionStorage.getItem(KEY)).not.toContain("sk-ant-one");
    // The other tab takes its keys off the device: this tab's stay.
    otherTab(null);
    expect(tab.getState().providers).toEqual({ openai: OPENAI });
  });

  it("removes its key from the device too, where another tab saved the same one", async () => {
    const tab = await openTab();
    tab.getState().setProvider("openai", "sk-two", "m");
    otherTab(blob("device", { openai: OPENAI, anthropic: ANTHROPIC }));
    tab.getState().removeProvider("openai");
    expect(savedOnDevice()).toEqual({ anthropic: ANTHROPIC });
    // Another key of the same provider is the other tab's own.
    tab.getState().setProvider("anthropic", "sk-ant-mine", "m");
    tab.getState().removeProvider("anthropic");
    expect(savedOnDevice()).toEqual({ anthropic: ANTHROPIC });
  });

  it('switched to "This device" adds its keys to the ones saved there', async () => {
    const tab = await openTab();
    tab.getState().setProvider("openai", "sk-two", "m");
    otherTab(blob("device", { anthropic: ANTHROPIC }));
    tab.getState().setStorageMode("device");
    expect(savedOnDevice()).toEqual({ anthropic: ANTHROPIC, openai: OPENAI });
    expect(tab.getState()).toMatchObject({
      providers: { anthropic: ANTHROPIC, openai: OPENAI },
      activeProvider: "openai",
    });
    expect(sessionStorage.getItem(KEY)).toBeNull();
    // And back: nothing is left on the device.
    tab.getState().setStorageMode("session");
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toContain("sk-two");
  });
});

it("keeps a key the full storage refused, rather than take an older copy over it", async () => {
  localStorage.setItem(KEY, blob("device", { anthropic: ANTHROPIC }));
  const tab = await openTab();
  const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  tab.getState().setProvider("openai", "sk-two", "m");
  tab.getState().setMaxOutputTokens(2000);
  expect(tab.getState().providers).toEqual({ anthropic: ANTHROPIC, openai: OPENAI });
  full.mockRestore();
  tab.getState().setMaxOutputTokens(3000);
  expect(savedOnDevice()).toEqual({ anthropic: ANTHROPIC, openai: OPENAI });
});
