import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { riskMatrix } from "@/app/(tools)/risk-register/analysis";
import {
  RiskMap,
  letterLevels,
  marksOf,
  movesOf,
  pinsOf,
  slotsFor,
} from "@/app/(tools)/risk-register/risk-map";
import {
  LEVEL_SPANS,
  ScoreRuler,
  ScoreTag,
  scoreMarks,
} from "@/app/(tools)/risk-register/score-art";
import { riskLevel } from "@/lib/risks/model";
import type { Risk } from "@/lib/stores/workspace-types";

/** The register's map and ruler: every pin, arrow and mark lies where its rating is. */

const risk = (id: string, over: Partial<Risk> = {}): Risk => ({
  id,
  title: `Risk ${id}`,
  probability: 3,
  impact: 3,
  status: "open",
  raisedAt: "2026-10-01",
  ...over,
});
const numbered = (list: readonly Risk[]) => (id: string) => list.findIndex((r) => r.id === id) + 1;

describe("the pins", () => {
  const list = [
    risk("a", { probability: 4, impact: 4, residualProbability: 2, residualImpact: 3 }),
    risk("b", { probability: 2, impact: 5 }),
    risk("c", { status: "closed" }),
    risk("d", { probability: 1, impact: 1, residualProbability: 1, residualImpact: 1 }),
  ];

  it("are the active risks at their rating, numbered as the list is", () => {
    expect(pinsOf(list, "now", numbered(list))).toEqual([
      { id: "a", n: 1, title: "Risk a", p: 4, i: 4 },
      { id: "b", n: 2, title: "Risk b", p: 2, i: 5 },
      { id: "d", n: 4, title: "Risk d", p: 1, i: 1 },
    ]);
  });

  it("after mitigation are only the rated ones, with the place they left if it changed", () => {
    expect(pinsOf(list, "after", numbered(list))).toEqual([
      { id: "a", n: 1, title: "Risk a", p: 2, i: 3, from: { p: 4, i: 4 } },
      { id: "d", n: 4, title: "Risk d", p: 1, i: 1 },
    ]);
  });

  it("count the same as the table's cells", () => {
    for (const view of ["now", "after"] as const) {
      const { grid } = riskMatrix(list, view);
      const counted = grid.map((row) => row.map(() => 0));
      for (const pin of pinsOf(list, view, numbered(list))) counted[pin.p - 1][pin.i - 1] += 1;
      expect(counted).toEqual(grid);
    }
  });

  it("stand four to a cell; a fuller one shows three and how many more", () => {
    const four = Array.from({ length: 4 }, (_, k) => risk(`r${k}`));
    expect(marksOf(pinsOf(four, "now", numbered(four)), true).get("3-3")).toMatchObject({
      more: 0,
      marks: { length: 4 },
    });
    const sixty = Array.from({ length: 60 }, (_, k) => risk(`r${k}`));
    const cell = marksOf(pinsOf(sixty, "now", numbered(sixty)), false).get("3-3");
    expect(cell?.marks.map((m) => m.n)).toEqual([1, 2, 3]);
    expect(cell?.more).toBe(57);
    expect(new Set(slotsFor(4).map(String)).size).toBe(4);
  });

  it("an arrow runs from the place left to the pin, and none where nothing moved", () => {
    const pins = pinsOf(list, "after", numbered(list));
    const cells = marksOf(pins, true);
    const [move, ...rest] = movesOf(pins, cells, 500);
    expect(rest).toEqual([]);
    // From the middle of P4 I4 (350, 84) to that of P2 I3 (250, 196), 15 px short at each end.
    expect(Math.hypot(move.from[0] - 350, move.from[1] - 84)).toBeCloseTo(15);
    expect(Math.hypot(move.to[0] - 250, move.to[1] - 196)).toBeCloseTo(15);
    expect(move.from[1]).toBeGreaterThan(84);
    expect(move.to[1]).toBeLessThan(196);
  });

  it("each level is lettered in a cell of its own level, the two cells that stand alone too", () => {
    const words = letterLevels(new Map());
    expect(Array.from(words.values()).sort()).toEqual([
      "critical",
      "high",
      "low",
      "medium",
      "medium",
      "medium",
    ]);
    expect(words.get("5-1")).toBe("medium");
    expect(words.get("1-5")).toBe("medium");
    for (const [key, level] of Array.from(words)) {
      const [p, i] = key.split("-").map(Number);
      expect(riskLevel(p * i)).toBe(level);
    }
  });
});

describe("the map", () => {
  it("is still a table whose cells say how many risks are there", () => {
    const list = [
      risk("a", { probability: 4, impact: 4 }),
      risk("b", { probability: 4, impact: 4 }),
    ];
    const { container, getByRole } = render(
      <RiskMap grid={riskMatrix(list, "now").grid} pins={pinsOf(list, "now", numbered(list))} />
    );
    const row = getByRole("row", { name: /^P4/ });
    expect(Array.from(row.querySelectorAll("td .sr-only")).map((s) => s.textContent)).toEqual([
      "0",
      "0",
      "0",
      "2",
      "0",
    ]);
    expect(getByRole("columnheader", { name: "I4" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-pin]")).toHaveLength(2);
  });
});

describe("the score", () => {
  it("has as many notches as its level is high, and the words it had", () => {
    const { container, rerender } = render(<ScoreTag score={16} />);
    expect(container.textContent).toBe("Score 16Critical");
    expect(container.querySelector("[data-notches]")).toHaveAttribute("data-notches", "4");
    rerender(<ScoreTag score={2} />);
    expect(container.querySelector("[data-notches]")).toHaveAttribute("data-notches", "1");
  });

  it("the ruler is ruled off where the levels change", () => {
    expect(LEVEL_SPANS).toEqual([
      { level: "low", from: 1, to: 5 },
      { level: "medium", from: 5, to: 10 },
      { level: "high", from: 10, to: 16 },
      { level: "critical", from: 16, to: 25 },
    ]);
  });

  it("the ruler shows the move once there is one, up as well as down", () => {
    const kinds = (now: number, after: number | null) =>
      scoreMarks(now, after)
        .filter((m) => m.kind !== "gate")
        .map((m) => ("from" in m ? [m.kind, m.from, m.to] : [m.kind, m.at]));
    expect(kinds(9, null)).toEqual([["now", 9]]);
    expect(kinds(9, 9)).toEqual([["now", 9]]);
    expect(kinds(16, 6)).toEqual([
      ["before", 16],
      ["move", 16, 6],
      ["now", 6],
    ]);
    expect(kinds(4, 20)).toEqual([
      ["before", 4],
      ["move", 4, 20],
      ["now", 20],
    ]);
    const { container } = render(<ScoreRuler now={25} after={1} />);
    expect(container.innerHTML).toContain("left: 100%");
    expect(container.innerHTML).toContain("left: 0%");
  });
});
