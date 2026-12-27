import { afterEach, describe, expect, it, vi } from "vitest";
import {
  focusFirstInvalid,
  hasErrors,
  isBlank,
  parseNumber,
  requiredErrors,
} from "@/lib/utils/form";

describe("form helpers", () => {
  it("treats empty, whitespace, null, undefined and NaN as blank, but not 0", () => {
    expect([undefined, null, "", "   ", Number.NaN].every(isBlank)).toBe(true);
    expect([0, "0", false, "x"].some(isBlank)).toBe(false);
  });

  it("returns a message only for blank fields that have one", () => {
    expect(
      requiredErrors(
        { title: " ", owner: "", points: 0 },
        { title: "Enter a title.", points: "Enter points." }
      )
    ).toEqual({ title: "Enter a title." });
  });

  it("parses a typed number without turning a cleared field into 0", () => {
    expect(parseNumber("")).toBeUndefined();
    expect(parseNumber("  ")).toBeUndefined();
    expect(parseNumber(null)).toBeUndefined();
    expect(parseNumber("4.5")).toBe(4.5);
    expect(parseNumber("0")).toBe(0);
    expect(parseNumber("abc")).toBeNaN();
    // As people type them, in English and Arabic: never 25 for 2,5.
    expect(parseNumber("2,5")).toBe(2.5);
    expect(parseNumber("1,200")).toBe(1200);
    expect(parseNumber("٢٥")).toBe(25);
    expect(parseNumber("1,5,5")).toBeNaN();
  });

  it("knows when any field has an error", () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ a: undefined })).toBe(false);
    expect(hasErrors({ a: "Enter a." })).toBe(true);
  });

  it("focuses the first invalid input, or the tab stop of an invalid scale", () => {
    document.body.innerHTML = `
      <form id="f">
        <input id="ok" />
        <div data-scale-invalid="true"><button role="radio" tabindex="-1"></button><button id="stop" role="radio" tabindex="0"></button></div>
        <input id="bad" aria-invalid="true" />
      </form>`;
    focusFirstInvalid(document.getElementById("f"));
    expect(document.activeElement?.id).toBe("stop");

    document.body.innerHTML = `<form id="g"><input id="bad" aria-invalid="true" /></form>`;
    focusFirstInvalid(document.getElementById("g"));
    expect(document.activeElement?.id).toBe("bad");
    expect(() => focusFirstInvalid(null)).not.toThrow();
  });
});

/*
 * On a phone, Save sits a screen below the first box. Focus alone moves the
 * page only for a box that is wholly out of sight: one cut by the edge, or
 * under the 56 px header, stayed there with its message, so Save still
 * seemed to do nothing.
 */
describe("focusFirstInvalid brings the box into view", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  /** The invalid box of a form, `height` px high with its top at `top` in a 768 px window. */
  const boxAt = (top: number, height = 44) => {
    document.body.innerHTML = `<form id="f"><input id="bad" aria-invalid="true" /></form>`;
    const box = document.getElementById("bad")!;
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 300, height));
    const scroll = vi.fn();
    box.scrollIntoView = scroll;
    focusFirstInvalid(document.getElementById("f"));
    expect(document.activeElement).toBe(box);
    return scroll;
  };

  it.each([-600, -24, 20, 60, 720, 1400])("a box at %i px goes to the middle", (top) => {
    expect(window.innerHeight).toBe(768);
    expect(boxAt(top)).toHaveBeenCalledExactlyOnceWith({ block: "center" });
  });

  it.each([100, 300, 620])("a box at %i px is in view already: the page stays", (top) => {
    expect(boxAt(top)).not.toHaveBeenCalled();
  });
});
