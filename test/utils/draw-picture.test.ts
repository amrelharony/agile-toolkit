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
  if (ownFontFamily) Object.defineProperty(styleProto, "fontFamily", ownFontFamily);
});

describe("drawPicture", () => {
  it.each([CHROME, FIREFOX])("draws once, with nothing left out: %s", async (ua) => {
    const { drawPicture } = await inBrowser(ua);
    const draw = vi.fn(async () => "picture");
    await expect(drawPicture(node("<img>"), draw)).resolves.toBe("picture");
    expect(draw.mock.calls).toEqual([[{}]]);
  });

  it.each([SAFARI, CHROME_IOS])("draws images a second time in WebKit: %s", async (ua) => {
    const { drawPicture } = await inBrowser(ua);
    const draw = vi.fn().mockResolvedValueOnce("without them").mockResolvedValueOnce("whole");
    await expect(drawPicture(node("<p><img></p>"), draw)).resolves.toBe("whole");
    draw.mockReset().mockResolvedValue("text");
    await drawPicture(node("<p>words</p>"), draw);
    expect(draw).toHaveBeenCalledTimes(1);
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
    ];
    vi.stubGlobal("getComputedStyle", () => [...names, ...shown]);
    const { drawPicture } = await inBrowser(SAFARI);
    const draw = vi.fn(async (_: { includeStyleProperties?: string[] }) => "");
    await drawPicture(node(""), draw);
    await drawPicture(node(""), draw);
    expect(draw.mock.calls[0][0].includeStyleProperties).toEqual(shown);
    expect(draw.mock.calls[1][0].includeStyleProperties).toBe(
      draw.mock.calls[0][0].includeStyleProperties
    );
  });

  it("gives a font-face rule's style its fontFamily where the browser has none (Firefox)", async () => {
    Reflect.deleteProperty(styleProto, "fontFamily");
    const rule = { getPropertyValue: (name: string) => (name === "font-family" ? "Inter" : "") };
    const style = Object.create(styleProto, {
      getPropertyValue: { value: rule.getPropertyValue },
    }) as CSSStyleDeclaration;
    expect(style.fontFamily).toBeUndefined();
    const { drawPicture } = await inBrowser(FIREFOX);
    await drawPicture(node(""), async () => "");
    expect(style.fontFamily).toBe("Inter");
    Reflect.deleteProperty(styleProto, "fontFamily");
  });
});
