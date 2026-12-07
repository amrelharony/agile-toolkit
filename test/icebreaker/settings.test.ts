import { beforeEach, describe, expect, it } from "vitest";
import * as lib from "@/lib/icebreaker/settings";
import * as libStore from "@/lib/icebreaker/settings-store";
import * as page from "@/app/(tools)/icebreaker/store";
import { startIcebreakerTimer, stopIcebreakerTimer } from "@/app/(tools)/icebreaker/timer";
import { icebreakers } from "@/lib/constants/icebreakers";
import { useDockTimer } from "@/lib/timer/dock-timer";

/**
 * The Ice Breaker's settings moved into lib/icebreaker (pure normalisers in
 * ./settings, the store in ./settings-store) so Amr's actions can read them;
 * the page's store.ts re-exports every name, and the normalisers behave as
 * they did.
 */

const ib = (id: string) => icebreakers.find((x) => x.id === id)!;

beforeEach(() => {
  localStorage.clear();
  useDockTimer.setState({ timer: null });
  libStore.useIcebreakerSettings.setState({ favorites: [], used: [], hideRecent: false });
});

describe("the moved settings", () => {
  it("are the same functions and store through the page's store.ts", () => {
    expect(page.normalizeSettings).toBe(lib.normalizeSettings);
    expect(page.normalizeFavorites).toBe(lib.normalizeFavorites);
    expect(page.normalizeUses).toBe(lib.normalizeUses);
    expect(page.isIcebreakerId).toBe(lib.isIcebreakerId);
    expect(page.MAX_USES).toBe(lib.MAX_USES);
    expect(page.SETTINGS_INITIAL).toBe(lib.SETTINGS_INITIAL);
    expect(page.useIcebreakerSettings).toBe(libStore.useIcebreakerSettings);
    expect(page.updateFavorites).toBe(libStore.updateFavorites);
    expect(page.updateUses).toBe(libStore.updateUses);
    expect(lib.ICEBREAKER_SETTINGS_STORE_KEY).toBe("agile-toolkit:icebreaker");
  });

  it("normalise as before", () => {
    expect(lib.normalizeSettings(undefined)).toEqual({
      favorites: [],
      used: [],
      hideRecent: false,
    });
    expect(lib.normalizeSettings({ favorites: ["q-1", "nope", "q-1"], hideRecent: true })).toEqual({
      favorites: ["q-1"],
      used: [],
      hideRecent: true,
    });
    const used = lib.normalizeUses([
      { id: "a", icebreakerId: "q-1", usedAt: "2026-10-01T09:00:00.000Z", minutes: 10 },
      { id: "b", icebreakerId: "gone", usedAt: "2026-10-02T09:00:00.000Z", minutes: 5 },
      { id: "c", icebreakerId: "q-2", usedAt: "2026-10-03T09:00:00.000Z", minutes: -1 },
    ]);
    expect(used.map((u) => [u.id, u.minutes])).toEqual([
      ["c", 0],
      ["a", 10],
    ]);
  });

  it("read the store clean, and change it from the clean lists", async () => {
    libStore.useIcebreakerSettings.setState({
      favorites: ["q-1", "zz"] as string[],
      hideRecent: "yes" as unknown as boolean,
    });
    expect(libStore.readIcebreakerSettings()).toEqual({
      favorites: ["q-1"],
      used: [],
      hideRecent: false,
    });
    libStore.updateFavorites((list) => [...list, "q-2", "q-2"]);
    expect(libStore.useIcebreakerSettings.getState().favorites).toEqual(["q-1", "q-2"]);
    await expect(libStore.hydrateIcebreakerSettings()).resolves.toBeUndefined();
  });
});

describe("the activity's timer", () => {
  it("keeps the two-argument call and takes a game's own length", () => {
    expect(startIcebreakerTimer(ib("q-1"), 1_000)).toEqual({ ok: true });
    expect(useDockTimer.getState().timer?.totalSeconds).toBe(600);
    stopIcebreakerTimer();
    expect(startIcebreakerTimer(ib("q-1"), 1_000, { minutes: 20 })).toEqual({ ok: true });
    expect(useDockTimer.getState().timer).toMatchObject({
      label: "Two Truths and a Lie",
      href: "/icebreaker",
      totalSeconds: 1200,
      endsAt: 1_201_000,
    });
    stopIcebreakerTimer();
    // A nonsense length falls back to the catalog's.
    startIcebreakerTimer(ib("q-1"), 1_000, { minutes: -3 });
    expect(useDockTimer.getState().timer?.totalSeconds).toBe(600);
    stopIcebreakerTimer();
  });
});
