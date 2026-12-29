import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { quadrantOf, rankAssumptions } from "@/lib/assumptions/model";
import type { Assumption, AssumptionLevel } from "@/lib/stores/workspace-types";
import {
  AssumptionMap,
  cellAt,
  pictureCell,
  pinCells,
  pinMark,
} from "@/app/(tools)/riskiest-assumption/assumption-map";

const LEVELS = [1, 2, 3, 4, 5] as const;
const rated = (id: string, riskLevel?: number, evidenceLevel?: number): Assumption => ({
  id,
  statement: `Assumption ${id}`,
  riskLevel: riskLevel as AssumptionLevel | undefined,
  evidenceLevel: evidenceLevel as AssumptionLevel | undefined,
  status: "untested",
});
const ranked = (list: Assumption[]) => rankAssumptions(list, []).ranked;

describe("the risk and evidence map", () => {
  it("gives every pair of ratings its own cell, more risk higher, more evidence further right", () => {
    for (const n of [1, 2, 3, 4] as const) {
      expect(cellAt(n + 1, 1).top).toBeLessThan(cellAt(n, 1).top);
      expect(cellAt(1, n + 1).left).toBeGreaterThan(cellAt(1, n).left);
    }
    expect(cellAt(5, 1).left).toBe(0);
    const spots = LEVELS.flatMap((r) => LEVELS.map((e) => JSON.stringify(cellAt(r, e))));
    expect(new Set(spots).size).toBe(25);
  });

  it("puts a pin in the pane its ranking puts it in", () => {
    const all = LEVELS.flatMap((r) => LEVELS.map((e) => rated(`${r}${e}`, r, e)));
    for (const cell of pinCells(ranked(all))) {
      const [risk, evidence] = cell.key.split(":").map(Number);
      expect(cell.pane).toBe(quadrantOf(rated("x", risk, evidence)));
    }
  });

  it("draws nothing for an unrated one, and counts a crowded cell", () => {
    expect(pinCells(ranked([]))).toEqual([]);
    expect(pinCells(ranked([rated("a", 5)]))).toEqual([]);
    const { container } = render(
      <AssumptionMap ranked={ranked(Array.from({ length: 7 }, (_, i) => rated(`${i}`, 5, 1)))} />
    );
    expect(container.querySelector('[data-cell="5:1"]')?.textContent).toBe("123+4");
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("writes a rank on its pin while it is two figures at most", () => {
    expect([1, 42, 99, 100, 1000].map(pinMark)).toEqual([1, 42, 99, "", ""]);
    expect(pinMark(undefined)).toBe("");
  });

  it("keeps a pane's picture off the pins, and drops it when every cell has one", () => {
    expect(pictureCell("solid", new Set())).toBe("1:5");
    expect(pictureCell("solid", new Set(["1:5"]))).toBe("1:4");
    expect(pictureCell("solid", new Set(["1:5", "1:4", "2:4", "2:5"]))).toBeUndefined();
  });
});
