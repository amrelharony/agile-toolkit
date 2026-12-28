import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchKeyFocus } from "@/lib/utils/key-focus";

/** What each focus() was told: jsdom knows no focusVisible, so the call is what there is to see. */
describe("watchKeyFocus", () => {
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
    stop = watchKeyFocus();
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
});
