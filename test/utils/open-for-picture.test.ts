/**
 * A picture (Export PNG) of a part that scrolls: the element is opened to the
 * width and the height its content needs, and put back afterwards. jsdom lays
 * nothing out, so the boxes here take their sizes from the inline styles.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openForPicture } from "@/lib/utils/open-for-picture";

const px = (v: string) => (v.endsWith("px") ? parseFloat(v) : null);

/** `board` stands in a 360 px root with 20 px each side; its content is 900 px wide and 700 px tall. */
function page(inner = "") {
  document.body.innerHTML = `<div id="page"><div id="root">${
    inner ||
    '<div id="board" style="overflow-x: auto; overflow-y: auto"><div id="lanes"></div></div>'
  }</div></div>`;
  const root = document.getElementById("root")!;
  const board = document.getElementById("board");
  const rootWidth = () => px(root.style.width) ?? 360;
  const size = (el: HTMLElement, name: string, get: () => number) =>
    Object.defineProperty(el, name, { configurable: true, get });
  size(root, "offsetWidth", rootWidth);
  if (board) {
    size(board, "offsetWidth", () => rootWidth() - 40);
    size(board, "clientWidth", () => rootWidth() - 40);
    size(board, "scrollWidth", () => Math.max(900, rootWidth() - 40));
    size(board, "offsetHeight", () => px(board.style.height) ?? 300);
    size(board, "clientHeight", () => px(board.style.height) ?? 300);
    size(board, "scrollHeight", () => Math.max(700, px(board.style.height) ?? 300));
  }
  return { root, board: board!, outer: document.getElementById("page")! };
}

beforeEach(() => vi.spyOn(window, "scrollTo").mockImplementation(() => {}));
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("openForPicture", () => {
  it("opens a board that scrolls both ways, and puts it back", () => {
    const { root, board, outer } = page();
    const close = openForPicture(root)!;
    expect(board.scrollWidth - board.clientWidth).toBeLessThanOrEqual(0);
    expect(board.style.height).toBe("700px");
    // What is wider than the page isn't there to scroll to.
    expect(outer.style.overflowX).toBe("clip");

    close();
    expect(root.hasAttribute("style")).toBe(false);
    expect(outer.hasAttribute("style")).toBe(false);
    expect(board.getAttribute("style")).toBe("overflow-x: auto; overflow-y: auto");
  });

  it("opens a chart too, which screen readers skip", () => {
    const { root, board } = page(
      '<div aria-hidden="true"><div id="board" style="overflow-x: auto; overflow-y: auto"></div></div>'
    );
    const close = openForPicture(root)!;
    expect(board.scrollWidth - board.clientWidth).toBeLessThanOrEqual(0);
    close();
  });

  it("leaves alone what has nothing to open: nothing scrolls, or only a row of tabs does", () => {
    const { root } = page("<p>Short</p>");
    expect(openForPicture(root)).toBeNull();
    const tabs = page(
      '<div role="tablist"><div id="board" style="overflow-x: auto; overflow-y: auto"></div></div>'
    );
    expect(openForPicture(tabs.root)).toBeNull();
    expect(tabs.root.hasAttribute("style")).toBe(false);
  });

  it("stays open for a second picture taken during the first", () => {
    const { root } = page();
    const first = openForPicture(root)!;
    const second = openForPicture(root)!;
    first();
    first();
    expect(root.style.width).not.toBe("");
    second();
    expect(root.hasAttribute("style")).toBe(false);
  });
});
