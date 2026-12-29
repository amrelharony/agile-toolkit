import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { buildExample } from "@/app/(tools)/weighted-decision/example";
import {
  BAR_THICK,
  SCALES,
  TIE_SHARE,
  nameLines,
  scalesLayout,
  scoreBar,
  traySlots,
  weighing,
  weightSide,
} from "@/app/(tools)/weighted-decision/weigh";
import { ScoreBar } from "@/app/(tools)/weighted-decision/weigh-art";
import { textWidth } from "@/lib/charts/chart-text";
import { matrixResult, sharePercents, tieMargin } from "@/lib/weighted/model";

/** Where the weights, the bars and the scales stand: worked out from the matrix, exactly. */

const matrix = (weights: number[], rows: Record<string, (number | null)[]>) => {
  const criteria = weights.map((weight, i) => ({
    id: `c${i}`,
    name: `Criterion ${i}`,
    weight,
    matrixId: "m",
  }));
  const options = Object.entries(rows).map(([name, scores]) => ({
    id: name,
    name,
    matrixId: "m",
    scores: Object.fromEntries(scores.flatMap((v, i) => (v === null ? [] : [[`c${i}`, v]]))),
  }));
  return { criteria, options, result: matrixResult("m", criteria, options) };
};

describe("the weights in their box", () => {
  it("are as wide as their shares, side by side, without the ones not counted", () => {
    const { result } = matrix([3, 0, 1], { A: [5, 5, 5] });
    const slots = traySlots(result.criteria, sharePercents(result.criteria), 400);
    expect(slots.map((s) => [s.index, s.x, s.width, s.percent])).toEqual([
      [0, 0, 300, "75%"],
      [2, 300, 100, "25%"],
    ]);
  });

  it("leave a percent out where it has no room, and keep the name", () => {
    const { result } = matrix([97, 3], { A: [5, 5] });
    const [wide, thin] = traySlots(result.criteria, sharePercents(result.criteria), 300);
    expect(wide.lines).toEqual(["Criterion 0"]);
    expect([thin.percent, thin.lines]).toEqual([undefined, ["Criterion 1"]]);
    // It ends with the box, not under a neighbour or past the edge.
    expect(thin.name.row).toBe(0);
    expect(thin.name.x).toBeLessThan(thin.x);
    expect(nameLines("Fit with our stack", 40)).toEqual([]);
    expect(nameLines("Fit with our stack", 80)).toEqual(["Fit with our", "stack"]);
  });

  it("are all named, taking turns on the lines where they are narrow, or none is", () => {
    const rows = (weights: number[], width: number) => {
      const { result } = matrix(weights, { A: weights.map(() => 5) });
      return traySlots(result.criteria, sharePercents(result.criteria), width).map((s) =>
        s.lines.length > 0 ? s.name.row : null
      );
    };
    expect(rows([4, 1, 4, 1], 900)).toEqual([0, 0, 0, 0]);
    expect(rows([4, 1, 4, 1], 200)).toEqual([0, 1, 0, 1]);
    // Two of 90% crowd out the rest: a name on some of them would mislead.
    expect(rows([90, 1, 1, 1, 1, 1, 1, 1], 300)).toEqual(Array(8).fill(null));
  });

  it("never lay one name over another", () => {
    const { result } = matrix([3, 2, 2, 1, 1, 1], { A: [5, 5, 5, 5, 5, 5] });
    const slots = traySlots(result.criteria, sharePercents(result.criteria), 281);
    const spans = slots.map((s) => {
      const half = textWidth(s.lines[0]) / 2;
      return { row: s.name.row, from: s.name.x - half, to: s.name.x + half };
    });
    for (const a of spans) {
      expect(a.from).toBeGreaterThanOrEqual(0);
      expect(a.to).toBeLessThanOrEqual(281);
      for (const b of spans) {
        if (a !== b && a.row === b.row) expect(a.to <= b.from || b.to <= a.from).toBe(true);
      }
    }
  });

  it("have brass in proportion: four times the weight is twice the side", () => {
    expect([4, 1, 0].map((w) => weightSide(w, 4))).toEqual([30, 15, 0]);
    expect(weightSide(1, 1000)).toBe(7);
    expect(weightSide(0, 0)).toBe(0);
  });
});

describe("a score's bar", () => {
  it("is as long as the score and as thick as the weight", () => {
    expect(scoreBar(10, 4, 4, 10)).toEqual({ length: 100, thick: BAR_THICK });
    expect(scoreBar(5, 2, 4, 10)).toEqual({ length: 50, thick: BAR_THICK / 2 });
    expect(scoreBar(8, 0, 4, 10)).toEqual({ length: 0, thick: 0 });
    expect(scoreBar(8, 1, 1000, 10).thick).toBe(1.5);
  });

  it("isn't drawn for a cell that is empty or off the scale", () => {
    const bars = (cell: Parameters<typeof ScoreBar>[0]["cell"]) =>
      render(<ScoreBar cell={cell} weight={1} maxWeight={1} />).container.querySelectorAll(
        "[style]"
      ).length;
    expect(bars({ kind: "scored", value: 7 })).toBe(1);
    expect(bars({ kind: "empty" })).toBe(0);
    expect(bars({ kind: "off", value: 14 })).toBe(0);
  });
});

describe("the scales", () => {
  it("carry the leader and the next, each criterion as high as its points", () => {
    const ex = buildExample("2026-12-15T00:00:00.000Z");
    const result = matrixResult(ex.matrix.id, ex.criteria, ex.options);
    const w = weighing(result, ex.options)!;
    expect(w.pans.map((p) => [p.name, p.total])).toEqual([
      ["Unleash", 59],
      ["LaunchDarkly", 58],
    ]);
    // Heaviest first, from the plate up.
    expect(w.pans[0].slabs.map((s) => s.points)).toEqual([24, 14, 18, 3]);
    expect(w.pans[1].slabs.map((s) => s.points)).toEqual([18, 20, 10, 10]);
    const [left, right] = scalesLayout(w, 368);
    expect(left.plate - left.top).toBeCloseTo(SCALES.stack);
    expect(right.plate - right.top).toBeCloseTo((SCALES.stack * 58) / 59);
    expect(left.slabs[0].height).toBeCloseTo((SCALES.stack * 24) / 59);
    // The two stand clear of each other on a phone too.
    for (const width of [264, 290, 368, 420]) {
      const [a, b] = scalesLayout(w, width);
      expect(a.x + a.half + 4).toBeLessThan(b.x - b.half - 4);
    }
  });

  it("hang level when equal, leave the dial's middle past a tie, and stop at the end", () => {
    const lean = (a: number, b: number) => {
      const m = matrix([1, 1], { A: [a, a], B: [b, b] });
      return { lean: weighing(m.result, m.options)!.lean, tie: m.result.tie !== null };
    };
    expect(lean(5, 5)).toEqual({ lean: 0, tie: true });
    // One point apart on both is 2 against a margin of 1.41.
    expect(lean(6, 5)).toEqual({
      lean: (2 / tieMargin([{ weight: 1 }, { weight: 1 }])) * TIE_SHARE,
      tie: false,
    });
    expect(lean(6, 5).lean).toBeGreaterThan(TIE_SHARE);
    expect(lean(10, 1)).toEqual({ lean: 1, tie: false });
  });

  it("aren't drawn for one option, or where an unfinished one is sure to win", () => {
    const one = matrix([1, 1], { A: [5, 5], B: [5, null] });
    expect(weighing(one.result, one.options)).toBeNull();
    const overtaken = matrix([3, 3], { A: [10, null], B: [3, 3], C: [2, 2] });
    expect(weighing(overtaken.result, overtaken.options)).toBeNull();
    const none = matrix([0, 0], { A: [5, 5], B: [6, 6] });
    expect(weighing(none.result, none.options)).toBeNull();
  });
});
