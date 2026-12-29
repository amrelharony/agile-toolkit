/**
 * What Firefox and Safari need from html-to-image (lib/utils/draw-picture):
 * the names of the page's fonts, the images inside a picture, and a shorter
 * list of styles to copy.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

const SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const CHROME_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const CHROME =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0";

/** The module as a page in this browser has it. */
async function inBrowser(userAgent: string) {
  vi.resetModules();
  vi.stubGlobal("navigator", { userAgent });
  return import("@/lib/utils/draw-picture");
}

const node = (html: string) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
};

const styleProto = CSSStyleDeclaration.prototype;
const ownFontFamily = Object.getOwnPropertyDescriptor(styleProto, "fontFamily");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (ownFontFamily) Object.defineProperty(styleProto, "fontFamily", ownFontFamily);
});

const LOOK = { backgroundColor: "#ffffff", pixelRatio: 2 };
const library = () => ({
  toCanvas: vi.fn(async () => document.createElement("canvas")),
  toSvg: vi.fn(async () => "data:image/svg+xml,picture"),
  getFontEmbedCSS: vi.fn(async () => "@font-face{}"),
});
const asAddress = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** A browser's Image and canvas: what was drawn, and of which address. */
function drawing(width: number, height: number) {
  const drawn: { src: string; w: number; h: number }[] = [];
  vi.stubGlobal(
    "Image",
    class {
      width = width;
      height = height;
      onload: (() => void) | null = null;
      address = "";
      set src(address: string) {
        this.address = address;
        setTimeout(() => this.onload?.(), 0);
      }
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    drawImage: (image: { address: string }, _x: number, _y: number, w: number, h: number) =>
      drawn.push({ src: decodeURIComponent(image.address), w, h }),
  } as unknown as RenderingContext);
  return drawn;
}

describe("drawPicture", () => {
  it.each([CHROME, FIREFOX])("draws once, with nothing left out: %s", async (ua) => {
    const { drawPicture } = await inBrowser(ua);
    const lib = library();
    const el = node("<img>");
    await drawPicture(el, lib, LOOK);
    expect(lib.toCanvas.mock.calls).toEqual([
      [el, { ...LOOK, fontEmbedCSS: expect.stringContaining("@font-face{}table{height:auto") }],
    ]);
    expect(lib.toSvg).not.toHaveBeenCalled();
  });

  it.each([SAFARI, CHROME_IOS])("copies once and draws twice in WebKit: %s", async (ua) => {
    const { drawPicture } = await inBrowser(ua);
    const drawn = drawing(300, 200);
    const lib = library();
    const canvas = await drawPicture(node("<p><img></p>"), lib, {
      ...LOOK,
      style: { margin: "0" },
    });
    expect(lib.toSvg).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ style: { margin: "0" } })
    );
    expect(lib.toSvg).toHaveBeenCalledTimes(1);
    expect(lib.toCanvas).not.toHaveBeenCalled();
    expect([canvas.width, canvas.height]).toEqual([600, 400]);
    expect(drawn.map(({ w, h }) => [w, h])).toEqual([
      [600, 400],
      [600, 400],
    ]);
  });

  it("has Safari decode the images inside as it draws them", async () => {
    const { drawPicture } = await inBrowser(SAFARI);
    const drawn = drawing(300, 200);
    const photo = `<img src="data:image/jpeg;base64,/9j/4AA+=" alt="a &gt; b"/>`;
    const still = `<p>&lt;img decoding="async"&gt;</p><img class="x" decoding="async" src="data:,"/>`;
    const lib = { ...library(), toSvg: async () => asAddress(`<svg>${photo}${still}</svg>`) };
    await drawPicture(node("<img>"), lib, LOOK);
    expect(drawn[0].src.slice(drawn[0].src.indexOf("<svg>"))).toBe(
      `<svg><img decoding="sync" src="data:image/jpeg;base64,/9j/4AA+=" alt="a &gt; b"/>` +
        `<p>&lt;img decoding="async"&gt;</p><img decoding="sync" class="x" src="data:,"/></svg>`
    );
  });

  it("keeps a very long picture's shape within the longest side a canvas may have", async () => {
    const { drawPicture } = await inBrowser(SAFARI);
    drawing(400, 16_384);
    const canvas = await drawPicture(node("<img>"), library(), LOOK);
    expect([canvas.width, canvas.height]).toEqual([400, 16_384]);
  });

  it("copies only what a still picture shows in WebKit, one list for the visit", async () => {
    const names = [
      ...["--sub", "margin-inline-start", "block-size", "border-start-end-radius"],
      ...["animation-name", "transition-delay", "scroll-margin-top", "cursor", "will-change"],
      ...["overflow-block", "cx", "-webkit-user-select", "-webkit-box-flex"],
    ];
    const shown = [
      ...["display", "position", "margin-left", "font-family", "-webkit-line-clamp", "width"],
      ...["appearance", "content", "border-top-left-radius", "-webkit-text-fill-color", "stroke"],
      ...["background-image", "grid-template-columns", "transform", "color-scheme"],
      // WebKit has no other name for a table's border-spacing.
      ...["-webkit-border-horizontal-spacing", "-webkit-border-vertical-spacing"],
    ];
    const { drawPicture } = await inBrowser(SAFARI);
    vi.stubGlobal("getComputedStyle", () => [...names, ...shown]);
    drawing(300, 200);
    const lib = library();
    await drawPicture(node(""), lib, LOOK);
    await drawPicture(node(""), lib, LOOK);
    const lists = (lib.toSvg.mock.calls as unknown[][]).map(
      ([, options]) => (options as { includeStyleProperties: string[] }).includeStyleProperties
    );
    expect(lists[0]).toEqual(shown);
    expect(lists[1]).toBe(lists[0]);
  });

  it("gives a font-face rule's style its fontFamily where the browser has none (Firefox)", async () => {
    Reflect.deleteProperty(styleProto, "fontFamily");
    const rule = { getPropertyValue: (name: string) => (name === "font-family" ? "Inter" : "") };
    const style = Object.create(styleProto, {
      getPropertyValue: { value: rule.getPropertyValue },
    }) as CSSStyleDeclaration;
    expect(style.fontFamily).toBeUndefined();
    const { drawPicture } = await inBrowser(FIREFOX);
    await drawPicture(node(""), library(), LOOK);
    expect(style.fontFamily).toBe("Inter");
    Reflect.deleteProperty(styleProto, "fontFamily");
  });
});
