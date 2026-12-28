import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchScriptedFocus } from "@/lib/utils/scripted-focus";

/** What each focus() was told: jsdom knows no focusVisible, so the call is what there is to see. */
describe("watchScriptedFocus", () => {
  const proto = HTMLElement.prototype;
  const own = proto.focus;
  let told: unknown[];
  let stop: () => void;
  let row: HTMLButtonElement;

  beforeEach(() => {
    told = [];
    proto.focus = function (this: HTMLElement, options?: FocusOptions) {
      told.push(options);
      own.call(this, options);
    };
    stop = watchScriptedFocus();
    row = document.body.appendChild(document.createElement("button"));
  });

  afterEach(() => {
    stop();
    proto.focus = own;
    row.remove();
  });

  const press = (key: string) =>
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const point = () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));

  it("says a focus moved for a key press is to be seen, and one for a click isn't", () => {
    row.focus();
    press("ArrowDown");
    row.focus();
    expect(document.activeElement).toBe(row);
    row.focus({ preventScroll: true });
    point();
    row.focus({ preventScroll: true });
    expect(told).toEqual([
      undefined,
      { focusVisible: true },
      { focusVisible: true, preventScroll: true },
      { preventScroll: true },
    ]);
  });

  it("counts a move a moment after the press too", () => {
    vi.useFakeTimers();
    press("ArrowRight");
    setTimeout(() => row.focus());
    vi.runAllTimers();
    vi.useRealTimers();
    expect(told).toEqual([{ focusVisible: true }]);
  });

  it("takes no Shift or Control for the keyboard moving about", () => {
    press("Shift");
    press("Control");
    row.focus();
    expect(told).toEqual([undefined]);
  });

  it("leaves a caller that decides for itself alone", () => {
    press("Enter");
    row.focus({ focusVisible: false } as FocusOptions);
    expect(told).toEqual([{ focusVisible: false }]);
  });

  it("goes when the watch ends", () => {
    const before = proto.focus;
    stop();
    expect(proto.focus).not.toBe(before);
    press("ArrowDown");
    row.focus();
    expect(told).toEqual([undefined]);
  });

  describe("a box out of sight", () => {
    const boxAt = (top: number, height = 36) => {
      const box = document.body.appendChild(document.createElement("textarea"));
      box.getBoundingClientRect = () => ({ top, bottom: top + height, height }) as DOMRect;
      const scrolled = vi.fn();
      box.scrollIntoView = scrolled;
      return { box, scrolled };
    };
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      vi.useRealTimers();
      document.querySelectorAll("textarea").forEach((t) => t.remove());
    });
    const nextFrame = () => vi.advanceTimersByTime(20);

    it.each([
      ["above the page", -900],
      ["under the page's header", 40],
      ["below the screen", 5000],
    ])("goes to the middle: %s", (_, top) => {
      const { box, scrolled } = boxAt(top);
      box.focus();
      // Not by the browser: Safari's own scrolling would come after ours.
      expect(told).toEqual([{ preventScroll: true }]);
      expect(document.activeElement).toBe(box);
      nextFrame();
      expect(scrolled.mock.calls).toEqual([[{ block: "center" }]]);
      // Focused already: the page stays where the person has scrolled it to.
      box.focus();
      nextFrame();
      expect(scrolled).toHaveBeenCalledTimes(1);
    });

    it("is left to the browser in a dialog, or on the Canvas", () => {
      const { box, scrolled } = boxAt(12);
      const dialog = document.body.appendChild(document.createElement("div"));
      dialog.style.position = "fixed";
      dialog.append(box);
      box.focus();
      nextFrame();
      dialog.removeAttribute("style");
      dialog.setAttribute("data-board-page", "");
      box.blur();
      box.focus();
      nextFrame();
      expect(told).toEqual([undefined, undefined]);
      expect(scrolled).not.toHaveBeenCalled();
      dialog.remove();
    });

    it("is left to the browser in the online chat, whose panel can't be seen from here", () => {
      const { box, scrolled } = boxAt(900);
      const chat = document.body.appendChild(document.createElement("div"));
      chat.attachShadow({ mode: "open" }).append(box);
      box.focus();
      nextFrame();
      expect(told).toEqual([undefined]);
      expect(scrolled).not.toHaveBeenCalled();
      chat.remove();
    });

    it("keeps the page still when React moves the row it is in", async () => {
      const { box, scrolled } = boxAt(-900);
      box.focus({ preventScroll: true });
      // What React does: the row goes to its new place, and its box gets the focus back.
      const row = document.createElement("div");
      const other = document.createElement("div");
      document.body.append(row, other);
      row.append(box);
      box.focus({ preventScroll: true });
      told.length = 0;
      other.after(row);
      expect(document.activeElement).not.toBe(box);
      box.focus();
      nextFrame();
      expect(told).toEqual([undefined]);
      expect(scrolled).not.toHaveBeenCalled();
      // Left by the person and asked for again, it goes to the middle.
      box.blur();
      await Promise.resolve();
      box.focus();
      nextFrame();
      expect(scrolled).toHaveBeenCalledTimes(1);
      row.remove();
      other.remove();
    });

    it("is looked for once the press has changed the page", () => {
      const { box, scrolled } = boxAt(300);
      box.focus();
      // The card above it went with the press, and Safari holds no place.
      box.getBoundingClientRect = () => ({ top: -236, bottom: -200, height: 36 }) as DOMRect;
      nextFrame();
      expect(scrolled).toHaveBeenCalledTimes(1);
    });

    it("stays where it is when it can be seen, or the caller wants no scrolling", () => {
      const seen = boxAt(300);
      seen.box.focus();
      nextFrame();
      expect(seen.scrolled).not.toHaveBeenCalled();
      const kept = boxAt(-900);
      kept.box.focus({ preventScroll: true });
      nextFrame();
      expect(kept.scrolled).not.toHaveBeenCalled();
      const tall = boxAt(-900, 4000);
      tall.box.focus();
      nextFrame();
      expect(tall.scrolled).not.toHaveBeenCalled();
      expect(told).toEqual([undefined, { preventScroll: true }, undefined]);
    });
  });
});
