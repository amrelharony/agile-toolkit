// @vitest-environment jsdom
/**
 * What of a page's screen Amr and his friends see (engine/outing/spots.ts): the parts they
 * can use, and the words and controls they have to keep clear of. The pages here are bare
 * markup, with each box where its data-at says ("left top width height").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isFixed,
  readPage,
  stillThere,
  type PartKind,
} from "@/components/agent/mascot/engine/outing/spots";

const at = (el: Element | null): DOMRect => {
  const [x, y, w, h] = (el?.closest("[data-at]")?.getAttribute("data-at") ?? "0 0 0 0")
    .split(" ")
    .map(Number);
  return new DOMRect(x, y, w, h);
};
const EDGE = "border:1px solid rgb(0, 0, 0)";

beforeEach(() => {
  vi.stubGlobal("innerWidth", 1000);
  vi.stubGlobal("innerHeight", 700);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.hasAttribute("data-at") ? at(this) : new DOMRect(0, 0, 0, 0);
  });
  // The words of a box are where the box is.
  Range.prototype.getClientRects = function (this: Range) {
    const node = this.startContainer;
    return [at(node instanceof Element ? node : node.parentElement)] as unknown as DOMRectList;
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const page = (main: string, around = "") => {
  document.body.innerHTML = `${around}<main data-at="0 0 1000 700">${main}</main>`;
  return readPage();
};
const kinds = (view: ReturnType<typeof readPage>): PartKind[] =>
  view.parts.map((p) => p.kind).filter((k) => k !== "bottom");

describe("what's on the page for them", () => {
  it("knows the bar at the top, the rail beside the page and the floor", () => {
    const view = page(
      "",
      `<header style="position:sticky" data-at="0 0 1000 60"></header>
       <aside style="position:fixed" data-at="0 60 64 640"></aside>`
    );
    expect(view).toMatchObject({ w: 1000, h: 700, left: 64, top: 60 });
    expect(view.parts.map((p) => p.kind)).toEqual(["header", "sidebar", "bottom"]);
    expect(view.parts.every((p) => p.fixed)).toBe(true);
  });

  it("takes a control for what it is", () => {
    const view = page(`
      <button style="${EDGE}" data-at="10 100 120 36">Export</button>
      <button style="${EDGE}" data-variant="primary" data-at="200 100 120 36">Create</button>
      <button style="${EDGE}" data-at="400 100 36 36" aria-label="Add a card"></button>
      <button role="switch" data-at="10 200 40 20" aria-label="Sound"></button>
      <input type="checkbox" data-at="100 200 16 16" />
      <input type="range" data-at="200 200 200 16" />
      <input style="${EDGE}" data-at="10 300 200 36" placeholder="Name" />
      <input style="${EDGE}" data-at="300 300 200 36" placeholder="Search tools" />
      <button style="${EDGE}" disabled data-at="600 300 120 36">Next</button>`);
    expect(kinds(view)).toEqual([
      ...(["button", "primary", "plus", "toggle", "checkbox", "slider"] as const),
      ...(["field", "search", "disabled"] as const),
    ]);
    // None of them may be covered, nor the words on them and in them.
    expect(view.taken.filter((t) => t.of)).toHaveLength(9 + 3 + 2);
  });

  it("has no use for the edge of a button that's only words", () => {
    const view = page(`
      <div style="${EDGE}" data-at="100 300 260 180">
        <button data-at="120 320 110 20">Mad / Sad / Glad</button>
      </div>
      <div style="${EDGE}" data-at="400 300 260 180"><button data-at="420 320 24 20">4Ls</button></div>`);
    expect(kinds(view)).toEqual(["link", "card", "card"]);
    // The words are still not to be stood in front of.
    expect(view.taken.some((t) => t.left === 420 && t.of)).toBe(true);
  });

  it("knows a foldout by the box it's the top of, and has no use for one that's only words", () => {
    const view = page(`
      <details style="${EDGE}" open data-at="100 100 500 200">
        <summary data-at="100 100 500 40">How this works</summary></details>
      <details data-at="100 400 500 30"><summary data-at="100 400 500 30">Loved</summary></details>
      <button disabled data-at="100 500 100 30">Next</button>`);
    expect(kinds(view)).toEqual(["foldout", "link", "link", "card"]);
  });

  it("minds what's written in a field, and the colours to choose from", () => {
    const view = page(`
      <input style="${EDGE};padding-left:12px;font-size:14px;line-height:20px"
        data-at="100 100 300 40" value="Checkout" />
      <label data-at="100 200 28 28"><input type="radio" data-at="100 200 1 1" /></label>`);
    const line = view.taken.find((t) => t.top === 110)!;
    expect(line).toMatchObject({ left: 112, bottom: 130 });
    expect(line.right).toBeLessThan(200);
    expect(view.taken.some((t) => t.left === 100 && t.top === 200 && t.right === 128)).toBe(true);
    expect(kinds(view)).toEqual(["field"]);
  });

  it("counts as a card what has a line or a colour round it, once", () => {
    const view = page(`
      <div data-at="100 100 300 200"><div style="${EDGE}" data-at="100 300 300 100">
        <section style="${EDGE}" data-at="100 300 300 100"></section></div></div>
      <div style="background-color:rgb(0, 128, 0)" data-at="500 100 300 200"></div>
      <div style="background-color:rgba(0, 0, 0, 0)" data-at="500 400 300 200"></div>
      <table style="${EDGE}" data-at="100 500 300 100"></table>`);
    expect(kinds(view)).toEqual(["card", "card", "table"]);
  });

  it("doesn't mind words nobody sees: shut away, or scrolled out of their box", () => {
    const view = page(`
      <details data-at="0 100 500 40"><summary data-at="0 100 500 40">How</summary>
        <p data-at="0 150 500 40">Shut away</p></details>
      <div style="overflow-x:hidden;overflow-y:hidden" data-at="0 300 500 100">
        <p data-at="0 320 500 20">In sight</p><p data-at="0 450 500 20">Out of sight</p></div>`);
    const tops = view.taken.map((t) => t.top);
    expect(tops).toContain(320);
    expect(tops).not.toContain(150);
    expect(tops).not.toContain(450);
  });

  it("keeps to the dialog that's open", () => {
    const view = page(
      `<button style="${EDGE}" data-at="10 100 120 36">Under it</button>`,
      `<div role="dialog" data-state="open" style="position:fixed;${EDGE}" data-at="300 200 400 300">
         <button style="${EDGE}" data-at="320 440 120 36">Create</button></div>`
    );
    expect(view.parts.map((p) => p.el?.textContent?.trim())).toEqual(["Create", "Create"]);
    expect(kinds(view)).toEqual(["dialog", "button"]);
    expect(view.parts.every((p) => p.fixed)).toBe(true);
  });

  it("sees neither him nor his friends", () => {
    const view = page(`<div data-amr-outing="b001" data-at="0 0 1000 700">
      <div style="${EDGE}" data-at="100 100 200 200">Words</div></div>`);
    expect(kinds(view)).toEqual([]);
    expect(view.taken).toEqual([]);
  });

  it("knows a part that has gone, and what's pinned", () => {
    const view = page(`<div style="position:sticky" data-at="0 0 500 50">
      <button style="${EDGE}" data-at="10 10 120 30">Export</button></div>`);
    const [button] = view.parts.filter((p) => p.kind === "button");
    expect(button.fixed).toBe(true);
    expect(isFixed(document.querySelector("main"))).toBe(false);
    expect(stillThere(button, 20, 10)).toBe(true);
    button.el!.remove();
    expect(stillThere(button, 20, 10)).toBe(false);
  });
});
