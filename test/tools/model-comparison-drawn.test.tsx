/**
 * What Model Comparison draws from its rows: the bars and rings of the table,
 * and the map of price against quality.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { layoutMap, onMap, scaleEnd } from "@/app/(tools)/model-comparison/cost-map";
import { ModelComparisonClient } from "@/app/(tools)/model-comparison/model-comparison-client";
import { columnMarks } from "@/app/(tools)/model-comparison/table-marks";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ModelEntry } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const model = (id: string, over: Partial<ModelEntry> = {}): ModelEntry => ({
  id,
  name: `model-${id}`,
  vendor: "Acme",
  status: "evaluation",
  ...over,
});

describe("Model Comparison: the marks of a column", () => {
  it("scales each column to its largest value and rings the best one", () => {
    const { max, best } = columnMarks([
      model("a", { inputCostPer1k: 0, latencyP50Ms: 200, latencyP95Ms: 900, evalScore: 0.7 }),
      model("b", { inputCostPer1k: 4, latencyP50Ms: 300, evalScore: 0.9 }),
    ]);
    expect(max.inputCostPer1k).toBe(4);
    expect(best.inputCostPer1k).toBe(0);
    expect(best.evalScore).toBe(0.9);
    // One scale for both latencies, so the two bars of a row compare.
    expect(max.latencyP50Ms).toBe(900);
    expect(max.latencyP95Ms).toBe(900);
  });

  it("rings nothing with no value, with one value, or when all are the same", () => {
    expect(columnMarks([]).best).toEqual({});
    expect(columnMarks([]).max.evalScore).toBe(0);
    expect(
      columnMarks([
        model("a", { evalScore: 0.8, outputCostPer1k: 2 }),
        model("b", { evalScore: 0.8 }),
      ]).best
    ).toEqual({});
  });
});

describe("Model Comparison: the map", () => {
  const place = (models: ModelEntry[], width = 700) => layoutMap(models.filter(onMap), width);

  it("ends its scale at the next round price", () => {
    expect([0, 0.0016, 0.025, 1, 7].map(scaleEnd)).toEqual([1, 0.002, 0.05, 1, 10]);
  });

  it("puts a free perfect model in the corner and a dearer, weaker one down and right of it", () => {
    const map = place([
      model("a", { outputCostPer1k: 0, evalScore: 1 }),
      model("b", { outputCostPer1k: 1, evalScore: 0 }),
      model("c", { outputCostPer1k: 0.5, evalScore: 0.5 }),
    ]);
    const [best, worst, middle] = map.dots;
    expect([best.x, best.y]).toEqual([map.plot.left, map.plot.top]);
    expect(worst.x).toBeCloseTo(map.plot.right);
    expect(worst.y).toBeCloseTo(map.plot.bottom);
    expect(middle.x).toBeCloseTo((map.plot.left + map.plot.right) / 2);
    expect(middle.y).toBeCloseTo((map.plot.top + map.plot.bottom) / 2);
  });

  it("keeps every dot on the map and no name on top of another, at any width", () => {
    const many = Array.from({ length: 50 }, (_, i) =>
      model(`${i}-with-a-very-long-name-that-goes-on`, {
        outputCostPer1k: (i * 7) % 11,
        evalScore: 0.6 + ((i * 3) % 40) / 100,
      })
    );
    for (const width of [270, 340, 700, 1000]) {
      const { dots, plot } = place(many, width);
      const labels = dots.flatMap((d) => (d.label ? [d.label] : []));
      expect(labels.length).toBeGreaterThan(0);
      for (const d of dots) {
        expect(d.x).toBeGreaterThanOrEqual(plot.left);
        expect(d.x).toBeLessThanOrEqual(plot.right);
        expect(d.y).toBeGreaterThanOrEqual(plot.top);
        expect(d.y).toBeLessThanOrEqual(plot.bottom);
      }
      labels.forEach((a, i) =>
        labels.slice(i + 1).forEach((b) => {
          if (Math.abs(a.y - b.y) < 12) expect(Math.abs(a.x - b.x)).toBeGreaterThan(20);
        })
      );
    }
  });
});

describe("Model Comparison: what the page draws", () => {
  beforeEach(() => useWorkspaceStore.setState({ models: [] }));
  const priced = (id: string, price: number, score: number) =>
    model(id, { outputCostPer1k: price, evalScore: score });

  it("waits for three models with a price and a score, and names the ones it leaves out", () => {
    useWorkspaceStore.setState({
      models: [priced("a", 1, 0.8), priced("b", 2, 0.9), model("c", { evalScore: 0.7 })],
    });
    const { container, unmount } = render(<ModelComparisonClient />, { wrapper: TooltipProvider });
    expect(container.querySelector("[data-cost-map]")).toBeNull();
    unmount();

    useWorkspaceStore.setState({
      models: [
        priced("a", 1, 0.8),
        priced("b", 2, 0.9),
        priced("d", 3, 0.7),
        model("c", { evalScore: 0.7 }),
        priced("wrong", 1, 80),
      ],
    });
    const again = render(<ModelComparisonClient />, { wrapper: TooltipProvider });
    const map = again.container.querySelector("[data-cost-map]")!;
    expect(map).toHaveAttribute("aria-hidden", "true");
    expect(map.querySelectorAll("[data-dot]")).toHaveLength(3);
    expect(map).toHaveTextContent("Not on the map: model-c, model-wrong");
    expect(map).toHaveTextContent("Top left: a high score for a low price.");
  });

  it("draws no bar and no ring for a row that is not ranked", () => {
    useWorkspaceStore.setState({
      models: [
        model("a", { inputCostPer1k: 1 }),
        model("b", { inputCostPer1k: 2 }),
        model("typo", { inputCostPer1k: -3 }),
      ],
    });
    render(<ModelComparisonClient />, { wrapper: TooltipProvider });
    const row = (name: string) => screen.getByText(name).closest("tr")!;
    expect(row("model-a").querySelectorAll("[data-best]")).toHaveLength(1);
    expect(row("model-b").querySelectorAll("[data-bar]")).toHaveLength(1);
    expect(row("model-b").querySelectorAll("[data-best]")).toHaveLength(0);
    expect(row("model-typo").querySelectorAll("[data-bar], [data-best]")).toHaveLength(0);
  });
});
