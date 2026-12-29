/**
 * The stage Amr's friends come out on (mascot-company.tsx), mounted beside a stand-in for
 * his button: that somebody asked for from his panel comes once it has closed, wherever he
 * goes back to; that the layer keeps to him when the app's rail moves; and that a friend
 * takes a click only where it stands clear of the page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/retro" }));
const heard = vi.hoisted(() => [] as string[]);
vi.mock("@/components/agent/mascot/engine/audio/mascot-audio", () => ({
  playMascotSound: (name: string) => heard.push(name),
}));

import MascotCompany from "@/components/agent/mascot/mascot-company";
import {
  __resetCompanyForTests,
  callCompany,
  companyOnStage,
} from "@/components/agent/mascot/engine/company/gate";
import { mountPuppetHost, puppetTaken } from "@/components/agent/mascot/engine/company/puppet";
import { CROWDS, DUOS } from "@/components/agent/mascot/engine/company/scripts";
import { standsOf } from "@/components/agent/mascot/engine/company/visit";
import { FIGURE_BOTTOM, SHEET } from "@/components/agent/mascot/engine/figure-metrics";
import { meet } from "@/lib/agent/mascot/mind";
import { __resetStageForTests, noteFriendsOnStage } from "@/lib/agent/mascot/on-stage";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { APP_RAIL_EVENT } from "@/lib/layout/amr-sheet";

/** His button and the layer, as the page lays them out: a 1280 x 800 window. */
const at = { left: 1140, top: 640, stage: 0 };
const box = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
  }) as DOMRect;
/** The floor he stands on there, up from the bottom of the screen. */
const FLOOR = 800 - (640 + (FIGURE_BOTTOM * 132) / SHEET.cellW);
/** What the page has under a point, besides him and his friends. */
let under: Element[] = [];

const button = createRef<HTMLButtonElement>();
let unmountHost = () => {};

function mount() {
  render(
    <>
      <button ref={button} data-testid="amr" aria-label="Amr" />
      <MascotCompany buttonRef={button} width={132} />
    </>
  );
}
const run = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const stage = () => document.querySelector<HTMLElement>("[data-amr-stage]")!;
const guest = (id: string) => document.querySelector<HTMLElement>(`[data-amr-guest="${id}"]`);
const grip = (id: string) => guest(id)!.firstElementChild as HTMLElement;
const xOf = (id: string) => Number(/translate\((-?[\d.]+)px/.exec(guest(id)!.style.transform)![1]);
const floorOf = (id: string) => {
  const el = guest(id)!;
  const [, up] = /translate\([^,]+, ?(-?[\d.]+)px/.exec(el.style.transform)!;
  return -Number(up);
};
const store = () => useMascotStore.getState();
const place = (edge: "top" | "bottom", lift = 0) =>
  act(() => store().setPlacement({ side: "right", edge }, lift));
const press = (el: HTMLElement, type: string, clientX: number, clientY: number) =>
  act(() => {
    el.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, clientX, clientY, button: 0 }), {
        pointerId: 1,
      })
    );
  });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 12) });
  Object.assign(at, { left: 1140, top: 640, stage: 0 });
  under = [];
  heard.length = 0;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    if (this.dataset.testid === "amr") return box(at.left, at.top, 132, 143);
    if (this.dataset.testid === "theirs") return box(870, 740, 60, 40);
    if (this.hasAttribute("data-amr-stage")) return box(at.stage, 0, 1280 - at.stage, 800);
    return box(0, 0, 0, 0);
  });
  document.elementsFromPoint = () => under;
  // Every sheet is in at once.
  vi.stubGlobal(
    "Image",
    class {
      onload: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
  );
  __resetCompanyForTests();
  localStorage.clear();
  store().reset();
  store().setReady(true);
  store().setPlacement({ side: "right", edge: "bottom" }, 0);
  unmountHost = mountPuppetHost({ ready: () => true, showing: () => puppetTaken(), changed() {} });
});
afterEach(() => {
  cleanup();
  unmountHost();
  __resetCompanyForTests();
  __resetStageForTests();
  store().reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "elementsFromPoint");
});

/** Somebody small and quick, and the scene the Scenes tab would ask for. */
const DUCK = DUOS.duck[0].code;

describe("asked for from his panel", () => {
  /** A phone's sheet: he's docked in it, at the bottom, whatever corner is his. */
  const open = () => act(() => store().setPanel("sheet"));
  const shut = () => act(() => store().setPanel(null));

  it("waits for the panel to close and for him to be back, then comes to where he stands", async () => {
    mount();
    open();
    at.left = 700;
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    run(400);
    expect(guest("duck")).toBeNull();
    shut();
    run(60);
    // Back up to the spot he had stepped up to: his place and his lift change as he goes.
    at.left = 1140;
    at.top = 592;
    place("bottom", 48);
    expect(companyOnStage()).toBe("visit");
    run(400);
    expect(guest("duck")).not.toBeNull();
    expect(stage().dataset.amrCompany).toBe(DUCK);
    // In from the screen's edge, on the floor he stands on now: 48 px up.
    expect(xOf("duck")).toBeGreaterThan(1140);
    // (Its sheet reaches a hair below its feet.)
    expect(Math.abs(floorOf("duck") - FLOOR - 48)).toBeLessThan(3);
  });

  it("has them step up with him when he makes way for the page, on the way or here already", async () => {
    // On a phone he looks at what's under him a moment after his panel has shut.
    mount();
    open();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    shut();
    run(200);
    expect(stage().dataset.amrCompany).toBe(DUCK);
    at.top = 592;
    place("bottom", 48);
    expect(companyOnStage()).toBe("visit");
    run(700);
    expect(guest("duck")).not.toBeNull();
    expect(Math.abs(floorOf("duck") - FLOOR - 48)).toBeLessThan(3);
    at.top = 620;
    place("bottom", 20);
    run(50);
    expect(Math.abs(floorOf("duck") - FLOOR - 20)).toBeLessThan(3);
    expect(companyOnStage()).toBe("visit");
  });

  it("comes to the other corner when he's sent there before they're with him", async () => {
    mount();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    run(160);
    expect(xOf("duck")).toBeGreaterThan(1140);
    at.left = 20;
    act(() => store().setPlacement({ side: "left", edge: "bottom" }, 0));
    expect(companyOnStage()).toBe("visit");
    run(500);
    // In from the left edge now.
    expect(xOf("duck")).toBeLessThan(20);
  });

  it.each([
    ["he's carried about", () => store().setDrag(0), () => store().setDrag(null)],
    [
      "he's sent to another corner",
      () => store().setHold("scene:travel.left", true),
      () => store().setHold("scene:travel.left", false),
    ],
  ])("still comes when %s before they're here", async (_why, start, stop) => {
    mount();
    open();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    shut();
    run(40);
    act(start);
    run(600);
    act(stop);
    expect(companyOnStage()).toBe("visit");
    run(900);
    expect(guest("duck") ?? guest("act")).not.toBeNull();
    expect(store().reactionQueue).toEqual([]);
  });

  it("has him shrug where they've no floor to come in on", async () => {
    mount();
    open();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    shut();
    place("top");
    run(400);
    expect(store().reactionQueue).toEqual(["shrug"]);
    expect(companyOnStage()).toBeNull();
  });

  it("still comes when a key is pressed meanwhile; on the stage, a key sends it off", async () => {
    mount();
    open();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })));
    await act(async () => {});
    shut();
    run(900);
    expect(guest("duck")).not.toBeNull();
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
    // Still on its way in, it turns round instead of walking all the way up to him first.
    const turned = xOf("duck");
    run(300);
    expect(xOf("duck")).toBeGreaterThan(turned);
    run(4000);
    expect(companyOnStage()).toBeNull();
  });
});

describe("on the stage", () => {
  /** The duck, in and standing about after its scene. */
  async function staying() {
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    const till = (done: () => boolean) => {
      for (let i = 0; i < 600 && !done(); i++) run(50);
      expect(done()).toBe(true);
    };
    till(() => guest("act") !== null);
    till(() => guest("act") === null && grip("duck").style.pointerEvents === "auto");
  }

  it("keeps to him when the app's rail opens and moves its own edge", async () => {
    mount();
    act(() => void callCompany({ scene: DUCK, asked: true }));
    await act(async () => {});
    run(1200);
    const before = xOf("duck");
    at.stage = 180;
    act(() => void document.dispatchEvent(new Event(APP_RAIL_EVENT)));
    expect(xOf("duck")).toBeGreaterThan(before - 200);
    expect(xOf("duck")).toBeLessThan(before - 160);
  });

  it("lets a friend be carried, and gives the page back what it's put down on", async () => {
    mount();
    await staying();
    press(grip("duck"), "pointerdown", 1100, 760);
    press(grip("duck"), "pointermove", 900, 600);
    run(50);
    expect(grip("duck").style.pointerEvents).toBe("auto");
    const theirs = document.createElement("button");
    theirs.dataset.testid = "theirs";
    under = [theirs];
    press(grip("duck"), "pointerup", 900, 600);
    run(1500);
    expect(heard).toContain("land");
    // It stands on a button of the page's: that's the button's click now.
    expect(grip("duck").style.pointerEvents).toBe("none");
    under = [];
    act(() => void window.dispatchEvent(new Event("scroll")));
    run(400);
    expect(grip("duck").style.pointerEvents).toBe("auto");
  });

  it("lets go of one that left from under the hand, so the next can be taken", async () => {
    mount();
    await staying();
    press(grip("duck"), "pointerdown", 1100, 760);
    // Pressed, not lifted: it goes all the same.
    act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
    run(6000);
    expect(guest("duck")).toBeNull();
    await staying();
    press(grip("duck"), "pointerdown", 1100, 760);
    press(grip("duck"), "pointerup", 1100, 760);
    expect(heard).toContain("click");
  });
});

describe("while one of them is in home's opening panel", () => {
  it("brings no crowd with the same friend in it, unless the visitor asks for that crowd", async () => {
    const crew = standsOf(CROWDS.busy).cast.map(([id]) => id);
    crew.forEach((id) => meet(id));
    mount();
    await run(0);
    noteFriendsOnStage([crew[0]]);
    let comes = true;
    act(() => void (comes = callCompany({ scene: "busy" })));
    expect(comes).toBe(false);
    act(() => void (comes = callCompany({ scene: "busy", asked: true })));
    expect(comes).toBe(true);
  });
});

describe("come to nap with him", () => {
  it("doesn't wake him while they're on their way, and stays away once he's up", async () => {
    standsOf(CROWDS.nap).cast.forEach(([id]) => meet(id));
    mount();
    act(() => store().setHold("sleeping", true));
    expect(callCompany({ scene: "nap" })).toBe(true);
    expect(companyOnStage()).toBe("nap");
    act(() => store().setHold("sleeping", false));
    run(100);
    expect(companyOnStage()).toBeNull();
  });
});
