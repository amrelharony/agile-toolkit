import { describe, it, expect } from "vitest";
import { methodFit } from "@/app/(tools)/release-planner/method-fit";
import { throughputSample } from "@/app/(tools)/release-planner/throughput";
import { comparison, decisionBrief, readScenarios } from "@/app/(tools)/release-planner/scenarios";
const weekly = throughputSample("typed", {
  finished: { stories: [], cards: [] },
  typed: "1,2,0,3",
  today: "2026-12-29",
});
const missing = { ...weekly, values: [2, 1] };
const full = {
  items: 20,
  points: 40,
  pointHistory: [3, 8, 7, 3],
  pointSource: "manual" as const,
  weekly,
  partial: false,
  slice: false,
};
describe("available histories", () => {
  it("makes no proposal with both models or neither", () => {
    for (const mode of ["items", "points"] as const) {
      expect(methodFit(mode, full)).toBeNull();
      expect(methodFit(mode, { ...full, weekly: missing, pointHistory: [] })).toBeNull();
    }
  });
  it("never counts an incomplete week or assumes an item count from a slice", () => {
    const justStarted = throughputSample("stories", {
      finished: { cards: [], stories: [{ doneOn: "2026-12-28" }] },
      today: "2026-12-29",
      typed: "",
    });
    expect(methodFit("items", { ...full, weekly: justStarted })).toMatchObject({ mode: "points" });
    const fit = methodFit("points", {
      ...full,
      pointHistory: [0, 0, 0, 0],
      items: null,
      slice: true,
    });
    expect(fit?.description).toMatch(/enter an item count.*different work/);
    expect(
      methodFit("points", {
        ...full,
        pointHistory: [],
        weekly: missing,
        others: [{ ...weekly, source: "cards" }],
      })
    ).toMatchObject({ mode: "items", source: "cards" });
  });
});
it("calls out changed history before any conclusions and never compares unlike units", () => {
  const [a] = readScenarios([
    {
      version: 1,
      slot: "A",
      name: "private",
      assumption: "unshared",
      captured: "2026-12-29",
      decision: null,
      unit: "points",
      source: "sprints",
      frame: 10,
      values: [5, 5, 5, 5],
      weights: [1, 1, 1, 1],
      scope: "slice",
      before: 10,
      effective: 10,
      change: 0,
      missing: 0,
      length: 14,
      start: "2026-12-29",
      target: "2027-01-30",
      calendar: { workingDays: [1, 2, 3, 4, 5], holidays: [] },
      p85: "2027-01-25",
      done: 10,
      total: 10,
      unfinished: 0,
      targetDone: 10,
    },
  ]);
  expect(comparison(a, { ...a, frame: 20 })).toMatch(/^The history window/);
  expect(comparison(a, { ...a, unit: "items" })).toMatch(/^Different units/);
  expect(decisionBrief(a, { ...a, weights: [1, 2, 1, 1] })).not.toMatch(
    /private|unshared|Target completion goes/
  );
});
