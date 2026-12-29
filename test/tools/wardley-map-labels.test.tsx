import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WardleyComponent } from "@/lib/stores/workspace-types";
import { LABEL_LINE, labelSpots } from "@/app/(tools)/wardley-map/labels";

/**
 * Components at the same coordinates (or nearly) used to draw their names
 * over each other on the map, though both stayed in the list and the stats
 * (audit V3 T075). Their labels are stacked a line apart now; the stored
 * coordinates and the dots don't move, and a label with room keeps its
 * place right of its dot.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { WardleyMapClient } from "@/app/(tools)/wardley-map/wardley-map-client";

const WM_ID = "wardleyMap:current";
const COMPONENTS: WardleyComponent[] = [
  { id: "a", name: "Payments", evolution: 0.5, visibility: 0.5 },
  { id: "b", name: "Billing", evolution: 0.5, visibility: 0.5 },
  { id: "c", name: "Ledger", evolution: 0.52, visibility: 0.51 },
  { id: "d", name: "Power", evolution: 0.8, visibility: 0.05 },
];

/** The map's label for `name`, and the dot drawn just before it. */
function labelOf(name: string) {
  const svg = screen.getByRole("img", { name: "Wardley map canvas" });
  const text = Array.from(svg.querySelectorAll("text")).find((t) => t.textContent === name)!;
  const dot = text.parentElement!.querySelector("circle")!;
  const n = (el: Element, a: string) => Number(el.getAttribute(a));
  return { x: n(text, "x"), y: n(text, "y"), cx: n(dot, "cx"), cy: n(dot, "cy") };
}

beforeEach(() => {
  useWorkspaceStore.setState({
    wardleyMaps: [{ id: WM_ID, components: COMPONENTS.map((c) => ({ ...c })), links: [] }],
  });
});

describe("Wardley Map labels at the same spot", () => {
  it("stacks the names of components at the same or nearly the same coordinates", () => {
    render(<WardleyMapClient />);
    const a = labelOf("Payments");
    const b = labelOf("Billing");
    const c = labelOf("Ledger");
    // The dots stay where the coordinates put them.
    expect([b.cx, b.cy]).toEqual([a.cx, a.cy]);
    // The first keeps its place; the others take free lines a line apart.
    expect([a.x, a.y]).toEqual([a.cx + 11, a.cy + 4]);
    const ys = [a.y, b.y, c.y].sort((p, q) => p - q);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(LABEL_LINE - 3);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(LABEL_LINE - 3);
  });

  it("leaves a label with room where it was, and the stored coordinates as they were", () => {
    render(<WardleyMapClient />);
    const d = labelOf("Power");
    expect([d.x, d.y]).toEqual([d.cx + 11, d.cy + 4]);
    const stored = useWorkspaceStore.getState().wardleyMaps?.[0].components;
    expect(stored).toEqual(COMPONENTS);
    // Both stay in the list.
    expect(screen.getAllByRole("button", { name: /^Remove (Payments|Billing)$/ })).toHaveLength(2);
  });
});

/**
 * Widths of names at the map's font and size (12), measured in Chromium
 * (getBBox): jsdom has no layout, and this map is 376 wide.
 */
const WIDTH: Record<string, number> = {
  Electricity: 57.4,
  "Cloud hosting": 79.6,
  "Card payments": 87.6,
  "Database hosting": 100.2,
  "Payment gateway": 102,
  Power: 36.5,
  "Data centre": 66.4,
  WWWWWWWWWW: 122.9,
  "بوابة الدفع": 42.2,
};
const MAP_W = 376;
const MAP_H = 298;
/** Where a name is really drawn, from its spot and its measured width. */
const drawn = (name: string, spot: { x: number; y: number; anchor?: "end" }) => {
  const w = WIDTH[name];
  const x0 = spot.anchor === "end" ? spot.x - w : spot.x;
  return { x0, x1: x0 + w, y0: spot.y - 10, y1: spot.y + 4 };
};

describe("names on the Commodity side (137)", () => {
  it("draws every name inside the map, left of its dot when the right has no room", () => {
    const at = Object.keys(WIDTH).flatMap((name) =>
      [0.7, 0.8, 0.85, 0.9, 0.95, 1].map((evolution) => ({ name, cx: 60 + evolution * 300 }))
    );
    for (const { name, cx } of at) {
      const spot = labelSpots([{ id: "a", name, cx, cy: 100 }], MAP_H, MAP_W).get("a")!;
      const box = drawn(name, spot);
      expect(spot.text).toBeUndefined();
      expect(box.x0, `${name} at ${cx}`).toBeGreaterThanOrEqual(0);
      expect(box.x1, `${name} at ${cx}`).toBeLessThanOrEqual(MAP_W);
      // Beside its dot, on its line.
      expect(spot.y).toBe(104);
      expect([cx + 11, cx - 11]).toContain(spot.x);
    }
    // A name that fits on the right stays there.
    const fits = labelSpots([{ id: "a", name: "Payment gateway", cx: 240, cy: 66 }], MAP_H, MAP_W);
    expect(fits.get("a")).toEqual({ x: 251, y: 70 });
  });

  it("keeps a name drawn on the left off the dots and names there, and names apart", () => {
    const dots = [
      { id: "a", name: "Card payments", cx: 300, cy: 141 },
      { id: "b", name: "Electricity", cx: 345, cy: 141 },
      { id: "c", name: "Cloud hosting", cx: 345, cy: 141 },
      { id: "d", name: "Data centre", cx: 330, cy: 136 },
    ];
    const spots = labelSpots(dots, MAP_H, MAP_W);
    const boxes = dots.map((d) => drawn(d.name, spots.get(d.id)!));
    boxes.forEach((a, i) => {
      expect(a.x1).toBeLessThanOrEqual(MAP_W);
      for (const b of boxes.slice(i + 1)) {
        expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false);
      }
      for (const dot of dots) {
        const over =
          a.x0 < dot.cx + 7 && a.x1 > dot.cx - 7 && a.y0 < dot.cy + 7 && a.y1 > dot.cy - 7;
        expect(over, `${dots[i].name} over ${dot.name}'s dot`).toBe(false);
      }
    });
  });

  it("cuts a name neither side holds, on the side with more room", () => {
    const name = "A very long component name nobody will shorten for the map";
    const spots = labelSpots(
      [
        { id: "left", name, cx: 100, cy: 60 },
        { id: "right", name: `${name}, and then some`, cx: 330, cy: 200 },
      ],
      MAP_H,
      MAP_W
    );
    expect(spots.get("left")).toMatchObject({ x: 111, y: 64 });
    expect(spots.get("left")!.text).toMatch(/^A very long component name .*…$/);
    expect(spots.get("right")).toMatchObject({ x: 319, y: 204, anchor: "end" });
    expect(spots.get("right")!.text).toMatch(/^A very long component name .*…$/);
  });

  it("ends the name at its dot on the page's own map", () => {
    useWorkspaceStore.setState({
      wardleyMaps: [
        {
          id: WM_ID,
          components: [{ id: "e", name: "Electricity", evolution: 0.95, visibility: 0.2 }],
          links: [],
        },
      ],
    });
    render(<WardleyMapClient />);
    const e = labelOf("Electricity");
    expect([e.x, e.y]).toEqual([e.cx - 11, e.cy + 4]);
    const text = Array.from(document.querySelectorAll("svg text")).find(
      (t) => t.textContent === "Electricity"
    );
    expect(text).toHaveAttribute("text-anchor", "end");
  });
});

describe("labelSpots", () => {
  it("puts the second label a line below the first, and a third a line above", () => {
    const spots = labelSpots(
      [
        { id: "a", name: "Alpha", cx: 100, cy: 100 },
        { id: "b", name: "Beta", cx: 100, cy: 100 },
        { id: "c", name: "Gamma", cx: 100, cy: 100 },
      ],
      300
    );
    expect(spots.get("a")).toEqual({ x: 111, y: 104 });
    expect(spots.get("b")).toEqual({ x: 111, y: 104 + LABEL_LINE });
    expect(spots.get("c")).toEqual({ x: 111, y: 104 - LABEL_LINE });
  });

  it("leaves labels that don't touch alone, side by side or a line apart", () => {
    const spots = labelSpots(
      [
        { id: "a", name: "Alpha", cx: 100, cy: 100 },
        { id: "b", name: "Beta", cx: 200, cy: 100 },
        { id: "c", name: "Gamma", cx: 100, cy: 100 + LABEL_LINE },
      ],
      300
    );
    expect(spots.get("a")).toEqual({ x: 111, y: 104 });
    expect(spots.get("b")).toEqual({ x: 211, y: 104 });
    expect(spots.get("c")).toEqual({ x: 111, y: 104 + LABEL_LINE });
  });

  it("never moves a label level with another component's dot", () => {
    // Beta shares Alpha's spot; Gamma's dot is a line below theirs, so the
    // line below is Gamma's: a name moved there would read as Gamma's.
    const dots = [
      { id: "a", name: "Alpha", cx: 100, cy: 100 },
      { id: "b", name: "Beta", cx: 100, cy: 100 },
      { id: "c", name: "Gamma", cx: 100, cy: 100 + LABEL_LINE },
    ];
    const spots = labelSpots(dots, 300);
    expect(spots.get("a")).toEqual({ x: 111, y: 104 });
    expect(spots.get("c")).toEqual({ x: 111, y: 104 + LABEL_LINE });
    expect(spots.get("b")).toEqual({ x: 111, y: 104 - LABEL_LINE });
    // No moved label sits on another dot's line (its own label's spot).
    for (const dot of dots) {
      for (const other of dots) {
        if (other.id === dot.id || other.cy === dot.cy) continue;
        expect(spots.get(dot.id)!.y).not.toBe(other.cy + 4);
      }
    }
  });

  it("keeps a moved label inside the map", () => {
    const spots = labelSpots(
      [
        { id: "a", name: "Alpha", cx: 100, cy: 296 },
        { id: "b", name: "Beta", cx: 100, cy: 296 },
      ],
      300
    );
    // Below the bottom there's no room, so the second goes up a line.
    expect(spots.get("b")).toEqual({ x: 111, y: 300 - LABEL_LINE });
  });
});
