import { afterEach, describe, expect, it } from "vitest";
import { deepActiveElement, eventOrigin } from "@/lib/utils/deep-active";

/** A text box in the shadow tree of an element on the page. */
function shadowBox() {
  const host = document.body.appendChild(document.createElement("div"));
  const box = host.attachShadow({ mode: "open" }).appendChild(document.createElement("textarea"));
  return { host, box };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("deepActiveElement", () => {
  it("finds the box that has focus inside a custom element", () => {
    const { host, box } = shadowBox();
    box.focus();
    expect(document.activeElement).toBe(host);
    expect(deepActiveElement()).toBe(box);
  });

  it("is the page's own answer elsewhere", () => {
    const input = document.body.appendChild(document.createElement("input"));
    input.focus();
    expect(deepActiveElement()).toBe(input);
    input.blur();
    expect(deepActiveElement()).toBe(document.body);
  });
});

describe("eventOrigin", () => {
  it("is the box, where the page's listener sees only the element", () => {
    const { host, box } = shadowBox();
    const seen: [EventTarget | null, EventTarget | null][] = [];
    const listen = (e: Event) => void seen.push([e.target, eventOrigin(e)]);
    window.addEventListener("input", listen, true);
    box.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    window.removeEventListener("input", listen, true);
    expect(seen).toEqual([[host, box]]);
  });
});
