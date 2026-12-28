import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";

/**
 * Safari starts sound only while a click or a key press is fresh, so a chime
 * that opened its sound as the timer ended stayed silent there. It is opened
 * at a click now, while a chime is switched on, and rests until a timer rings.
 */

/** What is going on in the browser: a gesture, or a timer that ends by itself. */
let inGesture = false;
let contexts: FakeContext[] = [];

class FakeContext {
  state = "suspended";
  currentTime = 0;
  destination = {};
  beeps: number[] = [];
  /** As Safari has it: a gesture must start it once; after that it may start by itself. */
  allowed = false;
  constructor() {
    contexts.push(this);
  }
  resume = vi.fn(() => {
    if (inGesture) this.allowed = true;
    if (!this.allowed) return new Promise<void>(() => {});
    this.state = "running";
    return Promise.resolve();
  });
  suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  close = vi.fn(async () => {
    this.state = "closed";
  });
  param = () => ({ setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  createGain = () => ({ gain: this.param(), connect: vi.fn() });
  createOscillator = () => ({
    type: "",
    frequency: this.param(),
    connect: vi.fn(),
    start: (at: number) => this.beeps.push(at),
    stop: vi.fn(),
  });
}

/** A click on the page, with the gesture browsers see in it. */
async function click(el: Element = document.body) {
  inGesture = true;
  fireEvent.click(el);
  await act(async () => {});
  inGesture = false;
}

let playChime: typeof import("@/lib/celebrate/chime").playChime;
let watchForChime: typeof import("@/lib/celebrate/chime-ready").watchForChime;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  contexts = [];
  inGesture = false;
  (window as { AudioContext?: unknown }).AudioContext = FakeContext;
  ({ playChime } = await import("@/lib/celebrate/chime"));
  ({ watchForChime } = await import("@/lib/celebrate/chime-ready"));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (window as { AudioContext?: unknown }).AudioContext;
  useAlarmPrefs.setState({ sound: false });
});

describe("the chime's sound, ready beforehand", () => {
  it("opens at the next click and rests, then rings long after it", async () => {
    const stop = watchForChime();
    expect(contexts).toHaveLength(0);
    await click();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].state).toBe("suspended");

    await vi.advanceTimersByTimeAsync(20 * 60_000);
    playChime(3);
    expect(contexts).toHaveLength(1);
    expect(contexts[0].state).toBe("running");
    expect(contexts[0].beeps).toEqual([0, 0.3, 0.6]);

    // It rests again after the last beep, and isn't thrown away.
    await vi.advanceTimersByTimeAsync(3 * 300 + 250);
    expect(contexts[0].state).toBe("suspended");
    expect(contexts[0].close).not.toHaveBeenCalled();
    stop();
  });

  it("is opened once, however often someone clicks", async () => {
    const stop = watchForChime();
    await click();
    await click();
    fireEvent.keyDown(document.body, { key: "a" });
    expect(contexts).toHaveLength(1);
    stop();
  });

  it("tries again at the next gesture when the first didn't count (Escape)", async () => {
    const stop = watchForChime();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await act(async () => {});
    expect(contexts[0].allowed).toBe(false);
    await click();
    expect(contexts).toHaveLength(1);
    expect(contexts[0].allowed).toBe(true);
    expect(contexts[0].state).toBe("suspended");
    stop();
  });

  it("drops the beeps it couldn't play, so no later click plays them", async () => {
    const stop = watchForChime();
    fireEvent.keyDown(document.body, { key: "Escape" });
    playChime(3);
    await vi.advanceTimersByTimeAsync(3 * 300 + 250);
    expect(contexts[0].state).toBe("closed");
    await click();
    expect(contexts).toHaveLength(2);
    expect(contexts[1].beeps).toEqual([]);
    stop();
  });

  it("keeps sounding through a second ring that begins before the first is over", async () => {
    const stop = watchForChime();
    await click();
    playChime(3);
    await vi.advanceTimersByTimeAsync(600);
    playChime(3);
    await vi.advanceTimersByTimeAsync(600);
    expect(contexts[0].state).toBe("running");
    await vi.advanceTimersByTimeAsync(700);
    expect(contexts[0].state).toBe("suspended");
    stop();
  });

  it("opens nothing while no chime is switched on", async () => {
    await click();
    const stop = watchForChime();
    stop();
    await click();
    expect(contexts).toHaveLength(0);
  });

  it("follows the switch on the page, from the click that turned it on", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      get userActivation() {
        return { isActive: inGesture };
      },
    });
    const { ChimeToggle } = await import("@/components/timer/chime-toggle");
    const view = render(<ChimeToggle />);
    await click();
    expect(contexts).toHaveLength(0);
    await click(view.getByRole("switch"));
    expect(contexts).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
