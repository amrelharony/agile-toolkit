import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConfidenceBadge } from "@/app/(tools)/okrs/key-result-row";
import { measureLine } from "@/app/(tools)/okrs/measure-line";
import { MeasureRuler, QuarterMeter } from "@/app/(tools)/okrs/okr-art";
import type { KeyResult } from "@/lib/stores/workspace-types";

/** What an objective and its key results draw: true to the numbers beside them. */

const kr = (over: Partial<KeyResult>): KeyResult => ({
  id: "kr",
  title: "Failed payments",
  baseline: 20,
  target: 40,
  current: 25,
  unit: "%",
  direction: "increase",
  ...over,
});

describe("a key result on its own scale", () => {
  it("starts at the baseline, whichever way the number goes", () => {
    expect(measureLine(kr({}), 600)).toMatchObject({ min: 0, max: 1, now: 0.25 });
    const down = measureLine(
      kr({ baseline: 34, target: 20, current: 27, direction: "decrease" }),
      600
    );
    expect(down).toMatchObject({ min: 0, max: 1, now: 0.5 });
    expect(down?.labels.map((l) => [l.kind, l.text, l.at])).toEqual([
      ["target", "20%", 1],
      ["start", "34%", 0],
      ["now", "27%", 0.5],
    ]);
  });

  it("goes on past the target, and back past the start", () => {
    expect(measureLine(kr({ current: 60 }), 600)).toMatchObject({ min: 0, max: 2, now: 2 });
    expect(measureLine(kr({ current: 10 }), 600)).toMatchObject({ min: -0.5, max: 1 });
  });

  it("leaves out a number that has no room beside the others", () => {
    const kinds = (width: number, current: number) =>
      measureLine(kr({ current }), width)?.labels.map((l) => l.kind);
    expect(kinds(600, 20.5)).toEqual(["target", "start"]);
    expect(kinds(60, 30)).toEqual(["target"]);
    expect(kinds(0, 30)).toEqual([]);
  });

  it("has nothing to rule without two ends", () => {
    expect(measureLine(kr({ target: 20 }), 600)).toBeNull();
    expect(measureLine(kr({ baseline: undefined, direction: "decrease" }), 600)).toBeNull();
    // Going up with no baseline counts from 0, as its progress does.
    expect(measureLine(kr({ baseline: undefined, current: 10 }), 600)?.now).toBe(0.25);
  });

  it("stays one progress bar with its name and value", () => {
    for (const k of [kr({}), kr({ target: 20 })]) {
      const { getByRole, unmount } = render(<MeasureRuler kr={k} pct={25} label="x: 25%" />);
      expect(getByRole("progressbar", { name: "x: 25%" })).toHaveAttribute("aria-valuenow", "25");
      unmount();
    }
  });
});

describe("an objective against its quarter", () => {
  const meter = (quarter: string) =>
    render(<QuarterMeter label="o" pct={50} quarter={quarter} today="2026-11-15" />);
  it("stands a flag at the share of the quarter that is gone", () => {
    const { getByRole, getByText } = meter("2026 Q4");
    expect(getByRole("progressbar", { name: "o" })).toHaveAttribute("data-quarter-gone", "50");
    expect(getByText("today").closest("[aria-hidden='true']")).not.toBeNull();
  });
  it("stands none outside it, or where the quarter can't be read", () => {
    for (const q of ["2026 Q3", "2027 Q1", "next spring"]) {
      const { queryByText, unmount } = meter(q);
      expect(queryByText("today")).toBeNull();
      unmount();
    }
  });
});

describe("confidence", () => {
  it("lights the lamp of its band, and none before it is scored", () => {
    for (const [score, lamp] of [
      [0, "red"],
      [3, "red"],
      [5, "amber"],
      [7, "green"],
      [null, "none"],
    ] as const) {
      const { container, unmount } = render(<ConfidenceBadge confidence={score} />);
      expect(container.querySelector("[data-lit]")).toHaveAttribute("data-lit", lamp);
      unmount();
    }
  });
});
