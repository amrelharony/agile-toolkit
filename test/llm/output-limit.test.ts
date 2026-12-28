/**
 * The output-token limit: new users start at 16,000 (the current models think
 * first, and that counts), the setting goes up to 64,000, and a limit saved
 * earlier stays as it is, except the old default when the model changes.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { useLlmStore } from "@/lib/stores/llm-store";

const KEY = "agile-toolkit:llm";
const limit = () => useLlmStore.getState().maxOutputTokens;

beforeEach(() => {
  // The reset writes a copy of its own, so the storage is cleared after it.
  useLlmStore.setState(useLlmStore.getInitialState(), true);
  window.localStorage.removeItem(KEY);
  window.sessionStorage.removeItem(KEY);
});

describe("the output-token limit", () => {
  it("starts at 16,000", () => {
    expect(limit()).toBe(16_000);
  });

  it("goes from 64 to 64,000", () => {
    const set = useLlmStore.getState().setMaxOutputTokens;
    set(25_000);
    expect(limit()).toBe(25_000);
    set(1_000_000);
    expect(limit()).toBe(64_000);
    set(-5);
    expect(limit()).toBe(64);
    set(Number.NaN);
    expect(limit()).toBe(64);
  });

  it("leaves a saved key, model and limit alone", async () => {
    const saved = {
      storageMode: "device",
      activeProvider: "openai",
      providers: { openai: { apiKey: "not-a-key", model: "gpt-5-mini" } },
      maxOutputTokens: 1024,
    };
    window.localStorage.setItem(KEY, JSON.stringify({ state: saved, version: 0 }));
    await useLlmStore.persist.rehydrate();
    expect(useLlmStore.getState()).toMatchObject(saved);
  });
});

describe("the old default of 1,024", () => {
  const { setProvider, setActiveProvider, setMaxOutputTokens } = useLlmStore.getState();
  /** A key saved before the default rose, and the limit saved with it. */
  const saved = (maxOutputTokens: number) =>
    useLlmStore.setState({
      activeProvider: "openai",
      providers: {
        openai: { apiKey: "not-a-key", model: "gpt-4.1" },
        gemini: { apiKey: "not-a-key", model: "gemini-3.8-flash" },
      },
      maxOutputTokens,
    });

  it("goes to 16,000 with the first change of model", () => {
    saved(1024);
    setProvider("openai", "not-a-key", "gpt-6-luna");
    expect(limit()).toBe(16_000);

    saved(1024);
    setActiveProvider("gemini");
    expect(limit()).toBe(16_000);

    // A first key for another vendor.
    saved(1024);
    setProvider("anthropic", "not-a-key", "claude-haiku-5-5");
    expect(limit()).toBe(16_000);
  });

  it("stays while the model does", () => {
    saved(1024);
    setProvider("openai", "another-key", "gpt-4.1");
    setActiveProvider("openai");
    expect(limit()).toBe(1024);
  });

  it("stays when the user typed it since", () => {
    saved(1024);
    setMaxOutputTokens(1024);
    setProvider("openai", "not-a-key", "gpt-6-luna");
    setActiveProvider("gemini");
    expect(limit()).toBe(1024);
  });

  it("is the only limit that moves", () => {
    for (const n of [64, 1_023, 1_025, 2_000, 64_000]) {
      saved(n);
      setProvider("openai", "not-a-key", "gpt-6-luna");
      setActiveProvider("gemini");
      expect(limit()).toBe(n);
    }
  });
});
