/**
 * An empty field in an exported picture keeps its example in the muted
 * placeholder colour. html-to-image writes a field's text fill onto its copy,
 * where it beats the placeholder's colour: a half-empty feature spec looked
 * filled in with "GPT-5" and the other examples.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

const MUTED = "rgb(87, 78, 68)";
const fillOf = (el: HTMLElement) => el.style.getPropertyValue("-webkit-text-fill-color");

beforeEach(() => {
  h.toPng.mockReset();
  h.saveAs.mockReset();
  // jsdom's own name reads like Safari's, where drawPicture takes a longer way (draw-picture.test).
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Chrome");
  // jsdom has no styles for ::placeholder.
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
    pseudo === "::placeholder" ? ({ color: MUTED } as CSSStyleDeclaration) : real(el)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

it("draws the example of an empty field in the placeholder's colour, only while the picture is taken", async () => {
  const el = document.createElement("div");
  el.innerHTML = `<input id="empty" placeholder="GPT-5" /><textarea id="area" placeholder="Why"></textarea>
    <input id="typed" placeholder="GPT-5" value="Lime" />`;
  document.body.appendChild(el);
  const [empty, area, typed] = ["#empty", "#area", "#typed"].map(
    (q) => el.querySelector<HTMLElement>(q)!
  );
  h.toPng.mockImplementation(async () => {
    expect([empty, area, typed].map(fillOf)).toEqual([MUTED, MUTED, ""]);
    return "data:image/png;base64,AAAA";
  });
  await exportToPNG(el, "ai-feature-spec");
  expect(h.saveAs).toHaveBeenCalled();
  expect([empty, area, typed].map(fillOf)).toEqual(["", "", ""]);
});

it("puts the page back when the picture can't be taken", async () => {
  const el = document.createElement("div");
  el.innerHTML = `<input id="empty" placeholder="GPT-5" />`;
  document.body.appendChild(el);
  h.toPng.mockRejectedValue(new Error("no canvas"));
  await expect(exportToPNG(el, "ai-feature-spec")).rejects.toThrow("no canvas");
  expect(fillOf(el.querySelector<HTMLElement>("#empty")!)).toBe("");
});

it("leaves no colour behind when a second export starts during the first", async () => {
  const el = document.createElement("div");
  el.innerHTML = `<input id="empty" placeholder="GPT-5" />`;
  document.body.appendChild(el);
  const finish: ((url: string) => void)[] = [];
  h.toPng.mockImplementation(() => new Promise<string>((resolve) => finish.push(resolve)));
  const first = exportToPNG(el, "one");
  await vi.waitFor(() => expect(finish).toHaveLength(1));
  const second = exportToPNG(el, "two");
  await vi.waitFor(() => expect(finish).toHaveLength(2));
  finish.forEach((done) => done("data:image/png;base64,AAAA"));
  await Promise.all([first, second]);
  expect(fillOf(el.querySelector<HTMLElement>("#empty")!)).toBe("");
});

it("takes the muted colour where the browser gives the field's own for its placeholder (Safari)", async () => {
  vi.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({ color: "rgb(16, 47, 53)", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration
  );
  const el = document.createElement("div");
  el.innerHTML = `<input id="empty" placeholder="GPT-5" />`;
  document.body.appendChild(el);
  h.toPng.mockImplementation(async () => {
    expect(fillOf(el.querySelector<HTMLElement>("#empty")!)).toBe("var(--muted-foreground)");
    return "data:image/png;base64,AAAA";
  });
  await exportToPNG(el, "dependency-map");
  expect(h.toPng).toHaveBeenCalled();
});
