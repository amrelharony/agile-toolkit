import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWall } from "@/components/presentation/wall-fit";

/** A screen with `room` px for the content, which is `tall` px high at the page's own size. */
function wall(room: number, tall: number) {
  const box = document.createElement("div");
  const inner = box.appendChild(document.createElement("div"));
  const scale = () => Number(/scale\(([\d.]+)\)/.exec(inner.style.transform)?.[1] ?? 1);
  Object.defineProperty(inner, "clientHeight", { get: () => Math.round(room / scale()) });
  Object.defineProperty(inner, "scrollHeight", {
    get: () => Math.max(tall, Math.round(room / scale())),
  });
  return { box, inner, scale };
}

const screenIs = (wide: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query }));

describe("fitWall", () => {
  beforeEach(() => screenIs(true));
  afterEach(() => vi.unstubAllGlobals());

  it("draws little content at its largest", () => {
    const { box, inner, scale } = wall(660, 300);
    fitWall(box, inner);
    expect(scale()).toBe(1.4);
    // As wide as the box once it is scaled.
    expect(parseFloat(inner.style.width) * 1.4).toBeCloseTo(100);
  });

  it("draws more content smaller, until all of it is on the screen", () => {
    const { box, inner, scale } = wall(660, 640);
    fitWall(box, inner);
    expect(scale()).toBe(1);
    const small = wall(440, 640);
    fitWall(small.box, small.inner);
    expect(small.scale()).toBe(0.65);
    expect(small.box.style.overflow).toBe("hidden");
  });

  it("lets the wall scroll rather than draw what nobody could read", () => {
    const { box, inner, scale } = wall(300, 2000);
    fitWall(box, inner);
    expect(scale()).toBe(1);
    expect(inner.style.position).toBe("");
    expect(box.style.overflow).toBe("");
  });

  it("leaves the content to the page's own layout on a small screen", () => {
    const { box, inner } = wall(660, 640);
    fitWall(box, inner);
    screenIs(false);
    fitWall(box, inner);
    expect(inner.style.cssText).toBe("");
    expect(box.style.overflow).toBe("");
  });
});
