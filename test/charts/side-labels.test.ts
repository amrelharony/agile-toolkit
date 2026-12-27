import { describe, expect, it } from "vitest";
import { SIDE_LABEL_ROW, liftSideLabels } from "@/components/charts/side-labels";

/**
 * The labels beside a plot's level lines (Cycle Time's percentiles,
 * Cumulative Flow's control limits): two lines at one value, or close, printed
 * their labels over each other.
 */
describe("labels beside level lines", () => {
  it("stay at their lines when there is room", () => {
    expect(liftSideLabels([200, 150, 40])).toEqual([200, 150, 40]);
  });

  it("are lifted clear of the label below, lowest line first", () => {
    expect(liftSideLabels([100, 100, 95])).toEqual([
      100,
      100 - SIDE_LABEL_ROW,
      100 - 2 * SIDE_LABEL_ROW,
    ]);
  });

  it("stay inside the chart when the lines are at its top", () => {
    // Every item took 4 days: the three lines are the scatter's highest value.
    expect(liftSideLabels([24, 24, 24])).toEqual([36, 22, 8]);
    expect(liftSideLabels([300, 24, 24])).toEqual([300, 24, 10]);
  });

  it("do nothing without lines", () => {
    expect(liftSideLabels([])).toEqual([]);
  });
});
