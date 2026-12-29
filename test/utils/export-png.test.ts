/**
 * The shared PNG export (the kudos wall's image among others): a picture that
 * can't be fetched, or comes back as an error page that won't decode, is
 * drawn blank instead of failing the whole export; and a control marked
 * EXPORT_SKIP stays on the page and out of the picture.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ toPng: vi.fn(), saveAs: vi.fn() }));
vi.mock("html-to-image", () => ({
  toCanvas: async (...args: unknown[]) => {
    const address = await h.toPng(...args);
    return { toDataURL: () => address };
  },
  toSvg: vi.fn(),
  getFontEmbedCSS: async () => "",
}));
vi.mock("file-saver", () => ({ saveAs: h.saveAs }));
vi.mock("@/lib/gamification/engine", () => ({ dispatch: vi.fn() }));

import { exportToPNG } from "@/lib/utils/export";
import { EXPORT_SKIP, keepInExport } from "@/lib/utils/export-skip";

beforeEach(() => {
  h.toPng.mockReset();
  h.saveAs.mockReset();
  // jsdom's own name reads like Safari's, where drawPicture takes a longer way (draw-picture.test).
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Chrome");
  h.toPng.mockResolvedValue("data:image/png;base64,AAAA");
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("exportToPNG", () => {
  it("draws a blank for a picture it can't fetch or decode, and saves the image", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    await exportToPNG(el, "kudos-wall");

    expect(h.toPng).toHaveBeenCalledTimes(1);
    const [node, options] = h.toPng.mock.calls[0];
    expect(node).toBe(el);
    expect(options.imagePlaceholder).toMatch(/^data:image\/gif;base64,/);
    // html-to-image rejects the capture on a cloned picture's decode error
    // unless this handler is given; it must not throw either.
    expect(typeof options.onImageErrorHandler).toBe("function");
    expect(() => options.onImageErrorHandler(new Event("error"))).not.toThrow();
    expect(h.saveAs).toHaveBeenCalledWith(expect.any(Blob), "kudos-wall.png");
  });

  it("hands over the picture as a file, whole, never as a data: address", async () => {
    // file-saver fetches an address, and the site's security policy refuses a
    // data: one: each export left an error in the console.
    const el = document.createElement("div");
    document.body.appendChild(el);
    const bytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 128];
    h.toPng.mockResolvedValue(`data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`);
    const fetched = vi.spyOn(globalThis, "fetch");
    await exportToPNG(el, "team/board");
    const [file, name] = h.saveAs.mock.calls[0] as [Blob, string];
    expect(file).toBeInstanceOf(Blob);
    expect(file.type).toBe("image/png");
    expect(name).toBe("team_board.png");
    const read = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(file);
    });
    expect(Array.from(new Uint8Array(read))).toEqual(bytes);
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });

  it("fails, and saves nothing, when the picture was too large to draw", async () => {
    // A canvas past the browser's limit gives this for an address.
    const el = document.createElement("div");
    document.body.appendChild(el);
    h.toPng.mockResolvedValue("data:,");
    await expect(exportToPNG(el, "team-board")).rejects.toThrow();
    expect(h.saveAs).not.toHaveBeenCalled();
  });

  it("takes a chart that reaches past its card's words from its own edge", async () => {
    // Its -mx-2 came along in the copy: "Points", up the side, was cut in two.
    const el = document.createElement("div");
    el.style.margin = "0 -8px";
    await exportToPNG(el, "burndown");

    expect(h.toPng.mock.calls[0][1].style).toEqual({ margin: "0" });
    expect(el.style.margin).toBe("0px -8px");
  });

  it("leaves out of the picture what is marked to stay on the page, and keeps the rest", async () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    await exportToPNG(el, "impact-map");
    const { filter } = h.toPng.mock.calls[0][1] as { filter: (n: Node) => boolean };
    expect(filter).toBe(keepInExport);

    const skipped = document.createElement("div");
    Object.entries(EXPORT_SKIP).forEach(([k, v]) => skipped.setAttribute(k, v));
    expect(filter(skipped)).toBe(false);
    expect(filter(document.createElement("article"))).toBe(true);
    // What a closed section holds: only its title is on the page.
    const section = document.createElement("details");
    section.innerHTML = "<summary>Advanced analysis</summary><div>Forecast</div>";
    const [title, inside] = Array.from(section.children);
    expect([title, inside].map(filter)).toEqual([true, false]);
    section.open = true;
    expect([title, inside].map(filter)).toEqual([true, true]);
    // A text node and an SVG part go through as they are.
    expect(filter(document.createTextNode("Grow repeat orders"))).toBe(true);
    expect(filter(document.createElementNS("http://www.w3.org/2000/svg", "path"))).toBe(true);
  });

  it("gives an SVG's parts the colours of their classes while the picture is taken", async () => {
    // html-to-image copies a part without its stylesheet: the dependency map's
    // boxes and the ink drawings came out black.
    const el = document.createElement("div");
    el.innerHTML = `<style>.box { fill: rgb(1, 2, 3); stroke: rgb(4, 5, 6); }</style>
      <svg><rect class="box" /><path class="box" style="opacity: 0.5" /><line stroke="red" /></svg>`;
    document.body.appendChild(el);
    const [rect, path, line] = ["rect", "path", "line"].map(
      (q) => el.querySelector<SVGElement>(q)!
    );
    h.toPng.mockImplementation(async () => {
      expect(rect.style.getPropertyValue("fill")).toBe("rgb(1, 2, 3)");
      expect(rect.style.getPropertyValue("stroke")).toBe("rgb(4, 5, 6)");
      expect(path.style.getPropertyValue("opacity")).toBe("0.5");
      return "data:image/png;base64,AAAA";
    });
    await exportToPNG(el, "dependency-map");
    expect(h.saveAs).toHaveBeenCalled();
    // The page's own parts are left as they were.
    expect(rect.hasAttribute("style")).toBe(false);
    expect(path.getAttribute("style")).toBe("opacity: 0.5");
    expect(line.hasAttribute("style")).toBe(false);
  });

  it("does so for a part painted with the theme's variable, and keeps what the page paints meanwhile", async () => {
    // Safari's picture leaves the variables themselves out.
    const el = document.createElement("div");
    el.innerHTML = `<svg><line stroke="var(--rule, red)" /><path style="stroke: var(--rule); opacity: 1" /></svg>`;
    document.body.appendChild(el);
    const [line, path] = ["line", "path"].map((q) => el.querySelector<SVGElement>(q)!);
    const real = window.getComputedStyle.bind(window);
    const look = vi.spyOn(window, "getComputedStyle").mockImplementation((part) =>
      part === line || part === path
        ? ({
            getPropertyValue: (n: string) => (n === "stroke" ? "rgb(9, 9, 9)" : ""),
          } as CSSStyleDeclaration)
        : real(part)
    );
    h.toPng.mockImplementation(async () => {
      expect([line, path].map((p) => p.style.getPropertyValue("stroke"))).toEqual([
        "rgb(9, 9, 9)",
        "rgb(9, 9, 9)",
      ]);
      path.style.setProperty("stroke", "rgb(1, 1, 1)");
      return "data:image/png;base64,AAAA";
    });
    await exportToPNG(el, "radar");
    look.mockRestore();
    expect(line.hasAttribute("style")).toBe(false);
    expect(path.style.getPropertyValue("stroke")).toBe("rgb(1, 1, 1)");
  });
});
