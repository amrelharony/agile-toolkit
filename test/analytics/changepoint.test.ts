import { describe, expect, it } from "vitest";
import {
  changeConfidence,
  changePoints,
  changeText,
  lastChange,
} from "@/lib/analytics/changepoint";
import { coverageText } from "@/lib/analytics/min-sample";
import { createRng } from "@/lib/utils/random";

/**
 * Lasting changes in a series (velocity, cycle times, weekly counts).
 *
 * The CUSUM this replaced had fixed limits. It said "a sustained increase in
 * cycle time" on more than half of steady teams at 50 items and on all of
 * them at 200, and could not find a team that fell from 30 points a sprint
 * to 20 until it had well over 13 sprints.
 */

type Rng = () => number;
const normal = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
/** Points a sprint: around `mean`, give or take a fifth. */
const sprint = (r: Rng, mean: number) => Math.max(0, Math.round(mean * (1 + 0.2 * normal(r))));
/** Cycle time in days: most short, a few long. */
const days = (r: Rng, median: number, spread = 0.8) =>
  Math.max(1, Math.round(median * Math.exp(spread * normal(r))));

/** The share of `runs` simulated series where `hit` holds. */
function share(runs: number, series: (r: Rng) => number[], hit: (s: number[]) => boolean): number {
  let n = 0;
  for (let i = 0; i < runs; i++) if (hit(series(createRng(`team-${i}`)))) n++;
  return n / runs;
}
const run = (n: number, value: (i: number) => number) =>
  Array.from({ length: n }, (_, i) => value(i));

describe("changePoints", () => {
  it.each([
    ["velocity over 8 sprints", 8, 400, (r: Rng) => sprint(r, 25)],
    ["velocity over 12 sprints", 12, 400, (r: Rng) => sprint(r, 25)],
    ["cycle times of 50 items", 50, 300, (r: Rng) => days(r, 3)],
    ["cycle times of 200 items", 200, 200, (r: Rng) => days(r, 3)],
  ])("rarely marks a steady series: %s", (_name, n, runs, value) => {
    const alarms = share(
      runs,
      (r) => run(n, () => value(r)),
      (s) => changePoints(s).length > 0
    );
    // 5% by design; the bound leaves room for the luck of these runs.
    expect(alarms).toBeLessThan(0.09);
  });

  it("finds a fall from 30 points a sprint to 20 in most teams with 12 sprints", () => {
    const found = share(
      300,
      (r) => run(12, (i) => sprint(r, i < 6 ? 30 : 20)),
      (s) => changePoints(s).some((c) => c.direction === "down" && Math.abs(c.index - 6) <= 1)
    );
    // The old test found it in none of 600.
    expect(found).toBeGreaterThan(0.5);
  });

  it("names the first reading at the new level, and the average on each side", () => {
    const [change, ...more] = changePoints([24, 25, 23, 24, 24, 34, 35, 33, 34, 34]);
    expect(more).toEqual([]);
    expect(change).toMatchObject({ index: 5, direction: "up", before: 24, after: 34 });
    expect(changeText(change)).toBe("rose from about 24 to 34");
  });

  it("finds a second change on either side of the first", () => {
    const wave = [...run(12, (i) => 10 + (i % 3)), ...run(12, (i) => 30 + (i % 3))];
    const found = changePoints([...wave, ...run(12, (i) => 10 + (i % 3))]);
    expect(found.map((c) => [c.index, c.direction])).toEqual([
      [12, "up"],
      [24, "down"],
    ]);
    expect(found.map((c) => [c.before, c.after])).toEqual([
      [11, 31],
      [31, 11],
    ]);
  });

  it("does not take one odd reading for a change", () => {
    const steady = [21, 19, 20, 22, 18, 20, 21, 19, 20, 22, 19, 21];
    expect(changePoints([...steady.slice(0, 6), 0, ...steady.slice(6)])).toEqual([]);
    // One item of 200 days among 40 of 1 to 5.
    const items = run(40, (i) => 1 + ((i * 7) % 5));
    items[31] = 200;
    expect(changePoints(items)).toEqual([]);
  });

  it("says nothing on under 8 readings, a flat series or numbers that aren't", () => {
    expect(changePoints([])).toEqual([]);
    expect(changePoints([10, 10, 10, 30, 30, 30, 30])).toEqual([]);
    expect(changePoints(run(30, () => 7))).toEqual([]);
    expect(changePoints([...run(10, () => 10), NaN, ...run(10, () => 30)])).toEqual([]);
    expect(lastChange([1, 2, 3])).toBeNull();
  });

  it("answers the same every time it's asked", () => {
    const r = createRng("same");
    const series = run(60, (i) => days(r, i < 30 ? 3 : 6));
    expect(changePoints(series)).toEqual(changePoints(series));
  });

  it("goes by the values on a short series, so a pace that halved shows after three sprints", () => {
    expect(lastChange([31, 29, 28, 30, 27, 15, 13, 14])).toMatchObject({
      index: 5,
      direction: "down",
      before: 29,
      after: 14,
    });
  });
});

/**
 * From 20 readings each side needed five, so a team's last three or four
 * sprints could not be a change: at 19 sprints a pace that halved three
 * sprints ago was found and dated right in 77% of teams, at 20 in 4%.
 */
describe("a change in the last few readings of a long history", () => {
  const steady = (n: number) => run(n, (i) => [30, 28, 31, 29, 32][i % 5]);

  it("finds a pace that halved three sprints ago after 26 sprints", () => {
    const found = lastChange([...steady(23), 15, 14, 16]);
    expect(found).toMatchObject({ index: 23, direction: "down", after: 15 });
    expect(found?.before).toBeCloseTo(29.96, 2);
  });

  it("dates it to the sprint it began, not to two before it", () => {
    expect(lastChange([...steady(16), 15, 14, 16, 15])).toMatchObject({ index: 16, after: 15 });
  });

  it.each([19, 20, 26, 40])("finds most of them, dated right, at %i sprints", (n) => {
    const right = share(
      200,
      (r) => run(n, (i) => sprint(r, i < n - 3 ? 30 : 15)),
      (s) => lastChange(s)?.index === n - 3 && lastChange(s)?.direction === "down"
    );
    expect(right).toBeGreaterThan(0.55);
  });

  it.each([20, 26, 40])("still rarely marks a steady series of %i", (n) => {
    const alarms = share(
      300,
      (r) => run(n, () => sprint(r, 30)),
      (s) => changePoints(s).length > 0
    );
    expect(alarms).toBeLessThan(0.1);
  });
});

describe("changeText", () => {
  it("leaves the amounts out when they'd say the opposite, or the same", () => {
    // One huge item can hold up an average while the rest fell.
    expect(changeText({ direction: "down", before: 4, after: 5 })).toBe("fell");
    expect(changeText({ direction: "up", before: 2.01, after: 2.02 })).toBe("rose");
    expect(changeText({ direction: "up", before: 2, after: 5 }, (n) => `${n} a week`)).toBe(
      "rose from about 2 a week to 5 a week"
    );
  });

  it("marks a change shuffling matches once in 100 or less as strong", () => {
    const at = (pValue: number) => ({
      index: 1,
      direction: "up" as const,
      before: 1,
      after: 2,
      pValue,
    });
    expect(changeConfidence(at(0.01))).toBe("strong");
    expect(changeConfidence(at(0.02))).toBe("moderate");
  });
});

describe("coverageText", () => {
  it("says how much of what can happen a short history has shown", () => {
    expect(coverageText(4, ["sprint", "sprints"])).toBe(
      "With 4 sprints of history, the next one has about a 60% chance of falling within what you've seen, so treat the 85% and 95% answers as rough."
    );
    expect(coverageText(7, ["week", "weeks"])).toMatch(/^With 7 weeks .* 75% chance/);
    expect(coverageText(10, ["sprint", "sprints"])).toBeNull();
    expect(coverageText(1, ["sprint", "sprints"])).toBeNull();
  });

  it("matches what a simulation of new readings does", () => {
    const inside = share(
      4000,
      (r) => run(5, () => sprint(r, 1000)),
      (s) => s[4] >= Math.min(...s.slice(0, 4)) && s[4] <= Math.max(...s.slice(0, 4))
    );
    expect(inside).toBeCloseTo(0.6, 1);
  });
});
