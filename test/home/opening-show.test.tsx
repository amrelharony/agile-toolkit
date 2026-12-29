import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

/**
 * Home's opening on a page that is used meanwhile (components/home/opening/opening-show):
 * scrolled, turned, left behind in another tab, offline. Whatever happens, there is one Amr
 * and he can be had: never on a stage nobody looks at, never gone.
 */

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { OpeningShow, __forgetOpeningForTests } from "@/components/home/opening/opening-show";
import {
  __resetStageForTests,
  amrOnStage,
  friendsOnStage,
  mountCorner,
  takeExit,
  type StageSpot,
} from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { HOME_HERO } from "@/lib/ink/drawings/scenes/home-hero";
import { OPENING_KEY } from "@/lib/theme/opening-boot";

// ── A page whose clock, pictures and scrolling the test moves by hand ────────

let now = 0;
let hidden = false;
let width = 420;
let shows = 1;
let frames = 0;
let frameId = 0;
let asked: string[] = [];
let fails: (src: string) => boolean = () => false;
/** What the canvas has on it. */
let onCanvas: { src: string; sx: number; sy: number }[] = [];
let seen: (entries: { intersectionRatio: number }[]) => void = () => {};
let resized: () => void = () => {};
const waiting = new Map<number, FrameRequestCallback>();
const PICTURE_MS = 20;

class Picture {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = "";
  private from = "";
  set src(src: string) {
    this.from = src;
    asked.push(src);
    setTimeout(() => (fails(src) ? this.onerror?.() : this.onload?.()), PICTURE_MS);
  }
  get src() {
    return this.from;
  }
  decode = () => Promise.resolve();
}
const canvas = new Proxy({} as Record<string | symbol, unknown>, {
  get: (kept, key) => {
    if (key === "drawImage")
      return (img: Picture, sx: number, sy: number) => onCanvas.push({ src: img.src, sx, sy });
    if (key === "clearRect") return () => (onCanvas = []);
    return kept[key] ?? (() => {});
  },
  set: (kept, key, value) => {
    kept[key] = value;
    return true;
  },
});

/** What the visitor gets next. Pictures are kept as long as the page: a test about fetching
    them takes one that no other test has had. */
const dealNext = (next: string) =>
  localStorage.setItem(OPENING_KEY, JSON.stringify({ next, place: "room", left: [] }));
/** Time goes by, a screen's frame at a time. */
async function wait(ms: number) {
  await act(async () => {
    // A place's drawing is code of its own, and comes in its own time.
    await vi.dynamicImportSettled();
    for (let t = 0; t < ms; t += 16) {
      now += 16;
      await vi.advanceTimersByTimeAsync(16);
      if (hidden) continue;
      const due = Array.from(waiting.values());
      waiting.clear();
      frames += due.length;
      due.forEach((fn) => fn(now));
    }
  });
}
/** Until something is so; a scene is over in half a minute at most. */
async function until(so: () => boolean, ms = 40_000) {
  for (let t = 0; t < ms && !so(); t += 200) await wait(200);
  expect(so()).toBe(true);
}
/** The visitor scrolls, and this share of the panel is left to see. */
const scrollTo = (y: number, share: number) =>
  act(() => {
    (window as { scrollY: number }).scrollY = y;
    shows = share;
    seen([{ intersectionRatio: share }]);
  });
const openPanel = () => act(() => useMascotStore.setState({ panel: "main" as never }));
const mode = () => document.querySelector("[data-opening-mode]")?.getAttribute("data-opening-mode");
const button = () => screen.getByRole("button");
const press = () => act(() => button().click());
const code = () => document.querySelector("[data-opening-code]")?.getAttribute("data-opening-code");
const friends = () => Array.from(document.querySelectorAll<HTMLElement>("[data-opening-friend]"));
const pointer = (on: Element, type: string, x: number, y: number, kind = "touch") =>
  act(() => {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });
    on.dispatchEvent(Object.assign(event, { pointerType: kind, pointerId: 1 }));
  });
/** His corner comes for him, as it does once his figure is there. */
const fetchHim = async () => {
  await until(() => !amrOnStage());
  const exit = takeExit();
  expect(exit).not.toBeNull();
  act(() => exit!.gone());
  await wait(100);
  return exit!;
};

async function open() {
  render(<OpeningShow room={HOME_HERO} setPlace={() => {}} />);
  await wait(16);
}

beforeEach(() => {
  now = 1000;
  hidden = false;
  width = 420;
  shows = 1;
  frames = 0;
  asked = [];
  onCanvas = [];
  fails = () => false;
  waiting.clear();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    waiting.set(++frameId, fn);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
  vi.stubGlobal("Image", Picture);
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(fn: typeof seen) {
        seen = fn;
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: typeof resized) {
        resized = fn;
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: false,
    media,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas as never);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(
    () => (width * 328) / 480
  );
  // In the window by the share the test says: its top is above the header by the rest.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => {
    const height = (width * 328) / 480;
    const top = 56 - (1 - shows) * height;
    const box = { left: 0, top, width, height, right: width, bottom: top + height, x: 0, y: top };
    return { ...box, toJSON: () => box };
  });
  Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: 0 });
  dealNext("a037");
});
afterEach(() => {
  cleanup();
  __forgetOpeningForTests();
  __resetStageForTests();
  useMascotStore.setState(useMascotStore.getInitialState(), true);
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("home's opening, watched", () => {
  it("plays once, hands him over where he stands, and his friend comes to rest", async () => {
    await open();
    expect(amrOnStage()).toBe(true);
    await until(() => mode() === "playing");
    expect(code()).toBe("a037");
    const exit = await fetchHim();
    expect(mode()).toBe("over");
    expect(friendsOnStage().length).toBe(friends().length);
    expect(exit.spot()).toBeNull();
    // It moves by itself for under five seconds, and what it's doing by then it finishes.
    await wait(9000);
    frames = 0;
    await wait(3000);
    expect(frames).toBe(0);
    expect(onCanvas).toHaveLength(friends().length);
    // Touched, it's up again.
    pointer(friends()[0], "pointerdown", 100, 200);
    pointer(friends()[0], "pointerup", 100, 200);
    await wait(500);
    expect(frames).toBeGreaterThan(20);
  });

  it("lets his corner pick him up out of the middle of a scene", async () => {
    await open();
    await until(() => mode() === "playing");
    await wait(6000);
    scrollTo(300, 0.2);
    expect(amrOnStage()).toBe(false);
    const spot = takeExit()!.spot() as StageSpot;
    expect(spot.x).toBeGreaterThan(0);
    expect(spot.x).toBeLessThan(width);
  });

  it("walks him off when his corner can't come for him, which may still do so on the way", async () => {
    await open();
    await until(() => !amrOnStage());
    const exit = takeExit()!;
    const from = exit.spot()!.x;
    await wait(5200);
    expect(exit.spot()!.x).toBeGreaterThan(from + 10);
    await wait(6000);
    expect(exit.spot()).toBeNull();
    expect(mode()).toBe("over");
  });
});

describe("home's opening, a film drawn for it", () => {
  const onStage = (name: string) => onCanvas.filter(({ src }) => src.includes(name)).length;

  it("plays the whole stage from one sheet, and leaves only the friend on it", async () => {
    dealNext("i04");
    await open();
    await until(() => mode() === "playing");
    await until(() => onStage("/amr-i04.") > 0);
    // Nobody is on it a second time: he and the duck are in the picture.
    await wait(400);
    expect(onCanvas).toHaveLength(onStage("/amr-i04."));
    await fetchHim();
    await wait(1000);
    expect(mode()).toBe("over");
    expect(onStage("/amr-i04.")).toBe(0);
    expect(friendsOnStage()).toEqual(["duck"]);
    expect(onCanvas).toHaveLength(1);
  });
});

describe("home's opening, while the page is used", () => {
  it("lets him go when it's jumped past in one step", async () => {
    await open();
    await until(() => mode() === "playing");
    await wait(2000);
    scrollTo(2000, 0);
    expect(amrOnStage()).toBe(false);
    act(() => takeExit()!.gone());
    await wait(500);
    expect(mode()).toBe("over");
  });

  it("waits for eyes: scrolled past before it began, it hasn't begun, and he's in his corner", async () => {
    await open();
    scrollTo(2000, 0);
    expect(amrOnStage()).toBe(false);
    await wait(30_000);
    expect(amrOnStage()).toBe(false);
    expect(code()).toBeUndefined();
    // Not a frame is asked for meanwhile.
    frames = 0;
    await wait(1000);
    expect(frames).toBe(0);
    scrollTo(0, 1);
    await wait(200);
    expect(mode()).toBe("playing");
    expect(amrOnStage()).toBe(true);
  });

  it("isn't over because its first edge came into view", async () => {
    shows = 0;
    await open();
    expect(amrOnStage()).toBe(false);
    await wait(2000);
    scrollTo(40, 0.04);
    await wait(500);
    expect(mode()).toBe("idle");
    scrollTo(200, 0.6);
    await wait(500);
    expect(mode()).toBe("playing");
    expect(amrOnStage()).toBe(true);
  });

  it("goes on without him when he was asked for before it began", async () => {
    await open();
    openPanel();
    expect(amrOnStage()).toBe(false);
    await wait(3000);
    expect(amrOnStage()).toBe(false);
    expect(mode()).toBe("over");
    expect(friends().length).toBeGreaterThan(0);
  });

  it("has all the time there is in a tab nobody looks at", async () => {
    hidden = true;
    await open();
    await wait(60_000);
    hidden = false;
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(1500);
    expect(mode()).toBe("playing");
  });

  it("asks for a picture that can't be had twice, not on every frame, and gives him back", async () => {
    dealNext("a101");
    fails = () => true;
    await open();
    await until(() => mode() === "over", 5000);
    expect(asked.length).toBe(new Set(asked).size * 2);
    expect(amrOnStage()).toBe(false);
    // Back on line, another one is tried afresh.
    fails = () => false;
    press();
    await wait(2000);
    expect(mode()).toBe("playing");
  });

  it("goes on when the pause was pressed as he stepped out, and his friend keeps still", async () => {
    await open();
    await until(() => !amrOnStage());
    press();
    act(() => takeExit()!.gone());
    await wait(4000);
    expect(mode()).toBe("over");
    frames = 0;
    await wait(500);
    expect(frames).toBe(0);
    pointer(friends()[0], "pointerdown", 100, 200);
    pointer(friends()[0], "pointerup", 100, 200);
    await wait(500);
    expect(frames).toBeGreaterThan(20);
  });

  it("keeps a friend's place to touch where it is drawn when the phone is turned", async () => {
    await open();
    await fetchHim();
    await wait(12_000);
    const was = parseFloat(friends()[0].style.left);
    width = 640;
    act(() => resized());
    expect(parseFloat(friends()[0].style.left)).toBeCloseTo((was * 640) / 420, 0);
  });
});

describe("a friend in home's opening", () => {
  it("never goes missing for want of a picture", async () => {
    // How it answers a hand can't be fetched at all.
    dealNext("a115");
    await open();
    const first = new Set(asked);
    fails = (src) => !first.has(src);
    await until(() => mode() === "playing");
    expect(new Set(asked).size).toBeGreaterThan(first.size);
    scrollTo(300, 0.2);
    act(() => takeExit()?.gone());
    scrollTo(0, 1);
    await wait(6000);
    const all = friends().length;
    expect(onCanvas).toHaveLength(all);
    pointer(friends()[0], "pointerdown", 100, 200);
    pointer(friends()[0], "pointerup", 100, 200);
    for (let i = 0; i < 20; i++) {
      await wait(100);
      expect(onCanvas).toHaveLength(all);
    }
  });

  it("is picked up by a finger going sideways, not by one that scrolls the page", async () => {
    await open();
    await fetchHim();
    const left = () => friends()[0].style.left;
    const was = left();
    pointer(friends()[0], "pointerdown", 200, 200);
    pointer(friends()[0], "pointermove", 203, 180);
    pointer(friends()[0], "pointercancel", 203, 170);
    await wait(300);
    expect(left()).toBe(was);
    pointer(friends()[0], "pointerdown", 200, 200);
    pointer(friends()[0], "pointermove", 260, 190);
    pointer(friends()[0], "pointerup", 300, 190);
    await wait(3000);
    expect(left()).not.toBe(was);
  });
});

describe("another opening", () => {
  /** His corner with him in it: how he was sent up, and what became of it. */
  const corner = () => {
    const flight = {
      back: vi.fn(),
      stop: vi.fn(),
      done: (() => {}) as (there: boolean) => void,
      spot: 0,
    };
    const leave = mountCorner({
      flyTo: (spot, done) => {
        flight.done = done;
        flight.spot = spot.x;
        return flight;
      },
    });
    return { flight, leave };
  };
  const overOnce = async () => {
    await open();
    await fetchHim();
  };

  it("calls him up from his corner once its pictures are in, and he lands in it", async () => {
    await overOnce();
    const { flight } = corner();
    press();
    // He's in his corner until it can begin.
    expect(amrOnStage()).toBe(false);
    await until(() => flight.spot > 0, 3000);
    expect(mode()).toBe("playing");
    expect(amrOnStage()).toBe(false);
    act(() => flight.done(true));
    expect(amrOnStage()).toBe(true);
    await until(() => !amrOnStage());
    expect(code()).not.toBe("a037");
  });

  it("turns him round when the visitor has read on, and doesn't take him any more", async () => {
    await overOnce();
    const { flight } = corner();
    press();
    await until(() => flight.spot > 0, 3000);
    scrollTo(400, 0.1);
    expect(flight.back).toHaveBeenCalledTimes(1);
    await wait(200);
    act(() => flight.done(false));
    await wait(200);
    expect(amrOnStage()).toBe(false);
    expect(mode()).toBe("over");
  });

  it("gives him up at once when he's asked for, or home is left", async () => {
    await overOnce();
    const { flight } = corner();
    press();
    await until(() => flight.spot > 0, 3000);
    openPanel();
    expect(flight.stop).toHaveBeenCalledTimes(1);
    act(() => flight.done(false));
    await wait(200);
    expect(mode()).toBe("over");

    flight.spot = 0;
    press();
    await until(() => flight.spot > 0, 3000);
    cleanup();
    expect(flight.stop).toHaveBeenCalledTimes(2);
    act(() => flight.done(true));
    expect(amrOnStage()).toBe(false);
    expect(friendsOnStage()).toEqual([]);
  });

  it("is another one where nothing can be kept in this browser", async () => {
    localStorage.clear();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await open();
    await until(() => mode() === "playing");
    const first = code();
    await fetchHim();
    press();
    await until(() => mode() === "playing");
    expect(code()).not.toBe(first);
  });

  it("lets go of a friend the visitor still had in hand", async () => {
    await overOnce();
    pointer(friends()[0], "pointerdown", 200, 200, "mouse");
    press();
    await until(() => mode() === "playing");
    await fetchHim();
    await wait(12_000);
    frames = 0;
    await wait(500);
    expect(frames).toBe(0);
  });
});
