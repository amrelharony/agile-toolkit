import { describe, expect, it } from "vitest";
import { nameAxisWidth } from "@/components/charts/name-axis";
import { axisName, textWidth } from "@/lib/charts/chart-text";

describe("nameAxisWidth", () => {
  it("is what the longest name needs, so short names leave the room to the bars", () => {
    const width = nameAxisWidth(["Analysis", "Code review", "Test"], 220);
    expect(width).toBeGreaterThanOrEqual(textWidth("Code review"));
    expect(width).toBeLessThan(100);
  });

  it("stops at the most the chart can spare", () => {
    expect(nameAxisWidth(["Fix the double-charge bug before the holidays"], 112)).toBe(112);
  });

  it("holds every name that fits on one line whole", () => {
    const names = ["#1 Saved cards for shoppers", "WWW MMM", "ALL CAPITALS"];
    const width = nameAxisWidth(names, 220);
    for (const name of names) expect(axisName(name, width)).toBe(name);
  });

  it("keeps a little room when there is nothing to name", () => {
    expect(nameAxisWidth([], 220)).toBe(24);
  });
});
