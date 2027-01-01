import { describe, it, expect } from "vitest";
import { doraTrendText, metricTrendText } from "@/app/(tools)/dora-scorecard/chart-text";
import { reworkText } from "@/lib/dora/samples";
import { throughputText } from "@/app/(tools)/cumulative-flow/view";
import { failurePercent, ratePercent } from "@/lib/quality/flaky";
import { qualityPercent, isHighShare } from "@/lib/quality/cost";

describe("small changes around decision boundaries", () => {
  it("shows the four DORA changes, including their table values", () => {
    const rows = [
      {
        quarter: "2026-Q2",
        deployFreqPerWeek: 7,
        leadTimeHours: 24,
        changeFailRatePct: 5,
        mttrHours: 1,
      },
      {
        quarter: "2026-Q3",
        deployFreqPerWeek: 6.999,
        leadTimeHours: 24.01,
        changeFailRatePct: 5.01,
        mttrHours: 1.001,
      },
    ];
    const values = [6.999, 24.01, 5.01, 1.001];
    expect(doraTrendText(rows).summary).not.toContain("stayed");
    for (const [i, key] of Array.from(
      (["deployFreqPerWeek", "leadTimeHours", "changeFailRate", "mttrHours"] as const).entries()
    )) {
      const text = metricTrendText(key, rows);
      expect(text.summary).toContain(String(values[i]));
      expect(text.table?.rows[1]).toContain(values[i]);
    }
    expect(reworkText(0.0001)).toBe("0.01%");
  });

  it("keeps a low completion rate distinct from no completions", () => {
    for (const value of [1 / 243, 1 / 707, 2 / 707]) {
      expect(Number(throughputText(value))).toBeCloseTo(value, 5);
    }
    expect(throughputText(0)).toBe("0");
  });

  it("preserves both ends of intermittent failures for display and numeric export", () => {
    for (const n of [3000, 50000, 100000000]) {
      for (const failures of [1, n - 1]) {
        const percentage = failurePercent(failures / n);
        expect(percentage).toBeGreaterThan(0);
        expect(percentage).toBeLessThan(100);
        expect(ratePercent(failures / n)).toBe(`${percentage}%`);
      }
    }
    expect([0, 1 / 3000, 2999 / 3000, 1].map(ratePercent)).toEqual([
      "0%",
      "0.0333%",
      "99.9667%",
      "100%",
    ]);
  });
  it("compares before rounding and keeps conformance and failure shares complementary", () => {
    for (let i = 0; i <= 20000; i++) {
      const part = i / 20000;
      const total = qualityPercent(part) + qualityPercent(1 - part);
      if (Math.abs(total - 100) > 1e-8 || isHighShare(part) !== i > 6000)
        throw new Error("Share " + part);
    }
    expect([0.304, 0.305, 0.695, 0.696].map(qualityPercent)).toEqual([30.4, 30.5, 69.5, 69.6]);
  });
});
