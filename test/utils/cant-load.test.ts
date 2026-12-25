import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const error = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/toast", () => ({ toast: { error } }));

import { cantLoad } from "@/lib/utils/cant-load";

describe("cantLoad", () => {
  beforeEach(() => {
    error.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const code = (arrives: boolean): Promise<{ build: () => string }> =>
    arrives
      ? Promise.resolve({ build: () => "made" })
      : Promise.reject(new Error("Loading chunk 1 failed."));

  it("says the code a button needs didn't arrive, and what to do", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const got = await code(false).catch(cantLoad("the example"));
    expect(got).toBeUndefined();
    expect(error).toHaveBeenCalledWith(
      "Couldn't load the example. Check your connection and try again.",
      { id: "cant-load-the example" }
    );
  });

  it("says offline when the browser knows it is", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await code(false).catch(cantLoad("the example"));
    expect(error.mock.calls[0]?.[0]).toBe(
      "Couldn't load the example: you're offline. Try again once you're back online."
    );
  });

  it("stays out of the way when the code arrives", async () => {
    const got = await code(true).catch(cantLoad("the example"));
    expect(got?.build()).toBe("made");
    expect(error).not.toHaveBeenCalled();
  });
});
