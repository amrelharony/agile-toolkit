/**
 * The Release Planner's "count items" forecast (lib/sprints/throughput-
 * forecast): complete weeks only, quiet weeks as 0, seeded runs, the three
 * answers, and a cut line whose dates never go back up the list.
 */

import { describe, expect, it } from "vitest";
import {
  MIN_WEEKS,
  averagePerWeek,
  createForecastCache,
  parseWeeklyCounts,
  perWeekText,
  throughputForecast,
  validateWeeklyCounts,
  weekEnd,
  weeklyThroughput,
  weeksUntil,
} from "@/lib/sprints/throughput-forecast";

// Thursday 12 Nov 2026 is in ISO week 2026-W46.
const TODAY = "2026-11-12";
const done = (...days: string[]) => days.map((doneOn) => ({ doneOn }));

describe("weeklyThroughput", () => {
  it("counts complete weeks only, quiet weeks as 0, from the first finish", () => {
    const weeks = weeklyThroughput(
      done(
        "2026-10-13", // W42
        "2026-10-14", // W42
        "2026-10-28", // W44
        "2026-11-03", // W45
        "2026-11-11", // W46: this week, not counted yet
        "not a day"
      ),
      TODAY
    );
    expect(weeks).toEqual([
      { label: "2026-W42", value: 2 },
      { label: "2026-W43", value: 0 },
      { label: "2026-W44", value: 1 },
      { label: "2026-W45", value: 1 },
    ]);
  });

  it("counts the quiet weeks up to last week", () => {
    expect(weeklyThroughput(done("2026-10-20"), TODAY)).toEqual([
      { label: "2026-W43", value: 1 },
      { label: "2026-W44", value: 0 },
      { label: "2026-W45", value: 0 },
    ]);
  });

  it("keeps the last `window` weeks", () => {
    const weeks = weeklyThroughput(done("2026-01-06", "2026-11-02"), TODAY, 8);
    expect(weeks).toHaveLength(8);
    expect(weeks[weeks.length - 1]).toEqual({ label: "2026-W45", value: 1 });
  });

  it("leaves out a week the team mostly had off, whatever was finished in it", () => {
    // Off from Monday 26 October to Tuesday 3 November: all of W44, two days of W45.
    const calendar = {
      workingDays: [1, 2, 3, 4, 5],
      holidays: ["26", "27", "28", "29", "30"].map((d) => `2026-10-${d}`).concat("2026-11-03"),
    };
    const list = done("2026-10-13", "2026-10-20", "2026-11-05");
    const labels = (finished: typeof list, window = 12) =>
      weeklyThroughput(finished, TODAY, window, calendar).map((w) => `${w.label} ${w.value}`);
    expect(labels(list)).toEqual(["2026-W42 1", "2026-W43 1", "2026-W45 1"]);
    // The window still holds that many weeks, one further back.
    expect(labels(list, 2)).toEqual(["2026-W43 1", "2026-W45 1"]);
    // A card closed by whoever was on duty would read as the week's pace.
    expect(labels([...list, ...done("2026-10-28")])).toEqual(labels(list));
    // Without a calendar it is a quiet week, as before.
    expect(weeklyThroughput(list, TODAY)).toHaveLength(4);
  });

  it("is empty without a finish before this week", () => {
    expect(weeklyThroughput(done("2026-11-10"), TODAY)).toEqual([]);
    expect(weeklyThroughput([], TODAY)).toEqual([]);
  });
});

describe("typed weekly counts", () => {
  it("reads whole numbers, 0 or more, in any separator", () => {
    expect(parseWeeklyCounts("3, 5 0\n4;2")).toEqual({ values: [3, 5, 0, 4, 2], invalid: [] });
    expect(parseWeeklyCounts("3, 2.5, -1, x")).toEqual({
      values: [3],
      invalid: ["2.5", "-1", "x"],
    });
  });

  it("says which entry isn't a count", () => {
    expect(validateWeeklyCounts("3 4 5")).toBeNull();
    expect(validateWeeklyCounts("3 four 5")).toBe(
      "Each week is a whole number of items, 0 or more (not “four”)."
    );
  });
});

describe("dates", () => {
  it("counts whole weeks to a target and dates a week's end", () => {
    // Four weeks from Monday 16 November end on Friday 11 December.
    expect(weeksUntil("2026-11-16", "2026-12-14")).toBe(4);
    expect(weeksUntil("2026-11-16", "2026-12-11")).toBe(4);
    expect(weeksUntil("2026-11-16", "2026-12-10")).toBe(3);
    expect(weeksUntil("2026-11-16", "2026-11-10")).toBe(0);
    expect(weekEnd("2026-11-16", 3)).toBe("2026-12-04");
    expect(perWeekText(1)).toBe("1 item a week");
    expect(perWeekText(4.25)).toBe("4.3 items a week");
  });
});

const SAMPLES = [3, 5, 4, 0, 6, 4, 5, 3];

describe("throughputForecast", () => {
  it("waits for enough weeks, and for a week with a finish", () => {
    const few = throughputForecast({ samples: [3, 4, 5], items: 20, start: "2026-11-16" });
    expect(few).toMatchObject({ enough: false, notEnough: "few-weeks", weeksUsed: 3, when: null });
    expect(MIN_WEEKS).toBe(4);
    const none = throughputForecast({ samples: [0, 0, 0, 0], items: 20, start: "2026-11-16" });
    expect(none).toMatchObject({ enough: false, notEnough: "nothing-finished" });
  });

  it("answers when N items will be done, with dates and a histogram", () => {
    const f = throughputForecast({
      samples: SAMPLES,
      items: 40,
      start: "2026-11-16",
      target: "2027-01-25",
      iterations: 2000,
    });
    expect(f.enough).toBe(true);
    expect(f.average).toBe(3.8);
    const when = f.when!;
    expect(when.items).toBe(40);
    expect(when.weeks.p50).not.toBeNull();
    expect(when.weeks.p50!).toBeLessThanOrEqual(when.weeks.p85!);
    expect(when.weeks.p85!).toBeLessThanOrEqual(when.weeks.p95!);
    // About 40 / 3.75 ≈ 11 weeks at the median.
    expect(when.weeks.p50).toBeGreaterThanOrEqual(9);
    expect(when.weeks.p50).toBeLessThanOrEqual(12);
    expect(when.dates.p85).toBe(weekEnd("2026-11-16", when.weeks.p85!));
    expect(when.histogram.reduce((a, b) => a + b.count, 0)).toBe(2000);
    expect(when.unfinished).toBe(0);
    expect(when.chance).toBeGreaterThan(0);
    expect(when.chance).toBeLessThanOrEqual(1);
  });

  it("gives the same numbers for the same inputs", () => {
    const a = throughputForecast({ samples: SAMPLES, items: 40, start: "2026-11-16" });
    const b = throughputForecast({ samples: SAMPLES, items: 40, start: "2026-11-16" });
    expect(a.when).toEqual(b.when);
  });

  it("draws a quiet week like any other, so zeros slow the forecast", () => {
    const busy = throughputForecast({ samples: [4, 4, 4, 4], items: 40, start: "2026-11-16" });
    const quiet = throughputForecast({
      samples: [4, 4, 4, 4, 0, 0],
      items: 40,
      start: "2026-11-16",
    });
    expect(busy.when!.weeks.p50).toBe(10);
    expect(quiet.when!.weeks.p50!).toBeGreaterThan(10);
  });

  it("answers how many items by a date, as at-least counts", () => {
    const f = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2026-11-16",
      target: "2026-12-14",
    });
    expect(f.when).toBeNull();
    expect(f.howMany).toMatchObject({ target: "2026-12-14", weeks: 4, p50: 16, p85: 16, p95: 16 });
    const spread = throughputForecast({
      samples: SAMPLES,
      start: "2026-11-16",
      target: "2026-12-14",
    });
    const h = spread.howMany!;
    expect(h.p95).toBeLessThanOrEqual(h.p85);
    expect(h.p85).toBeLessThanOrEqual(h.p50);
  });

  it("has no by-date answer when no whole week fits", () => {
    const f = throughputForecast({ samples: SAMPLES, start: "2026-11-16", target: "2026-11-19" });
    expect(f.howMany).toBeNull();
  });

  it("says when a far target is past the weeks the runs cover", () => {
    // Audit V3 CALC-07: 630 weeks away, the runs stop at 520 and the counts
    // were given as the target's.
    const far = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2026-11-16",
      target: "2038-12-13",
    }).howMany!;
    expect(far).toMatchObject({ weeks: 630, cappedAt: 520, p50: 2080, p85: 2080 });
    const near = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2026-11-16",
      target: "2026-12-14",
    }).howMany!;
    expect(near.cappedAt).toBeUndefined();
  });

  it("draws the cut line: dates go up the list, and the target cuts it", () => {
    const f = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2026-11-16",
      target: "2026-12-28", // 6 weeks: 24 items
      features: [
        { name: "Saved cards", items: 8 },
        { name: "Refunds", items: 12 },
        { name: "Receipts", items: 6 },
        { name: "Nothing in it", items: 0 },
      ],
    });
    const cut = f.cutLine!;
    // Every feature keeps its row: one with nothing in it is done with the ones before it.
    expect(cut.rows.map((r) => [r.name, r.cumulative, r.weeks.p85, r.inByTarget])).toEqual([
      ["Saved cards", 8, 2, true],
      ["Refunds", 20, 5, true],
      ["Receipts", 26, 7, false],
      ["Nothing in it", 26, 7, false],
    ]);
    expect(cut.above).toBe(2);
    expect(cut.rows[1].p85Date).toBe("2026-12-18");
  });

  it("keeps a row, with its id, for a feature with nothing left at the top of the list", () => {
    const f = throughputForecast({
      samples: [4, 4, 4, 4],
      start: "2026-11-16",
      target: "2026-12-28",
      features: [
        { id: "fA", name: "Done epic", items: 0 },
        { id: "fB", name: "Typed", items: 10 },
        { id: "fC", name: "Not a count", items: 2.5 },
      ],
    });
    const cut = f.cutLine!;
    expect(cut.rows.map((r) => [r.id, r.items, r.cumulative, r.weeks.p85, r.inByTarget])).toEqual([
      ["fA", 0, 0, 0, true],
      ["fB", 10, 10, 3, true],
      ["fC", 0, 10, 3, true],
    ]);
    expect(cut.rows[1].p85Date).toBe("2026-12-04");
    expect(cut.above).toBe(3);
  });

  it("keeps the cut line's dates in order however the runs fall", () => {
    const f = throughputForecast({
      samples: SAMPLES,
      start: "2026-11-16",
      features: Array.from({ length: 8 }, (_, i) => ({ name: `F${i}`, items: 3 + (i % 3) })),
    });
    const rows = f.cutLine!.rows;
    expect(f.cutLine!.above).toBeNull();
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].weeks.p50!).toBeGreaterThanOrEqual(rows[i - 1].weeks.p50!);
      expect(rows[i].weeks.p85!).toBeGreaterThanOrEqual(rows[i - 1].weeks.p85!);
      expect(rows[i].inByTarget).toBeNull();
    }
  });
});

describe("one set of runs behind every answer (CALC-02)", () => {
  // The chance of 16 items in the 20 weeks to the target is 85.35% with
  // these weeks: within sampling noise of the commit line, where answers
  // drawn from separate runs landed on both sides of it.
  const EDGE = { samples: [0, 1, 1, 1, 1, 1, 1], start: "2026-01-05", target: "2026-05-25" };

  it("gives the same items one P85 date and one commitment, cached as the page runs it", () => {
    for (const split of [[16], [8, 8]]) {
      const f = throughputForecast(
        {
          ...EDGE,
          items: 16,
          features: split.map((items, i) => ({ name: `F${i}`, items })),
        },
        createForecastCache()
      );
      const last = f.cutLine!.rows.at(-1)!;
      expect(last.cumulative).toBe(16);
      expect(f.howMany!.weeks).toBe(20);
      expect(last.weeks).toEqual(f.when!.weeks);
      expect(last.p85Date).toBe(f.when!.dates.p85);
      expect(last.inByTarget).toBe(f.when!.weeks.p85! <= 20);
      expect(last.inByTarget).toBe(f.howMany!.p85 >= 16);
    }
  });

  it("agrees at every confidence, whatever the items and the weekly counts", () => {
    const sampleSets = [
      [0, 1, 1, 1, 1, 1, 1],
      [2, 3, 0, 4, 1, 3, 2, 5],
      [1, 0, 2, 1, 3, 0, 1, 2],
      [5, 3, 4, 6, 2, 4],
    ];
    const disagreements: unknown[] = [];
    for (const samples of sampleSets) {
      for (let items = 1; items <= 40; items++) {
        const f = throughputForecast({
          ...EDGE,
          samples,
          items,
          features: [{ name: "All", items }],
          iterations: 1000,
        });
        const when = f.when!.weeks;
        const how = f.howMany!;
        const row = f.cutLine!.rows[0];
        const fits = (w: number | null) => w !== null && w <= how.weeks;
        const agrees =
          row.weeks.p50 === when.p50 &&
          row.weeks.p85 === when.p85 &&
          row.weeks.p95 === when.p95 &&
          fits(when.p50) === how.p50 >= items &&
          fits(when.p85) === how.p85 >= items &&
          fits(when.p95) === how.p95 >= items &&
          row.inByTarget === how.p85 >= items;
        if (!agrees) disagreements.push({ samples, items, when, how: [how.p50, how.p85, how.p95] });
      }
    }
    expect(disagreements).toEqual([]);
  });

  it("rounds the chance down, so it reaches a confidence exactly when that date fits", () => {
    // 8,496 of the 10,000 runs make the target here: 84.96%, which rounded
    // to 0.85 ("85%") next to a P85 date a week after the target.
    const edge = throughputForecast({ ...EDGE, items: 16 }).when!;
    expect(edge.weeks.p85).toBe(21);
    expect(edge.chance).toBe(0.849);

    const disagreements: unknown[] = [];
    for (const samples of [
      [0, 1, 1, 1, 1, 1, 1],
      [2, 3, 0, 4, 1, 3, 2, 5],
    ]) {
      for (let items = 1; items <= 40; items++) {
        const { weeks, chance } = throughputForecast({ ...EDGE, samples, items }).when!;
        const fits = (w: number | null) => w !== null && w <= 20;
        const agrees =
          chance! >= 0.5 === fits(weeks.p50) &&
          chance! >= 0.85 === fits(weeks.p85) &&
          chance! >= 0.95 === fits(weeks.p95);
        if (!agrees) disagreements.push({ samples, items, weeks, chance });
      }
    }
    expect(disagreements).toEqual([]);
  }, 30_000);

  it("leaves the rows above as they were when a feature is added at the end", () => {
    const sampleSets = [
      [0, 1, 1, 1, 1, 1, 1],
      [2, 3, 0, 4, 1, 3, 2, 5],
      [5, 3, 4, 6, 2, 4],
    ];
    const moved: unknown[] = [];
    for (const samples of sampleSets) {
      for (let items = 3; items <= 30; items++) {
        const features = [
          { name: "A", items },
          { name: "B", items: 20 },
          { name: "C", items: 7 },
        ];
        const rows = (n: number) =>
          throughputForecast({ ...EDGE, samples, features: features.slice(0, n), iterations: 1000 })
            .cutLine!.rows;
        const [one, two, three] = [rows(1), rows(2), rows(3)];
        if (JSON.stringify(two.slice(0, 1)) !== JSON.stringify(one)) {
          moved.push({ samples, items, added: "B" });
        }
        if (JSON.stringify(three.slice(0, 2)) !== JSON.stringify(two)) {
          moved.push({ samples, items, added: "C" });
        }
      }
    }
    expect(moved).toEqual([]);
  });
});

describe("the forecast cache", () => {
  const input = {
    samples: SAMPLES,
    items: 40,
    start: "2026-11-16",
    target: "2027-01-11",
    features: [
      { id: "a", name: "Cards", items: 8 },
      { id: "b", name: "Refunds", items: 12 },
    ],
  };

  it("gives the same answers as a forecast run without one", () => {
    const cache = createForecastCache();
    expect(throughputForecast(input, cache)).toEqual(throughputForecast(input));
    // Read back from the cache, the answers are still the same.
    expect(throughputForecast(input, cache)).toEqual(throughputForecast(input));
  });

  it("reruns only the simulations that read what changed", () => {
    const cache = createForecastCache();
    throughputForecast(input, cache);
    // When, how many and the cut line: one run each.
    expect(cache.size).toBe(3);
    // Typing the items left reruns "when" only.
    const more = throughputForecast({ ...input, items: 41 }, cache);
    expect(cache.size).toBe(4);
    expect(more).toEqual(throughputForecast({ ...input, items: 41 }));
    // A renamed feature reruns nothing: its row reads the same runs.
    const renamed = throughputForecast(
      {
        ...input,
        items: 41,
        features: [{ ...input.features[0], name: "Saved cards" }, input.features[1]],
      },
      cache
    );
    expect(cache.size).toBe(4);
    expect(renamed.cutLine!.rows[0].name).toBe("Saved cards");
    // New weekly counts rerun everything (the oldest runs make room).
    throughputForecast({ ...input, samples: [...SAMPLES, 6] }, cache);
    expect(cache.size).toBe(6);
  });

  it("keeps only the latest few", () => {
    const cache = createForecastCache();
    for (let items = 1; items <= 20; items++) {
      throughputForecast({ samples: SAMPLES, items, start: "2026-11-16" }, cache);
    }
    expect(cache.size).toBeLessThanOrEqual(6);
  });

  it("averages the weeks the way the forecast does", () => {
    expect(averagePerWeek([3, 4, 0, 5])).toBe(3);
    expect(averagePerWeek([1, 2])).toBe(1.5);
    expect(averagePerWeek([])).toBeNull();
    expect(averagePerWeek(SAMPLES)).toBe(
      throughputForecast({ samples: SAMPLES, start: TODAY }).average
    );
  });
});
