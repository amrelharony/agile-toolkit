import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";

/**
 * There is one Amr: while the stage at the top of home has him (lib/agent/mascot/on-stage),
 * his corner shows his name plate, which opens his panel as ever; let go, his button picks
 * him up where he stands there and brings him down under his umbrella (stage-flight.ts);
 * asked for again he goes up the same way.
 */

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/components/agent/mascot/mascot-sprite", () => ({
  default: () => <div data-testid="mascot-sprite" />,
}));

import { MascotAssistant } from "@/components/agent/mascot/mascot-assistant";
import { mountDrawnReady } from "@/components/agent/mascot/engine/drawn-ready";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useAgentStore } from "@/lib/agent/store";
import { useMascotStore } from "@/lib/agent/mascot/store";
import {
  __resetStageForTests,
  amrOnStage,
  amrWasOnStage,
  callAmrUp,
  letAmrGo,
  takeAmr,
  type StageSpot,
} from "@/lib/agent/mascot/on-stage";

function stubScreen(reduced = false) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reduced : query.includes("pointer: fine"),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

interface Flight {
  el: Element;
  frames: Keyframe[];
  animation: Animation;
}
const flights: Flight[] = [];
const animate = vi.fn(function (this: Element, frames: Keyframe[]) {
  const animation = {
    onfinish: null,
    oncancel: null,
    cancel() {
      (this as { oncancel: (() => void) | null }).oncancel?.();
    },
  } as unknown as Animation;
  flights.push({ el: this, frames, animation });
  return animation;
});
/** The flight his button is on, not the umbrella opening or folding over him. */
const flight = () => flights.filter((f) => f.el.hasAttribute("data-amr-button")).pop();
const umbrella = () => document.querySelector("[data-amr-umbrella]");

const amrButton = () => screen.getByRole("button", { name: "Ask Amr" });
const SPOT: StageSpot = { x: 400, y: 300, unit: 1 };
let unmountGate = () => {};
const played = vi.fn();

function renderAmr() {
  return render(
    <LiveAnnouncerProvider>
      <MascotAssistant />
    </LiveAnnouncerProvider>
  );
}
/** His figure is in, as the sprite says it. */
const figureIn = async () => {
  await screen.findByTestId("mascot-sprite", undefined, { timeout: 4000 });
  act(() => useMascotStore.getState().setReady(true));
};

beforeEach(() => {
  stubScreen();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const at = this.hasAttribute("data-amr-button") ? [880, 620, 132, 143] : [0, 0, 0, 0];
    return new DOMRect(...at);
  });
  Element.prototype.animate = animate as unknown as Element["animate"];
  unmountGate = mountDrawnReady(() => true);
  played.mockReset();
  useMascotStore.setState({ playNow: played, ready: false });
});
afterEach(() => {
  __resetStageForTests();
  unmountGate();
  flights.length = 0;
  delete (Element.prototype as Partial<Element>).animate;
  useAgentStore.setState({ open: false });
  useMascotStore.setState(useMascotStore.getInitialState(), true);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** jsdom has no DOMRect. */
class Rect {
  constructor(
    public x = 0,
    public y = 0,
    public width = 0,
    public height = 0
  ) {}
  get left() {
    return this.x;
  }
  get top() {
    return this.y;
  }
  get right() {
    return this.x + this.width;
  }
  get bottom() {
    return this.y + this.height;
  }
}
if (typeof DOMRect === "undefined") vi.stubGlobal("DOMRect", Rect);

describe("Amr on the stage at the top of home", () => {
  it("isn't in his corner meanwhile: his plate is, and it opens his panel", async () => {
    takeAmr();
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(amrButton()).toHaveAttribute("data-launcher"));
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.queryByTestId("mascot-sprite")).toBeNull();
    act(() => amrButton().click());
    expect(screen.getByRole("dialog", { name: "Amr" })).toBeInTheDocument();
  });

  it("comes down from where he stood, under his umbrella, and there's never two of him", async () => {
    takeAmr();
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    const gone = vi.fn();
    act(() => letAmrGo({ spot: () => SPOT, gone }));
    expect(gone).not.toHaveBeenCalled();
    await figureIn();
    const down = flight()!;
    expect(down.el).toBe(amrButton());
    // From the stage's place and size to his corner's: his button's own.
    const [first, last] = [down.frames[0], down.frames[down.frames.length - 1]];
    const unit = 132 / 192;
    expect(first.translate).toBe(
      `${(400 - 880 - (97.4 * 132) / 192).toFixed(1)}px ${(300 - 620 - (202 * 143) / 208).toFixed(1)}px`
    );
    expect(Number(first.scale)).toBeCloseTo(1 / unit, 2);
    expect(last.translate).toMatch(/^-?0\.0px -?0\.0px$/);
    expect(Number(last.scale)).toBe(1);
    expect(umbrella()).not.toBeNull();
    expect(useMascotStore.getState().holds).toContain("scene:travel.down");
    // The stage's own picture of him goes as his button's comes.
    await waitFor(() => expect(gone).toHaveBeenCalledTimes(1));

    act(() => down.animation.onfinish?.({} as AnimationPlaybackEvent));
    expect(played).toHaveBeenCalledWith("scene:arrive.down");
    expect(useMascotStore.getState().holds).not.toContain("scene:travel.down");
    expect(amrButton().style.opacity).toBe("");
    // Folded first, then away.
    await waitFor(() => expect(umbrella()).toBeNull());
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it("goes up again when he's asked for, and the stage has him from there", async () => {
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    await figureIn();
    const done = vi.fn(() => takeAmr());
    act(() => void expect(callAmrUp(SPOT, done)).not.toBeNull());
    const up = flight()!;
    expect(up.frames[0].translate).toMatch(/^-?0\.0px -?0\.0px$/);
    expect(Number(up.frames[up.frames.length - 1].scale)).toBeGreaterThan(1);
    act(() => up.animation.onfinish?.({} as AnimationPlaybackEvent));
    expect(done).toHaveBeenCalledWith(true);
    expect(amrOnStage()).toBe(true);
    await waitFor(() => expect(amrButton()).toHaveAttribute("data-launcher"));
    expect(umbrella()).toBeNull();
    // Home left without a word: he's back in his corner, not still floating.
    act(() => letAmrGo());
    await figureIn();
    expect(useMascotStore.getState().holds).toEqual([]);
  });

  it("turns round on his way up when the visitor has read on, and lands in his corner", async () => {
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    await figureIn();
    const done = vi.fn();
    let way: ReturnType<typeof callAmrUp> = null;
    act(() => void (way = callAmrUp(SPOT, done)));
    const { animation } = flight()!;
    animation.reverse = vi.fn();
    act(() => way!.back());
    act(() => way!.back());
    expect(animation.reverse).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    act(() => animation.onfinish?.({} as AnimationPlaybackEvent));
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(false);
    expect(played).toHaveBeenCalledWith("scene:arrive.down");
    expect(useMascotStore.getState().holds).toEqual([]);
    expect(screen.getByTestId("mascot-sprite")).toBeInTheDocument();
  });

  it("is off his way at once when the page changes under him", async () => {
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    await figureIn();
    const done = vi.fn();
    act(() => callAmrUp(SPOT, done)!.stop());
    expect(done).toHaveBeenCalledWith(false);
    expect(useMascotStore.getState().holds).toEqual([]);
    await waitFor(() => expect(umbrella()).toBeNull());
  });

  it("says so when something takes him off his way up", async () => {
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    await figureIn();
    const done = vi.fn();
    act(() => void callAmrUp(SPOT, done));
    act(() => flight()!.animation.cancel());
    expect(done).toHaveBeenCalledWith(false);
    expect(useMascotStore.getState().holds).not.toContain("scene:travel.down");
    expect(umbrella()).toBeNull();
  });

  it("is simply back where less motion is asked for, or nobody saw him go", async () => {
    stubScreen(true);
    takeAmr();
    renderAmr();
    window.dispatchEvent(new Event("scroll"));
    const gone = vi.fn();
    act(() => letAmrGo({ spot: () => SPOT, gone }));
    await figureIn();
    expect(gone).toHaveBeenCalledTimes(1);
    expect(flight()).toBeUndefined();
    expect(umbrella()).toBeNull();
    expect(callAmrUp(SPOT, vi.fn())).toBeNull();
  });

  it("remembers that he has been seen, and has nobody to call before his figure is in", () => {
    expect(amrWasOnStage()).toBe(false);
    expect(callAmrUp(SPOT, vi.fn())).toBeNull();
    takeAmr();
    letAmrGo();
    expect(amrOnStage()).toBe(false);
    expect(amrWasOnStage()).toBe(true);
  });
});
