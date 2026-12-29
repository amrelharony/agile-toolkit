import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LookAfter } from "@/app/(tools)/hypothesis-tracker/look-after";
import { TargetRuler } from "@/app/(tools)/hypothesis-tracker/target-ruler";
import { targetScale } from "@/app/(tools)/hypothesis-tracker/view";
import type { HypothesisTarget } from "@/lib/stores/workspace-types";

/** The share of the scale a mark stands at: the one bare number in its place. */
const shareOf = (el: HTMLElement | null) =>
  Number(/(?:^|[ (])([\d.]+)(?=\)| \*)/.exec(el!.style.left.replace(/[\d.]+(rem|%)/g, "_"))![1]);

const rise: HypothesisTarget = { direction: "increase", value: 50, unit: "%", baseline: 0 };
const fall: HypothesisTarget = { direction: "decrease", value: 3, unit: "days", baseline: 6 };

describe("the ruler a target is read on", () => {
  it("runs from the start to a little past the target, on the good side", () => {
    expect(targetScale(rise)).toMatchObject({ min: 0, max: 60 });
    const down = targetScale(fall);
    expect(down.min).toBeCloseTo(2.4);
    expect(down.max).toBeCloseTo(6.15);
    expect(down.lines.filter((l) => l.numbered).map((l) => l.at)).toEqual([3, 4, 5, 6]);
  });

  it("goes on to a result far past either end", () => {
    expect(targetScale(rise, 90)).toMatchObject({ min: 0, max: 100 });
    expect(targetScale({ ...rise, unit: "EUR" }, 4000).max).toBeGreaterThan(4000);
    expect(targetScale({ ...rise, baseline: 40 }, -10).min).toBeLessThan(-10);
  });

  it("starts at zero with no baseline, and has room when everything is zero", () => {
    expect(targetScale({ direction: "increase", value: 200 }).min).toBe(0);
    const zero = targetScale({ direction: "decrease", value: 0, unit: "bugs" }, 0);
    expect(zero.min).toBe(0);
    expect(zero.max).toBeGreaterThan(4);
  });

  it.each([
    ["a normal number", 1, 10],
    ["a tiny one", 0.001, 0.004],
    ["a huge one", 900, 5_000_000],
    ["below zero", -20, -5],
  ])("rules %s with a few numbered lines, all on the ruler", (_, baseline, value) => {
    const { min, max, lines } = targetScale({ direction: "increase", value, baseline });
    const numbered = lines.filter((l) => l.numbered);
    expect(numbered.length).toBeGreaterThanOrEqual(2);
    expect(numbered.length).toBeLessThanOrEqual(7);
    expect(lines.every((l) => l.at >= min && l.at <= max)).toBe(true);
  });

  it("paints nothing until it is measured, then puts the result at its value", () => {
    const { container, rerender } = render(<TargetRuler target={rise} />);
    expect(container.querySelector("[data-result]")).toBeNull();
    rerender(<TargetRuler target={rise} actual={30} met={false} />);
    const dot = container.querySelector<HTMLElement>("[data-result]");
    expect(shareOf(dot)).toBeCloseTo(30 / 60);
    expect(dot).toHaveClass("bg-danger");
    rerender(<TargetRuler target={rise} actual={50} met />);
    expect(container.querySelector("[data-result]")).toHaveClass("bg-success");
    // The card says all of it in words.
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("the way to the day of the check", () => {
  it("stands the calendar page at the days chosen, and leaves it out with no day", () => {
    const { container, rerender } = render(<LookAfter days={30} date="2026-12-30" />);
    const page = () => container.querySelector<HTMLElement>("[data-leaf]");
    expect(parseFloat(page()!.parentElement!.style.left)).toBeCloseTo((30 / 90) * 100);
    rerender(<LookAfter days={90} date="2027-02-28" />);
    expect(page()!.parentElement!.style.left).toBe("100%");
    rerender(<LookAfter days={90} date={null} />);
    expect(page()).toBeNull();
  });
});
