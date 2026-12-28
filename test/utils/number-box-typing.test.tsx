/**
 * Commas and Arabic digits typed or pasted in a number box
 * (lib/utils/number-box-typing). jsdom takes any text a script gives it and
 * has no typing of its own, so the box here is Chrome's on a page in
 * English: a comma or an Arabic digit goes nowhere, and "12." reads as "12".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useState } from "react";
import { pastedNumber, shownNumber, watchNumberBoxes } from "@/lib/utils/number-box-typing";

/** What each box shows, cursor always at its end, and whether all of it is selected. */
const boxes = new WeakMap<HTMLInputElement, { shown: string; selected: boolean }>();

const protoValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;

/** `text` typed as Chrome types it: what no number has is dropped, and then no input event comes. */
function enter(box: HTMLInputElement, text: string, inputType = "insertText"): boolean {
  const state = boxes.get(box)!;
  const kept = text.replace(/[^\d.eE+-]/g, "");
  if (!kept) return true;
  state.shown = (state.selected ? "" : state.shown) + kept;
  state.selected = false;
  const value = state.shown.replace(/\.$/, "");
  protoValue.set!.call(box, value);
  box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType, data: text }));
  return true;
}

function chromeBox(box: HTMLInputElement): HTMLInputElement {
  boxes.set(box, { shown: "", selected: false });
  box.select = () => {
    boxes.get(box)!.selected = true;
  };
  box.focus();
  return box;
}

function press(box: HTMLInputElement, text: string, inputType = "insertText") {
  const go = box.dispatchEvent(
    new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType, data: text })
  );
  if (go) enter(box, text, inputType);
}

const type = (box: HTMLInputElement, keys: string) =>
  Array.from(keys).forEach((k) => press(box, k));

function backspace(box: HTMLInputElement) {
  const state = boxes.get(box)!;
  state.shown = state.shown.slice(0, -1);
  protoValue.set!.call(box, state.shown.replace(/\.$/, ""));
  box.dispatchEvent(
    new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null })
  );
}

let stop: () => void;

beforeEach(() => {
  document.execCommand = vi.fn((_: string, __?: boolean, text = "") =>
    enter(document.activeElement as HTMLInputElement, text)
  );
  stop = watchNumberBoxes();
});

afterEach(() => {
  stop();
  document.body.innerHTML = "";
  Reflect.deleteProperty(document, "execCommand");
});

function box(max = "", step = ""): HTMLInputElement {
  const el = document.createElement("input");
  el.type = "number";
  el.max = max;
  el.step = step;
  document.body.append(el);
  return chromeBox(el);
}

describe("a comma typed in a number box", () => {
  it.each([
    ["12,5", "12.5"],
    ["0,125", "0.125"],
    ["-2,5", "-2.5"],
    ["1250,75", "1250.75"],
    // Exactly three digits after it: thousands, as in the site's text boxes.
    ["1,200", "1200"],
    ["1,200.5", "1200.5"],
    ["1,200,000", "1200000"],
    ["12,50,000", "1250000"],
    ["1.250,75", "1250.75"],
    // No more than a decimal once a fourth digit comes.
    ["1,2005", "1.2005"],
    ["12.5", "12.5"],
    ["1200", "1200"],
  ])("%s is %s", (keys, value) => {
    const el = box();
    type(el, keys);
    expect(el.value).toBe(value);
    expect(boxes.get(el)!.shown).toBe(value);
  });

  it("is the point where the thousands would be over the box's most", () => {
    const el = box("100", "any");
    type(el, "2,125");
    expect(el.value).toBe("2.125");
  });

  it.each(["", "1", "5"])("marks thousands in a box of whole numbers, step %j", (step) => {
    // "10,000" over a most of 9,999 is too much, and never 10.
    const el = box("9999", step);
    type(el, "10,000");
    expect(el.value).toBe("10000");
  });

  it("can be taken back", () => {
    const el = box();
    type(el, "12,");
    backspace(el);
    type(el, "3");
    expect(el.value).toBe("123");

    const other = box();
    type(other, "1,200");
    backspace(other);
    backspace(other);
    type(other, "5");
    expect(other.value).toBe("125");
  });

  it("starts afresh once the box has been left, or emptied by the page", () => {
    const el = box();
    type(el, "1,20");
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    type(el, "0");
    expect(el.value).toBe("1.200");

    const other = box();
    type(other, "12,5");
    boxes.set(other, { shown: "", selected: false });
    protoValue.set!.call(other, "");
    type(other, "7");
    expect(other.value).toBe("7");
  });

  it("is written with the next digit where a browser won't type for a page", () => {
    document.execCommand = vi.fn(() => false);
    const el = box();
    type(el, "12,5");
    expect(el.value).toBe("12.5");
  });

  it("reaches the field's own onChange, which never sees 1.2 for 1,200", () => {
    const seen: string[] = [];
    function Field() {
      const [v, setV] = useState("");
      return (
        <input
          type="number"
          aria-label="Points"
          value={v}
          onChange={(e) => {
            seen.push(e.target.value);
            setV(e.target.value);
          }}
        />
      );
    }
    const view = render(<Field />);
    const el = chromeBox(view.getByLabelText("Points") as HTMLInputElement);
    type(el, "1,200");
    expect(el.value).toBe("1200");
    expect(seen.at(-1)).toBe("1200");
    expect(seen).not.toContain("1.200");
    view.unmount();
  });
});

describe("Arabic digits in a number box", () => {
  it.each([
    ["١٢", "12"],
    ["۱۲", "12"],
    ["١٢٫٥", "12.5"],
    ["٢،٥", "2.5"],
    ["١،٢٠٠", "1200"],
    ["١٬٢٥٠", "1250"],
  ])("%s is %s", (keys, value) => {
    const el = box();
    type(el, keys);
    expect(el.value).toBe(value);
  });
});

describe("Safari, whose beforeinput comes without the character it dropped", () => {
  /** One key as Safari tells of it. */
  const key = (el: HTMLInputElement, k: string, more: KeyboardEventInit = {}) => {
    const go = el.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: k, ...more })
    );
    if (!go) return;
    const kept = /[\d.eE+-]/.test(k) ? k : "";
    if (
      el.dispatchEvent(
        new InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: kept,
        })
      )
    ) {
      enter(el, kept);
    }
  };
  it.each([
    ["12,5", "12.5"],
    ["82,50", "82.50"],
    ["1,200", "1200"],
    ["١٢٫٥", "12.5"],
    ["٢،٥", "2.5"],
  ])("%s is %s", (keys, value) => {
    const el = box();
    Array.from(keys).forEach((k) => key(el, k));
    expect(el.value).toBe(value);
  });

  it("reads text that came with no key from the event Safari sends before it", () => {
    const el = box();
    enter(el, "12");
    const e = Object.assign(new Event("textInput", { bubbles: true, cancelable: true }), {
      data: ",",
    });
    expect(el.dispatchEvent(e)).toBe(false);
    key(el, "5");
    expect(el.value).toBe("12.5");
  });

  it("leaves shortcuts and other boxes alone", () => {
    const el = box();
    key(el, ",", { metaKey: true });
    const text = document.createElement("input");
    document.body.append(text);
    const kept = text.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "," })
    );
    expect(kept).toBe(true);
    expect(document.execCommand).not.toHaveBeenCalled();
  });
});

describe("letters in a number box (Firefox lets them in)", () => {
  it("go nowhere when typed, and the number stands", () => {
    const el = box();
    type(el, "about 38 pts");
    expect(el.value).toBe("38");
    type(el, "x5");
    expect(el.value).toBe("385");
  });

  it.each([
    // 26 would be another number.
    ["2e6", "2e6"],
    ["1.5E3", "1.5e3"],
    ["2e-3", "2e-3"],
    ["2e6e5", "2e65"],
    // An "e" let in here would leave no number at all.
    ["5 people", "5"],
    ["3 weeks", "3"],
    ["12e", "12"],
    ["e5", "5"],
  ])("%s gives %s: the e of a power of ten goes in with its digit", (keys, value) => {
    const el = box();
    type(el, keys);
    expect(el.value).toBe(value);
  });

  it("are left to the browser when pasted, so the field can say it isn't a number", () => {
    const el = box();
    const go = el.dispatchEvent(
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertFromPaste",
        data: "eight",
      })
    );
    expect(go).toBe(true);
  });
});

describe("text pasted in a number box", () => {
  it.each([
    ["12,5", "12.5"],
    ["$1,200.50", "1200.50"],
    ["1.250,75 €", "1250.75"],
    [" ١٢٫٥ ", "12.5"],
    ["12,5 %", "12.5"],
    // Two numbers are not one: 1020 would be a guess.
    ["10, 20", ""],
  ])("%s gives %s", (text, value) => {
    const el = box();
    press(el, text, "insertFromPaste");
    expect(el.value).toBe(value);
  });

  it("is left to the browser when it has no comma", () => {
    const el = box();
    press(el, "42", "insertFromPaste");
    expect(el.value).toBe("42");
    expect(document.execCommand).not.toHaveBeenCalled();
  });
});

describe("an input method's text", () => {
  const compose = async (el: HTMLInputElement, text: string) => {
    el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    enter(el, text, "insertCompositionText");
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: text }));
    await new Promise((r) => setTimeout(r, 5));
  };

  it("is read once it is done", async () => {
    const el = box();
    await compose(el, "١٢");
    expect(el.value).toBe("12");
    const other = box();
    await compose(other, "12,5");
    expect(other.value).toBe("12.5");
  });
});

it("leaves the site's text boxes to their own reading", () => {
  const el = document.createElement("input");
  document.body.append(el);
  const kept = el.dispatchEvent(
    new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: ",",
    })
  );
  expect(kept).toBe(true);
  expect(document.execCommand).not.toHaveBeenCalled();
});

it("reads a number and says when there is none", () => {
  expect(shownNumber("12,")).toBe("12.");
  expect(shownNumber("1,20,5")).toBeNull();
  expect(pastedNumber("n/a")).toBeNull();
  expect(pastedNumber("Total: 1,200 EGP")).toBe("1200");
});
