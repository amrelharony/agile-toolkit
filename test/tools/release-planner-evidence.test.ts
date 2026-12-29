import { describe, it, expect } from "vitest";
import { throughputForecast } from "@/lib/sprints/throughput-forecast";
import { itemRows, finishMarkdown, shareText } from "@/app/(tools)/release-planner/finish-evidence";

describe("cumulative completion by date", () => {
  it("uses only full periods, even before the first week", () => {
    for (const [target, done] of [
      ["2026-12-30", 0],
      ["2027-01-06", 17],
      ["2027-01-11", 17],
    ] as const) {
      const f = throughputForecast({
        samples: [1, 1, 1, 1],
        items: 1,
        start: "2026-12-29",
        target,
        iterations: 17,
      });
      const rows = itemRows(f.when!, f.howMany, target);
      expect(rows.find((r) => r.target)).toMatchObject({ date: target, done, total: 17 });
      expect(rows.find((r) => r.date === "2027-01-04")!.thresholds).toEqual([50, 85, 95]);
    }
  });
  it("counts censored runs once and never invents a finish date", () => {
    const rows = itemRows(
      {
        items: 3,
        histogram: [
          { weeks: 2, count: 7 },
          { weeks: 7, count: 1 },
        ],
        unfinished: 2,
        weeks: { p50: 2, p85: null, p95: null },
        dates: { p50: "2027-01-11", p85: null, p95: null },
        chance: null,
      },
      null
    );
    expect(rows.map(shareText)).toEqual(["7 of 10 runs (70%)", "8 of 10 runs (80%)"]);
    expect(finishMarkdown(rows, "Weeks")).toContain(
      "| P85 · P95 | — | Beyond the horizon | 8 of 10 runs (80%) by the horizon |"
    );
  });
});
