import { describe, it, expect } from "vitest";
import { formatCostUsd, formatSignedCostUsd } from "@/lib/llm/pricing";

/**
 * formatSignedCostUsd is the Token-Cost Tracker's money format (audit
 * E07 / T090): formatCostUsd, which the AI run panel uses for estimates,
 * shows anything at or below zero as "$0", but a logged negative amount
 * (a refund row) must keep its sign. Zero and positive amounts must read
 * exactly as formatCostUsd has them, so the two formats never disagree on
 * the same run.
 */
describe("formatSignedCostUsd", () => {
  it("keeps the sign of a negative amount, in each precision band", () => {
    expect(formatSignedCostUsd(-2)).toBe("-$2.00");
    expect(formatSignedCostUsd(-0.072)).toBe("-$0.072");
    expect(formatSignedCostUsd(-0.0024)).toBe("-$0.0024");
    expect(formatSignedCostUsd(-0.0004)).toBe("-<$0.001");
  });

  it("reads zero, non-finite and positive amounts exactly as formatCostUsd", () => {
    for (const v of [0, -0, NaN, Infinity, -Infinity, 0.0004, 0.0024, 0.072, 2]) {
      expect(formatSignedCostUsd(v)).toBe(formatCostUsd(v));
    }
  });

  it("leaves formatCostUsd as it was for the run panel", () => {
    expect(formatCostUsd(-2)).toBe("$0");
  });
});
