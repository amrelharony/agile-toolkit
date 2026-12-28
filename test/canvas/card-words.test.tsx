/**
 * A card's words stay on the card (objects/card-object): a long title with
 * many details is set smaller until it fits its box, which keeps its size.
 * jsdom lays nothing out, so the words' height is told here, by their size.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardObject } from "@/app/(tools)/canvas/components/objects/card-object";
import type { WhiteboardCard } from "@/lib/stores/workspace-types";
import { cardFixture } from "./object-fixtures";

/** How tall the title is at its full size, and the room for it, px. */
let words = 0;
let room = 100;
const sizeOf = (el: Element) => Number((el as HTMLElement).style.getPropertyValue("zoom") || 1);
const tries = vi.fn();

beforeEach(() => {
  words = 0;
  room = 100;
  tries.mockClear();
  // Text half the size takes a quarter of the room; both are told in the
  // words' own, zoomed pixels.
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
    this: HTMLElement
  ) {
    if (!this.hasAttribute("data-card-words")) return 0;
    tries();
    return Math.max(words * sizeOf(this), room / sizeOf(this));
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
    this: HTMLElement
  ) {
    return this.hasAttribute("data-card-words") ? room / sizeOf(this) : 0;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const card = (o: Partial<WhiteboardCard> = {}) =>
  cardFixture({ id: "c", w: 200, h: 120, title: "Login", ...o });
const view = (o: WhiteboardCard) => <CardObject object={o} selected={false} editing={false} />;
const drawn = () => document.querySelector<HTMLElement>("[data-card-words]")!;
const box = () => document.querySelector<HTMLElement>("[data-canvas-object-kind=card]")!;

describe("a card's words", () => {
  it("keep their size when they fit", () => {
    words = 90;
    render(view(card()));
    expect(sizeOf(drawn())).toBe(1);
    // Read once and never set: that lays the board out again, card by card.
    expect(tries).toHaveBeenCalledTimes(1);
    expect(drawn().style.getPropertyValue("zoom")).toBe("");
  });

  it("are set smaller, no more than it takes, when they run out of the box", () => {
    words = 200;
    render(view(card({ title: "A long title" })));
    // 200 px of words at 0.7 of their size: 98 of the 100 px there are.
    expect(sizeOf(drawn())).toBeGreaterThanOrEqual(0.7);
    expect(sizeOf(drawn())).toBeLessThan(0.72);
    // All of it there, in a box of the same size that nothing leaves.
    expect(drawn()).toHaveTextContent("A long title");
    expect(box().style.height).toBe("120px");
    expect(drawn().style.overflow).toBe("hidden");
  });

  it("get their size back in a taller box or with a shorter title, and a move measures nothing", () => {
    words = 200;
    const o = card({ title: "A long title", tags: ["wallet", "checkout"] });
    const { rerender } = render(view(o));
    const small = sizeOf(drawn());
    tries.mockClear();
    rerender(view({ ...o, x: o.x + 40, version: 2 }));
    // The same tags in a new list, as another tab's save gives them.
    rerender(view({ ...o, x: o.x + 40, tags: [...(o.tags ?? [])], version: 2 }));
    expect(tries).not.toHaveBeenCalled();
    expect(sizeOf(drawn())).toBe(small);
    room = 220;
    rerender(view({ ...o, h: 240, version: 3 }));
    expect(sizeOf(drawn())).toBe(1);
    room = 100;
    words = 20;
    rerender(view({ ...o, title: "Login", version: 4 }));
    expect(sizeOf(drawn())).toBe(1);
  });

  it("stop at the smallest that can still be zoomed in on", () => {
    words = 5000;
    render(view(card({ title: "Far too long" })));
    expect(sizeOf(drawn())).toBe(0.3);
  });
});
