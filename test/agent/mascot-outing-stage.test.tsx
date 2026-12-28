/**
 * The layer Amr and his friends are on while they're out on the page (mascot-outing.tsx),
 * over a page of one card: that it takes them to it and has them back, that it's gone at a
 * key press, when the card goes, when his panel opens or something of his own has him, and
 * that it's never in the way of a click or a screen reader.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { createRef } from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/retro" }));
const calm = vi.hoisted(() => ({ reduced: false }));
vi.mock("@/hooks/use-media-query", async (real) => ({
  ...(await real<typeof import("@/hooks/use-media-query")>()),
  usePrefersReducedMotion: () => calm.reduced,
}));

import MascotOuting from "@/components/agent/mascot/mascot-outing";
import {
  __resetCompanyForTests,
  callCompany,
  companyWelcome,
  mayDropIn,
} from "@/components/agent/mascot/engine/company/gate";
import {
  mountPuppetHost,
  puppetFrame,
  puppetTaken,
} from "@/components/agent/mascot/engine/company/puppet";
import {
  __resetOutingForTests,
  callOuting,
  mayAnswer,
  outingOn,
} from "@/components/agent/mascot/engine/outing/gate";
import { recentlyDid } from "@/lib/agent/mascot/mind";
import { useMascotStore } from "@/lib/agent/mascot/store";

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
const card = { left: 300, top: 400, width: 420, height: 200 };
const button = createRef<HTMLButtonElement>();
let unmountHost = () => {};
let showing = true;
/** What the sprite was told of his figure each time it was asked to draw itself anew. */
const told: Array<boolean | undefined> = [];

function mount(inside: "main" | "dialog" = "main") {
  const section = <section data-testid="card" style={{ border: "1px solid black" }} />;
  render(
    <>
      <main>
        {inside === "main" ? (
          section
        ) : (
          <div role="dialog" data-state="open">
            {section}
          </div>
        )}
      </main>
      <button ref={button} data-testid="amr" data-amr-button aria-label="Amr" />
      <MascotOuting buttonRef={button} width={132} />
    </>
  );
}
const run = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** The visitor asks for a scene, and its pictures are in. */
async function ask(scene: string) {
  act(() => void callOuting({ scene, asked: true }));
  await act(async () => {});
  run(200);
  await act(async () => {});
  run(200);
}
const layer = () => document.querySelector<HTMLElement>("[data-amr-outing]");
const figure = () => layer()?.querySelector<HTMLElement>("[data-amr-slot]");
const at = (el: HTMLElement) =>
  /translate\((-?[\d.]+)px, ?(-?[\d.]+)px/.exec(el.style.transform)!.slice(1).map(Number);
const store = () => useMascotStore.getState();

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 28, 14) });
  calm.reduced = false;
  showing = true;
  told.length = 0;
  delete document.documentElement.dataset.presenting;
  Object.assign(card, { left: 300, top: 400, width: 420, height: 200 });
  Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  vi.spyOn(Math, "random").mockReturnValue(0.4);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const el = this as HTMLElement;
    if (el.dataset?.testid === "amr") return box(1140, 640, 132, 143);
    if (el.dataset?.testid === "card") return box(card.left, card.top, card.width, card.height);
    if (el.getAttribute("role") === "dialog") return box(200, 10, 700, 760);
    return box(0, 0, 0, 0);
  });
  document.elementsFromPoint = () =>
    [document.querySelector("[data-testid='card']")!].filter(Boolean);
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
  __resetOutingForTests();
  localStorage.clear();
  store().reset();
  store().setReady(true);
  store().setPlacement({ side: "right", edge: "bottom" }, 0);
  unmountHost = mountPuppetHost({
    ready: () => true,
    showing: () => puppetTaken() && showing,
    changed: () => void told.push(puppetFrame(0)?.hidden),
  });
});
afterEach(() => {
  cleanup();
  unmountHost();
  __resetCompanyForTests();
  __resetOutingForTests();
  store().reset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(document, "elementsFromPoint");
});

describe("a friend on a card", () => {
  it("comes up from behind its edge, does its piece and is gone, with Amr in his corner", async () => {
    mount();
    await ask("b023");
    expect(layer()!.dataset.amrOuting).toBe("b023");
    expect(outingOn()).toBe(true);
    expect(puppetTaken()).toBe(false);
    run(500);
    const el = figure()!;
    const [x, y] = at(el);
    expect(x).toBeGreaterThan(250);
    expect(x).toBeLessThan(720);
    // On the edge: its sheet starts above the card and ends about there.
    expect(y).toBeLessThan(400);
    expect(y + parseFloat(el.style.height)).toBeGreaterThan(395);
    expect(recentlyDid()).toContain("page:b023");
    run(12_000);
    expect(layer()).toBeNull();
    expect(outingOn()).toBe(false);
  });

  it("takes no click and says nothing", async () => {
    mount();
    await ask("b023");
    expect(layer()!.getAttribute("aria-hidden")).toBe("true");
    expect(layer()!.textContent).toBe("");
    expect(layer()!.querySelector("button,a,[tabindex]")).toBeNull();
  });

  it("keeps everybody else away meanwhile, except who's asked for", async () => {
    mount();
    await ask("b023");
    expect(mayDropIn({ reducedMotion: false, gap: 0 })).toBe(false);
    expect(callCompany({ scene: "nap" })).toBe(false);
    expect(layer()).not.toBeNull();
    act(() => void callCompany({ scene: "a001", asked: true }));
    run(50);
    expect(layer()).toBeNull();
  });

  it.each([
    ["a key press", () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }))],
    ["the card going", () => document.querySelector("[data-testid='card']")!.remove()],
    ["the page being laid out anew", () => void (card.top = 40)],
    ["his panel opening", () => store().setPanel("dialog" as never)],
    [
      "another tab",
      () => {
        vi.spyOn(document, "hidden", "get").mockReturnValue(true);
        document.dispatchEvent(new Event("visibilitychange"));
      },
    ],
  ])("is gone soon after %s", async (_, happen) => {
    mount();
    await ask("b023");
    run(1500);
    expect(layer()).not.toBeNull();
    act(() => void happen());
    run(900);
    expect(layer()).toBeNull();
  });

  it("goes along where the card moves a little", async () => {
    mount();
    await ask("b023");
    run(900);
    card.top = 420;
    run(400);
    expect(layer()!.querySelector<HTMLElement>("div")!.style.transform).toContain("20px");
  });
});

describe("where the page changes under them", () => {
  it("goes along inside a dialog that scrolls, on a layer that's pinned", async () => {
    mount("dialog");
    await ask("b023");
    expect(layer()!.style.position).toBe("fixed");
    run(900);
    card.top = 420;
    run(400);
    expect(layer()!.querySelector<HTMLElement>("div")!.style.transform).toContain("20px");
  });

  it("goes when something opens over the dialog they're in", async () => {
    mount("dialog");
    await ask("b023");
    run(900);
    document.body.insertAdjacentHTML("beforeend", `<div role="menu"></div>`);
    run(900);
    expect(layer()).toBeNull();
    document.querySelector("[role='menu']")!.remove();
  });

  it("goes when the card goes just while it gives under them", async () => {
    mount();
    await ask("b009");
    // It's tilted under him nearly all the time.
    run(2500);
    expect(layer()).not.toBeNull();
    document.querySelector("[data-testid='card']")!.remove();
    run(900);
    expect(layer()).toBeNull();
  });

  it("goes when a press has put something where they are", async () => {
    mount();
    await ask("b023");
    run(900);
    document.body.click();
    run(600);
    expect(layer()).not.toBeNull();
    const news = document.createElement("button");
    news.textContent = "New";
    document.querySelector("main")!.append(news);
    news.getBoundingClientRect = () => box(300, 340, 420, 50);
    act(() => news.click());
    run(1400);
    expect(layer()).toBeNull();
  });

  it("goes when the page is shown to a room, and doesn't come while it is", async () => {
    mount();
    await ask("b023");
    run(900);
    document.documentElement.dataset.presenting = "true";
    await act(async () => {});
    run(50);
    expect(layer()).toBeNull();
    expect(companyWelcome(false)).toBe(false);
  });

  it("looks elsewhere when what it found can't be seen after all, and not for ever", async () => {
    mount();
    document.elementsFromPoint = () => [document.body];
    const read = vi.spyOn(document, "createTreeWalker");
    await ask("b023");
    run(2000);
    // With a card of its own, then.
    expect(layer()!.querySelector("[data-look]")).not.toBeNull();
    expect(read.mock.calls.length).toBeLessThan(8);
  });

  it("stays in where he isn't on the page himself", async () => {
    mount();
    button.current!.getBoundingClientRect = () => box(0, 0, 0, 0);
    expect(callOuting({ on: "press", el: null })).toBe(false);
    await ask("b020");
    run(1000);
    expect(layer()).toBeNull();
  });
});

describe("Amr on a card", () => {
  it("leaves his corner, plays there and comes home", async () => {
    mount();
    await ask("b020");
    // His own figure steps out of the way as he sets off, from where he stands.
    expect(puppetTaken()).toBe(true);
    expect(puppetFrame(0)?.hidden).toBe(true);
    const [x] = at(figure()!);
    expect(x).toBeGreaterThan(1000);
    const codes = new Set<string>();
    let last: number[] = [];
    for (let i = 0; i < 900 && layer(); i++) {
      run(40);
      const el = figure();
      if (!el) continue;
      codes.add(el.dataset.amrSlot!.split(".")[0]);
      last = at(el);
    }
    expect(codes.has("b020")).toBe(true);
    expect(codes.size).toBeGreaterThanOrEqual(3);
    expect(last[0]).toBeGreaterThan(1000);
    expect(layer()).toBeNull();
    expect(puppetTaken()).toBe(false);
  });

  it("is back at once when something of his own has him: never two of him", async () => {
    mount();
    await ask("b020");
    expect(layer()).not.toBeNull();
    showing = false;
    run(400);
    expect(layer()).toBeNull();
    expect(puppetTaken()).toBe(false);
  });

  it("waits till he has finished what he's doing", async () => {
    mount();
    act(() => store().queueReaction("wave"));
    await ask("b020");
    run(400);
    expect(layer()).toBeNull();
    act(() => useMascotStore.setState({ reactionQueue: [], acting: null }));
    run(100);
    expect(layer()).not.toBeNull();
  });
});

describe("restraint", () => {
  it("shows one picture and no more with motion reduced, and only when asked", async () => {
    calm.reduced = true;
    mount();
    expect(callOuting({})).toBe(false);
    act(() => void callOuting({ on: "press" }));
    run(300);
    expect(layer()).toBeNull();
    // Out there he isn't in his corner as well.
    await ask("b020");
    expect(figure()!.dataset.amrSlot).toContain("b020");
    expect(told).toContain(true);
    expect(told).not.toContain(false);
    run(6000);
    await ask("b023");
    const slot = figure()!.dataset.amrSlot;
    run(3000);
    expect(figure()!.dataset.amrSlot).toBe(slot);
    run(3000);
    expect(layer()).toBeNull();
  });

  it("answers what the visitor does only now and then", async () => {
    mount();
    expect(mayAnswer()).toBe(true);
    await ask("b023");
    expect(mayAnswer()).toBe(false);
    run(12_000);
    expect(layer()).toBeNull();
    expect(mayAnswer()).toBe(false);
    run(150_000);
    expect(mayAnswer()).toBe(true);
  });
});
