import { describe, expect, it } from "vitest";
import { figure, valueAxis } from "@/components/charts/chart-theme";

/** A chart's figures are written as the list beside it writes them. */
describe("figure", () => {
  it("parts the thousands, and leaves everything else as it is", () => {
    expect([0, 7.25, 333.33, 999, 1000, 40000, -12500, 2133.3].map(figure)).toEqual([
      "0",
      "7.25",
      "333.33",
      "999",
      "1,000",
      "40,000",
      "-12,500",
      "2,133.3",
    ]);
    expect(figure("Sprint 2026")).toBe("Sprint 2026");
    expect(figure(undefined)).toBe("");
  });

  it("is what every value axis writes", () => {
    expect(valueAxis.tickFormatter(40000)).toBe("40,000");
  });
});
