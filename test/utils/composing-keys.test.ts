import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchComposingKeys } from "@/lib/utils/composing-keys";

let box: HTMLInputElement;
let stop: () => void;
const heard = vi.fn();

beforeEach(() => {
  heard.mockReset();
  stop = watchComposingKeys();
  box = document.body.appendChild(document.createElement("input"));
  box.addEventListener("keydown", (e) => heard(e.key));
});
afterEach(() => {
  stop();
  box.remove();
});

const press = (key: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  box.dispatchEvent(e);
  return e;
};

it("keeps Return, Escape and the arrows from the page while they pick a word", () => {
  for (const key of ["Enter", "Escape", "ArrowUp", "ArrowDown"]) {
    // The input method still gets it.
    expect(press(key, { isComposing: true, keyCode: 229 }).defaultPrevented).toBe(false);
  }
  expect(heard).not.toHaveBeenCalled();
});

it("knows Safari's Return, which comes after the word was accepted", () => {
  press("Enter", { keyCode: 229 });
  expect(heard).not.toHaveBeenCalled();
  press("Enter", { keyCode: 13 });
  expect(heard.mock.calls).toEqual([["Enter"]]);
});

it("lets a phone keyboard's Enter through while its word is still underlined", () => {
  press("Enter", { keyCode: 13, isComposing: true });
  expect(heard.mock.calls).toEqual([["Enter"]]);
});

it("leaves the letters alone: an Android keyboard sends every one as 229", () => {
  press("a", { keyCode: 229, isComposing: true });
  press("Unidentified", { keyCode: 229 });
  expect(heard).toHaveBeenCalledTimes(2);
});

it("goes when the watch ends", () => {
  stop();
  press("Enter", { isComposing: true, keyCode: 229 });
  expect(heard).toHaveBeenCalledTimes(1);
});
