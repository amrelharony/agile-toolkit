import { describe, expect, it } from "vitest";
import { createRng } from "@/lib/utils/random";
import {
  blockLabel,
  defaultWeeksAhead,
  forecastRecord,
  recordText,
  weeksForRecord,
} from "@/lib/sprints/forecast-record";
import { throughputForecast } from "@/lib/sprints/throughput-forecast";

const weeks = (values: number[]) => values.map((value, i) => ({ label: `Week ${i + 1}`, value }));

describe("forecastRecord", () => {
  it("makes each past forecast from the weeks before it only", () => {
    const history = [3, 5, 4, 6, 2, 5, 4, 4, 100, 100];
    const r = forecastRecord(weeks(history), { ahead: 2 });
    // Blocks step back from the latest week: 9–10, 7–8, 5–6; week 3 has too little before it.
    expect(r.checks.map((c) => [c.from, c.to, c.weeksUsed, c.finished])).toEqual([
      ["Week 5", "Week 6", 4, 7],
      ["Week 7", "Week 8", 6, 8],
      ["Week 9", "Week 10", 8, 200],
    ]);
    // The last forecast never saw the 100s: at most 2 × the best week before them.
    expect(r.checks[2].p50).toBeLessThanOrEqual(12);
    const later = forecastRecord(weeks([...history.slice(0, 8), 0, 0]), { ahead: 2 });
    expect(later.checks[2]).toMatchObject({ p50: r.checks[2].p50, p85: r.checks[2].p85 });
  });

  it("is the page's own forecast, over the page's own window", () => {
    const history = [9, 9, 9, 9, 3, 5, 4, 6, 2, 5, 4, 4, 5, 3];
    const check = forecastRecord(weeks(history), { ahead: 2, window: 8 }).checks.at(-1)!;
    expect(check.weeksUsed).toBe(8);
    const page = throughputForecast({
      samples: history.slice(4, 12),
      start: "2026-01-05",
      target: "2026-01-19",
    }).howMany!;
    expect(Math.abs(check.p50 - page.p50)).toBeLessThanOrEqual(1);
    expect(Math.abs(check.p85 - page.p85)).toBeLessThanOrEqual(1);
  });

  it("calls a team that slowed down too hopeful, and one that sped up too careful", () => {
    const down = [20, 18, 21, 19, 15, 14, 11, 10, 8, 7, 5, 4, 3, 3];
    const slow = forecastRecord(weeks(down), { ahead: 1 });
    expect(slow.met85).toBe(0);
    expect(slow.verdict).toBe("too-hopeful");
    expect(recordText(slow)).toMatch(
      /^The team finished at least the Commit \(P85\) count in 0 of/
    );
    expect(recordText(slow)).toMatch(/commit to the Safe \(P95\) numbers/);
    const fast = forecastRecord(weeks([...down].reverse()), { ahead: 1 });
    expect(fast.verdict).toBe("too-careful");
  });

  it("gives no verdict below five checks, and none on an empty or idle history", () => {
    expect(forecastRecord([], { ahead: 4 })).toMatchObject({ checks: [], verdict: "too-few" });
    expect(forecastRecord(weeks([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), { ahead: 1 }).checks).toEqual([]);
    const four = forecastRecord(weeks([4, 5, 3, 6, 4, 5, 4, 3]), { ahead: 1 });
    expect(four.checks).toHaveLength(4);
    expect(four.verdict).toBe("too-few");
    expect(recordText(four)).toBe("");
  });

  it("every week the same always meets both counts, and that is no news", () => {
    const r = forecastRecord(weeks(Array(20).fill(5)), { ahead: 2 });
    expect(r.met50).toBe(r.checks.length);
    // Every run reached the count too, so meeting it was certain.
    expect(r.expected50).toBe(r.checks.length);
    expect(r.verdict).toBe("holds");
  });

  it("rarely cries wolf on a team whose pace never changed", () => {
    const rng = createRng("steady teams");
    const pace = [0, 2, 3, 3, 4, 4, 5, 6, 8];
    let off = 0;
    const teams = 150;
    for (let t = 0; t < teams; t++) {
      const history = Array.from({ length: 36 }, () => pace[Math.floor(rng() * pace.length)]);
      const v = forecastRecord(weeks(history), { ahead: 4, window: 12 }).verdict;
      if (v !== "holds") off++;
    }
    expect(off / teams).toBeLessThan(0.1);
  });
});

describe("the look ahead and its words", () => {
  it("looks as far ahead as five checks allow, up to four weeks", () => {
    expect(defaultWeeksAhead(8)).toBe(1);
    expect(defaultWeeksAhead(13)).toBe(1);
    expect(defaultWeeksAhead(14)).toBe(2);
    expect(defaultWeeksAhead(weeksForRecord(4))).toBe(4);
    expect(defaultWeeksAhead(104)).toBe(4);
  });

  it("names a block of weeks", () => {
    expect(blockLabel({ from: "2026-W40", to: "2026-W43" })).toBe("2026-W40 to W43");
    expect(blockLabel({ from: "2026-W52", to: "2027-W02" })).toBe("2026-W52 to 2027-W02");
    expect(blockLabel({ from: "Week 5", to: "Week 8" })).toBe("Week 5 to 8");
    expect(blockLabel({ from: "Week 5", to: "Week 5" })).toBe("Week 5");
  });
});
