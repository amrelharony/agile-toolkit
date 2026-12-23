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
  { id: "d", name: "Power", evolution: 0.95, visibility: 0.05 },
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
    expect([a.x, a.y]).toEqual([a.cx + 8, a.cy + 3]);
    const ys = [a.y, b.y, c.y].sort((p, q) => p - q);
    expect(ys[1] - ys[0]).toBeGreaterThanOrEqual(LABEL_LINE - 3);
    expect(ys[2] - ys[1]).toBeGreaterThanOrEqual(LABEL_LINE - 3);
  });

  it("leaves a label with room where it was, and the stored coordinates as they were", () => {
    render(<WardleyMapClient />);
    const d = labelOf("Power");
    expect([d.x, d.y]).toEqual([d.cx + 8, d.cy + 3]);
    const stored = useWorkspaceStore.getState().wardleyMaps?.[0].components;
    expect(stored).toEqual(COMPONENTS);
    // Both stay in the list.
    expect(screen.getAllByRole("button", { name: /^Remove (Payments|Billing)$/ })).toHaveLength(2);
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
    expect(spots.get("a")).toEqual({ x: 108, y: 103 });
    expect(spots.get("b")).toEqual({ x: 108, y: 103 + LABEL_LINE });
    expect(spots.get("c")).toEqual({ x: 108, y: 103 - LABEL_LINE });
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
    expect(spots.get("a")).toEqual({ x: 108, y: 103 });
    expect(spots.get("b")).toEqual({ x: 208, y: 103 });
    expect(spots.get("c")).toEqual({ x: 108, y: 103 + LABEL_LINE });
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
    expect(spots.get("a")).toEqual({ x: 108, y: 103 });
    expect(spots.get("c")).toEqual({ x: 108, y: 103 + LABEL_LINE });
    expect(spots.get("b")).toEqual({ x: 108, y: 103 - LABEL_LINE });
    // No moved label sits on another dot's line (its own label's spot).
    for (const dot of dots) {
      for (const other of dots) {
        if (other.id === dot.id || other.cy === dot.cy) continue;
        expect(spots.get(dot.id)!.y).not.toBe(other.cy + 3);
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
    expect(spots.get("b")).toEqual({ x: 108, y: 299 - LABEL_LINE });
  });
});
