import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WardleyComponent } from "@/lib/stores/workspace-types";
import { covered, labelSpots, wordBeside } from "@/app/(tools)/wardley-map/labels";

/**
 * The drawn map: every dot at its own numbers, the dashed ring where the form's
 * numbers would put the next one, and the average's flag on its ruler.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { WardleyMapClient } from "@/app/(tools)/wardley-map/wardley-map-client";

const at = (id: string, evolution: number, visibility: number): WardleyComponent => ({
  id,
  name: `Part ${id}`,
  evolution,
  visibility,
});

function open(components: WardleyComponent[], links: [string, string][] = []) {
  useWorkspaceStore.setState({
    wardleyMaps: [
      {
        id: "wardleyMap:current",
        components,
        links: links.map(([fromId, toId]) => ({ id: `${fromId}-${toId}`, fromId, toId })),
      },
    ],
  });
  render(<WardleyMapClient />);
}

const map = () => screen.getByRole("img", { name: "Wardley map canvas" });
/** The plot's own box: 0–1 on both axes. */
const plot = () => {
  const [, , w, h] = map()
    .querySelector("svg.overflow-visible")!
    .getAttribute("viewBox")!
    .split(" ")
    .map(Number);
  return { w, h };
};
const ring = () => map().querySelector("[data-next-dot] circle");
const place = (c: Element) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))];

beforeEach(() => useWorkspaceStore.setState({ wardleyMaps: [] }));

describe("the dots", () => {
  it("stand at their own numbers, at the edge when a stored one is outside 0–1", () => {
    open([at("a", 0, 0), at("b", 0.25, 0.9), at("c", 1, 1), at("d", 7, -2)]);
    const { w, h } = plot();
    const dots = Array.from(map().querySelectorAll("g:not([data-next-dot]) > circle")).map(place);
    expect(dots).toEqual([
      [0, h],
      [w / 4, expect.closeTo(h * 0.1, 5)],
      [w, 0],
      [w, h],
    ]);
  });

  it("are joined by a line for each link that has both ends", () => {
    open([at("a", 0.1, 0.9), at("b", 0.8, 0.2)], [["a", "b"]]);
    const { w, h } = plot();
    const line = Array.from(map().querySelectorAll("path.ink-rule:not([stroke-dasharray])"))
      .map((p) => p.getAttribute("d")!)
      .find((d) => d.startsWith(`M${w * 0.1} ${Math.round(h) / 10}`));
    expect(line).toMatch(new RegExp(`${w * 0.8} ${h * 0.8}$`));
  });
});

describe("where the next component would land", () => {
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("follows the form's two numbers, 0 and 1 included", () => {
    open([]);
    const { w, h } = plot();
    expect(place(ring()!)).toEqual([w / 2, h / 2]);
    type("Evolution (0-1)", "0");
    type("Visibility (0-1)", "1");
    expect(place(ring()!)).toEqual([0, 0]);
    expect(map().querySelector("[data-next-dot] text")).toHaveTextContent("Genesis");
  });

  it("is nowhere while a number is blank or outside 0–1", () => {
    open([]);
    for (const bad of ["", "7", "-0.1"]) {
      type("Evolution (0-1)", bad);
      expect(ring()).toBeNull();
      type("Evolution (0-1)", "0.9");
      expect(map().querySelector("[data-next-dot] text")).toHaveTextContent("Commodity");
    }
  });

  it("writes its stage where nothing else is written, or not at all", () => {
    const size = { w: 300, h: 200 };
    const free = wordBeside(150, 100, "Product", [], size)!;
    expect(free.y).toBeLessThan(100);
    // At the top edge there is no room above it.
    expect(wordBeside(150, 4, "Product", [], size)!.y).toBeGreaterThan(4);
    const dots = [{ id: "a", name: "Payments", cx: 130, cy: 84 }];
    const taken = covered(dots, labelSpots(dots, size.h, size.w));
    expect(wordBeside(150, 100, "Product", taken, size)!.y).toBeGreaterThan(100);
    expect(wordBeside(150, 100, "Product", [{ x0: 0, x1: 300, y0: 0, y1: 200 }], size)).toBeNull();
  });
});

describe("the average evolution", () => {
  const tile = () => screen.getByText("Avg evolution").parentElement!.nextElementSibling!;

  it("has its flag at the average, and none without components", () => {
    open([at("a", 0.2, 0.5), at("b", 0.6, 0.5)]);
    expect(tile()).toHaveTextContent(/^0\.40$/);
    const flag = tile().querySelector<SVGElement>("svg[style]")!;
    expect(flag.getAttribute("style")).toContain("40%");
  });

  it("has no flag when there is nothing to average", () => {
    open([]);
    expect(tile().querySelector("svg[style]")).toBeNull();
  });

  it("has no flag either when a stored number is broken", () => {
    open([at("a", 0.2, 0.5), at("b", Number.NaN, 0.5)]);
    expect(tile().querySelector("svg[style]")).toBeNull();
  });
});
