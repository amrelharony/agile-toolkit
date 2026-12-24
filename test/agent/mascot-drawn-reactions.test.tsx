/**
 * How a drawn reaction takes over from today's (engine/reaction-clips.ts), tried
 * with every reaction sheet in the manifest, as it will be once they are all back:
 * never half way through a gesture, never at the price of a wait when today's can
 * play, and never by a download on a slow or saving connection.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import spec from "../../docs/mascot/reaction-sheets.json";

vi.mock("@/components/agent/mascot/mascot-packs", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/agent/mascot/mascot-packs")>();
  const { default: sheets } = await import("../../docs/mascot/reaction-sheets.json");
  const PACKS: Record<string, unknown> = { ...real.PACKS };
  const FRAMES: Record<string, unknown> = { ...real.FRAMES };
  for (const s of sheets.sheets) {
    PACKS[s.pack] = {
      src: `/mascot/amr-${s.pack}.00000000.webp`,
      src2x: `/mascot/amr-${s.pack}@2x.00000000.webp`,
      frames: 8,
      bytes: 1,
      bytes2x: 1,
    };
    s.slots.forEach((x, i) => (FRAMES[x.id] = [s.pack, i]));
  }
  return { ...real, PACKS, FRAMES };
});

// The day's own scenes (a holiday, the hour, the weather) would play in between.
vi.mock("@/components/agent/mascot/engine/interactions/context", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/components/agent/mascot/engine/interactions/context")>();
  const quiet = () => {};
  return {
    ...real,
    installContextSenses: () =>
      new Proxy({}, { get: () => quiet }) as ReturnType<typeof real.installContextSenses>,
  };
});

vi.mock("@/lib/agent/mascot/mind", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/agent/mascot/mind")>();
  return { ...real, takeArrival: vi.fn(real.takeArrival) };
});

import MascotSprite from "@/components/agent/mascot/mascot-sprite";
import { ACT_UPGRADES } from "@/components/agent/mascot/engine/reaction-clips";
import { clipMs, type Clip } from "@/components/agent/mascot/engine/clips";
import { createReactionFx } from "@/components/agent/mascot/engine/reactions";
import {
  actVersion,
  ahead,
  chooseShot,
  holdVersion,
  microVersion,
  reactionPlays,
  reactionSeconds,
  type ShotInput,
} from "@/components/agent/mascot/engine/sprite-poses";
import type { PackId } from "@/components/agent/mascot/mascot-packs";
import {
  AHA_AFTER_MS,
  GOODBYE_EVERY_MS,
  HANG_ON_MS,
  MAX_SIGNS,
  PASS_TIME_MS,
  __resetGoodbyeForTests,
  createAnswerWait,
  sayGoodbye,
} from "@/lib/agent/mascot/drawn-moments";
import { noteTrouble, resetCompanion } from "@/lib/agent/mascot/companion";
import { takeArrival } from "@/lib/agent/mascot/mind";
import { useMascotStore } from "@/lib/agent/mascot/store";

const isDrawnPack = (p: PackId) => /^r\d\d$/.test(p);
const all = () => true;
const none = () => false;
const onlyToday = (p: PackId) => !isDrawnPack(p);
const input = { reducedMotion: false, ready: all };

describe("picking a version", () => {
  it("plays the drawn one once it's loaded, for a clip and for a live row alike", () => {
    expect(actVersion("poke", input).clip?.name).toBe("drawn:poke");
    expect(actVersion("wave", input).clip?.name).toBe("drawn:wave");
    expect(actVersion("dizzy", input).clip?.name).toBe("dizzy"); // no drawn version
  });

  it("plays today's while the drawn one is fetched for the next time", () => {
    expect(actVersion("poke", { ...input, ready: onlyToday })).toMatchObject({
      clip: { name: "poke" },
      want: ["r05"],
    });
    // A live-sheet row is always there.
    expect(actVersion("wave", { ...input, ready: none })).toEqual({
      clip: undefined,
      want: ["r06"],
    });
  });

  it("waits for the drawn one when today's isn't loaded either: one download, not two", () => {
    expect(actVersion("bow", { ...input, ready: none })).toMatchObject({
      clip: { name: "drawn:bow" },
      want: [],
    });
  });

  it("downloads nothing to look better on a slow or saving connection", () => {
    const frugal = { ...input, ready: none, frugal: true };
    expect(actVersion("wave", frugal)).toEqual({ clip: undefined, want: [] });
    expect(actVersion("bow", frugal)).toMatchObject({ clip: { name: "bow" }, want: [] });
  });

  it("doesn't wait for a drawn one that can't be fetched", () => {
    const failed = (p: PackId) => p === ("r19" as PackId);
    expect(actVersion("bow", { ...input, ready: none, failed })).toMatchObject({
      clip: { name: "bow" },
      want: ["r19"], // it may be fetched again later
    });
    // With nothing of today's to show, there is only the drawn one.
    expect(
      actVersion("goodbye", { ...input, ready: none, failed: (p) => p === ("r04" as PackId) }).clip
        ?.name
    ).toBe("drawn:goodbye");
  });

  it("keeps today's still under reduced motion", () => {
    const still = { ...input, reducedMotion: true };
    expect(actVersion("poke", still)).toMatchObject({ clip: { name: "poke" }, want: [] });
    expect(holdVersion("sitting", still).clip?.name).toBe("hold.sitting");
    // A moment that has nothing else to show gets its own still.
    expect(actVersion("goodbye", still).clip?.name).toBe("drawn:goodbye");
  });

  it("does the same for held poses and the idle quirks", () => {
    expect(holdVersion("sitting", input).clip?.name).toBe("drawn:hold.sitting");
    expect(holdVersion("watching", { ...input, ready: onlyToday })).toMatchObject({
      clip: { name: "hold.watching" },
      want: ["r10"],
    });
    expect(microVersion("smirk", all)?.name).toBe("drawn:micro.smirk");
    expect(microVersion("smirk", onlyToday)).toBeUndefined();
    expect(microVersion("wideEyes", all)).toBeUndefined();
  });

  it("times a reaction by the version picked, and shows that one", () => {
    const drawn = ACT_UPGRADES.wave as Clip;
    expect(reactionSeconds("wave")).toBeCloseTo(2);
    expect(reactionSeconds("wave", 1, drawn)).toBeCloseTo(clipMs(drawn) / 1000);
    const calm: ShotInput = {
      drag: null,
      reaction: "wave",
      micro: null,
      talking: false,
      look: null,
      reducedMotion: false,
      speed: 1,
      ready: all,
    };
    expect(chooseShot(calm).key).toMatch(/^waving/);
    expect(chooseShot({ ...calm, act: drawn }).key).toBe("clip:drawn:wave");
  });

  it("lets every new moment play, and lists what to fetch ahead", () => {
    for (const r of ["goodbye", "hangOn", "passTime", "aha", "offline"] as const) {
      expect(reactionPlays(r), r).toBe(true);
    }
    expect(ahead("near")).toEqual(["r03", "r05", "r09"]);
  });
});

describe("the idle quirks", () => {
  it("hold their own drawing for its own time", () => {
    const fx = createReactionFx({
      queueReaction: () => {},
      setBreathTarget: () => {},
      drawn: (name) => microVersion(name, all),
    });
    fx.triggerMicroExpression("smirk", 10);
    expect(fx.activeMicroExpression(10.5)?.clip?.name).toBe("drawn:micro.smirk");
    expect(fx.activeMicroExpression(11.3)).toBeNull();
  });
});

describe("<MascotSprite /> with the reaction sheets in", () => {
  type FakeImage = { onload: (() => void) | null; onerror: (() => void) | null; src: string };
  let images: FakeImage[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    // An afternoon: the day's first visit before eleven ends in a morning stretch.
    vi.setSystemTime(new Date(2026, 11, 24, 14));
    useMascotStore.getState().reset();
    images = [];
    vi.stubGlobal(
      "Image",
      class {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        src = "";
        constructor() {
          images.push(this);
        }
      }
    );
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    useMascotStore.getState().reset();
  });

  const load = (pattern: RegExp) =>
    act(() => images.filter((i) => pattern.test(i.src)).forEach((i) => i.onload?.()));
  const asked = (pattern: RegExp) => images.filter((i) => pattern.test(i.src)).length;
  const shotOf = (c: HTMLElement) =>
    c.querySelector<HTMLElement>("[data-amr-shot]")!.dataset.amrShot;

  const fail = (pattern: RegExp) =>
    act(() => images.filter((i) => pattern.test(i.src)).forEach((i) => i.onerror?.()));

  function mount() {
    const utils = render(<MascotSprite />);
    act(() => images[0].onload?.());
    act(() => {
      vi.advanceTimersByTime(400);
    });
    load(/amr-(faces|touch|lifted)/);
    return utils;
  }

  it("answers with today's at once, never swaps it half way, and plays the drawn one next time", () => {
    const { container } = mount();
    act(() => useMascotStore.getState().queueReaction("poke"));
    expect(shotOf(container)).toBe("clip:poke");
    expect(asked(/amr-r05/)).toBe(1);

    act(() => vi.advanceTimersByTime(300));
    load(/amr-r05/);
    act(() => vi.advanceTimersByTime(100));
    expect(shotOf(container)).toBe("clip:poke");
    act(() => vi.advanceTimersByTime(1200));
    expect(shotOf(container)).toMatch(/^idle/);

    act(() => useMascotStore.getState().queueReaction("poke"));
    expect(shotOf(container)).toBe("clip:drawn:poke");
    act(() => vi.advanceTimersByTime(clipMs(ACT_UPGRADES.poke as Clip) - 50));
    expect(shotOf(container)).toBe("clip:drawn:poke");
    act(() => vi.advanceTimersByTime(100));
    expect(shotOf(container)).toMatch(/^idle/);
    expect(asked(/amr-r05/)).toBe(1);
  });

  it("keeps a held pose as it started for as long as it's held", () => {
    const { container } = mount();
    act(() => useMascotStore.getState().setHold("watching", true));
    load(/amr-page/);
    load(/amr-r10/);
    const first = shotOf(container);
    expect(first).toMatch(/watching$/);
    act(() => vi.advanceTimersByTime(3000));
    expect(shotOf(container)).toBe(first);
    act(() => useMascotStore.getState().setHold("watching", false));
    act(() => useMascotStore.getState().setHold("watching", true));
    expect(shotOf(container)).toBe("clip:drawn:hold.watching");
  });

  it("goes back to today's held pose when the drawn one can't be fetched", () => {
    const { container } = mount();
    act(() => useMascotStore.getState().setHold("watching", true));
    expect(shotOf(container)).toMatch(/^waiting/); // neither is in yet: the drawn one is awaited
    fail(/amr-r10/);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    load(/amr-page/);
    expect(shotOf(container)).toBe("clip:hold.watching");
  });

  it("opens his arms to someone back after days, whose sheet is fetched before he does", () => {
    vi.mocked(takeArrival).mockReturnValueOnce({ kind: "back", daysAway: 6 } as ReturnType<
      typeof takeArrival
    >);
    const { container } = mount();
    expect(asked(/amr-r06/)).toBe(1);
    load(/amr-r06/);
    const seen: (string | undefined)[] = [];
    for (let i = 0; i < 30; i++) {
      act(() => {
        vi.advanceTimersByTime(100);
      });
      seen.push(shotOf(container));
    }
    expect(seen).toContain("clip:drawn:welcome");
  });

  it("stops asking for a moment as soon as the wait is over, however it ended", () => {
    const { container } = mount();
    const m = () => useMascotStore.getState();
    act(() => {
      m().setAwaiting(true);
      m().queueReaction("hangOn");
    });
    load(/amr-r03/);
    expect(shotOf(container)).toBe("clip:drawn:hangOn");
    expect(m().acting).toBe("hangOn");
    act(() => m().queueReaction("concerned"));
    act(() => m().setAwaiting(false)); // an error, Stop, or a card for the visitor
    expect(m().acting).toBe("concerned");
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(m().acting).toBeNull();
    act(() => m().queueReaction("passTime")); // too late to be of any use
    expect(m().acting).toBeNull();
  });

  it("breaks off passing the time for something that happens meanwhile", () => {
    mount();
    const m = () => useMascotStore.getState();
    act(() => {
      m().setAwaiting(true);
      m().queueReaction("passTime");
    });
    expect(m().acting).toBe("passTime");
    act(() => m().queueReaction("headShake")); // a tool failed, and the turn goes on
    expect(m().acting).toBe("headShake");
  });

  it("fetches the most-seen sheets once the page has settled, and not when data is being saved", () => {
    mount();
    expect(asked(/amr-r\d\d/)).toBe(0);
    act(() => {
      vi.advanceTimersByTime(21_000);
    });
    expect(asked(/amr-r(01|02|04|13)/)).toBe(4);
  });

  it("leaves the reaction sheets alone when the visitor saves data", () => {
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), { connection: { saveData: true } })
    );
    const { container } = mount();
    act(() => {
      vi.advanceTimersByTime(21_000);
    });
    act(() => useMascotStore.getState().queueReaction("poke"));
    expect(shotOf(container)).toBe("clip:poke");
    expect(asked(/amr-r\d\d/)).toBe(0);
  });
});

describe("the moments he used to let pass", () => {
  const queue = () => useMascotStore.getState().reactionQueue;
  const take = () => useMascotStore.getState().dequeueReaction();

  beforeEach(() => {
    vi.useFakeTimers();
    useMascotStore.getState().reset();
    useMascotStore.getState().setReady(true);
    __resetGoodbyeForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
    useMascotStore.getState().reset();
  });

  it("asks for a moment, passes the time, and stops at some point", () => {
    const wait = createAnswerWait();
    wait.quiet(true);
    vi.advanceTimersByTime(HANG_ON_MS - 1);
    expect(queue()).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(take()).toBe("hangOn");
    const rest = [];
    for (let i = 0; i < MAX_SIGNS + 2; i++) {
      vi.advanceTimersByTime(PASS_TIME_MS);
      rest.push(take());
    }
    expect(rest).toEqual([
      "passTime",
      "passTime",
      "hangOn",
      "passTime",
      undefined,
      undefined,
      undefined,
    ]);
    wait.dispose();
  });

  it("starts counting again when a tool answers", () => {
    const wait = createAnswerWait();
    wait.quiet(true);
    vi.advanceTimersByTime(HANG_ON_MS - 500);
    wait.sign();
    vi.advanceTimersByTime(HANG_ON_MS - 500);
    expect(queue()).toEqual([]);
    wait.dispose();
  });

  it("lights up when the words come after a wait, and not when they come at once", () => {
    const wait = createAnswerWait();
    wait.quiet(true);
    vi.advanceTimersByTime(1000);
    wait.answered();
    expect(queue()).toEqual([]);
    wait.quiet(true);
    vi.advanceTimersByTime(AHA_AFTER_MS);
    wait.answered();
    expect(queue()).toEqual(["aha"]);
    vi.advanceTimersByTime(60_000);
    expect(queue()).toEqual(["aha"]);
  });

  it("doesn't light up over words that follow a failure", () => {
    const wait = createAnswerWait();
    wait.quiet(true);
    vi.advanceTimersByTime(AHA_AFTER_MS);
    noteTrouble();
    wait.answered();
    expect(queue()).toEqual([]);
    resetCompanion();
  });

  it("marks the wait while it lasts", () => {
    const awaiting = () => useMascotStore.getState().awaiting;
    const wait = createAnswerWait();
    wait.quiet(true);
    expect(awaiting()).toBe(true);
    wait.quiet(false);
    expect(awaiting()).toBe(false);
    wait.quiet(true);
    wait.dispose();
    expect(awaiting()).toBe(false);
  });

  it("lets a goodbye go when he's in the middle of something", () => {
    useMascotStore.getState().setActing("dance");
    expect(sayGoodbye("escape", false, 10_000_000)).toBe(false);
    useMascotStore.getState().setActing(null);
    expect(sayGoodbye("escape", false, 10_000_001)).toBe(true);
  });

  it("says goodbye when the panel is shut by hand, once in a while, and never while he works", () => {
    const now = 10_000_000;
    expect(sayGoodbye("close-button", true, now)).toBe(false);
    expect(sayGoodbye("navigate", false, now)).toBe(false);
    expect(sayGoodbye("toggle", false, now)).toBe(false); // a tap on him has its own answer
    expect(sayGoodbye("escape", false, now)).toBe(true);
    expect(take()).toBe("goodbye");
    expect(sayGoodbye("escape", false, now + GOODBYE_EVERY_MS - 1)).toBe(false);
    expect(sayGoodbye("close-button", false, now + GOODBYE_EVERY_MS)).toBe(true);
  });
});

it("mocks every sheet of the spec", () => {
  expect(spec.sheets).toHaveLength(20);
});
