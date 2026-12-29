import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { HotspotMatrix, PILE_MAX } from "@/app/(tools)/tech-debt/hotspot-matrix";
import { ScoreTag, SprintStrokes } from "@/app/(tools)/tech-debt/score-tag";
import { topPlaces } from "@/app/(tools)/tech-debt/view";
import { WALLS, WEIGHTS } from "@/lib/ink/drawings/options/tech-debt";
import type { TechDebtItem } from "@/lib/stores/workspace-types";

/**
 * The drawn debt tracker: a slip on the map for every open item, a stroke for
 * every sprint one was left, and a crack or a weight for every step of a rating.
 */

const debt = (id: string, patch: Partial<TechDebtItem> = {}): TechDebtItem => ({
  id,
  title: id,
  impact: 3,
  effort: 3,
  raisedAt: "2026-12-01",
  ...patch,
});

const gridWith = (cells: [impact: number, effort: number, count: number][]) => {
  const grid = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0]);
  for (const [i, e, n] of cells) grid[i - 1][e - 1] = n;
  return grid;
};

describe("the hotspot map", () => {
  it("puts each number in its own row and column, impact 5 at the top", () => {
    render(
      <HotspotMatrix
        grid={gridWith([
          [5, 1, 2],
          [1, 5, 1],
        ])}
      />
    );
    const table = screen.getByRole("table", { name: /Open debt by impact/ });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(6);
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("I5");
    expect(
      within(rows[1])
        .getAllByRole("cell")
        .map((c) => c.textContent)
    ).toEqual(["2", "0", "0", "0", "0"]);
    expect(within(rows[5]).getAllByRole("cell")[4]).toHaveTextContent(/^1$/);
  });

  it("piles a slip for each item, and only the number grows past the last one", () => {
    const { container } = render(
      <HotspotMatrix
        grid={gridWith([
          [5, 1, 1],
          [4, 2, 3],
          [3, 3, 40],
        ])}
      />
    );
    const piles = Array.from(container.querySelectorAll("[data-slips]"));
    expect(piles.map((p) => p.getAttribute("data-slips"))).toEqual(["1", "3", String(PILE_MAX)]);
    expect(piles.map((p) => p.querySelectorAll("g").length)).toEqual([1, 3, PILE_MAX]);
    expect(screen.getByText("40")).toBeInTheDocument();
  });

  it("draws no pile on an empty map", () => {
    const { container } = render(<HotspotMatrix grid={gridWith([])} />);
    expect(container.querySelector("[data-slips]")).toBeNull();
    expect(screen.getAllByRole("cell")).toHaveLength(25);
  });
});

describe("a row", () => {
  it("writes the score with one decimal", () => {
    render(<ScoreTag score={4 / 3} />);
    expect(screen.getByText("1.3")).toBeInTheDocument();
  });

  it("marks a stroke for a sprint, up to twenty-five and dots for more", () => {
    const strokes = (sprints: number | null) => {
      const { container, unmount } = render(<SprintStrokes sprints={sprints} />);
      const n = container.querySelector("[data-strokes]")?.getAttribute("data-strokes") ?? null;
      const more = container.textContent;
      unmount();
      return [n, more];
    };
    expect(strokes(null)).toEqual([null, ""]);
    expect(strokes(0)).toEqual([null, ""]);
    expect(strokes(6)).toEqual(["6", ""]);
    expect(strokes(25)).toEqual(["25", ""]);
    expect(strokes(64)).toEqual(["25", "…"]);
  });

  it("numbers the first three open items as the list lies", () => {
    const list = [
      debt("a"),
      debt("paid", { resolvedAt: "2026-12-20" }),
      debt("b", { impact: 5 }),
      debt("c"),
      debt("d"),
    ];
    expect(Array.from(topPlaces(list))).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
    expect(topPlaces([debt("only")]).size).toBe(0);
    expect(topPlaces([]).size).toBe(0);
  });
});

describe("the two scales", () => {
  it("add a crack and a weight with every step", () => {
    const painted = (d: { strokes: { fill?: string }[] }) => d.strokes.filter((s) => s.fill).length;
    expect(WALLS.map((w) => w.strokes.length - WALLS[0].strokes.length)).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
    expect(WEIGHTS.map(painted)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});
