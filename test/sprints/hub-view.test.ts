import { describe, expect, it } from "vitest";
import type { Sprint, SprintSeries } from "@/lib/stores/workspace-types";
import { sprintStatus, velocity } from "@/lib/sprints/metrics";
import {
  averageVelocity,
  completedSprints,
  hubTiles,
  migratedSourceNames,
  sprintDayLine,
  sprintNudges,
  suggestedCompletedPoints,
  toolStatusLines,
} from "@/lib/sprints/hub-view";
import { planRelease } from "@/app/(tools)/release-planner/plan";
import { sprintSample } from "@/app/(tools)/release-planner/velocity-source";

/**
 * The cockpit's (and formerly the Sprint Metrics hub's) wording, without
 * rendering: day line, tiles, status lines, nudges. Moved here from
 * test/tools/sprint-metrics-view when Sprint Metrics became the trend view.
 */

const sprint = (partial: Partial<Sprint> = {}): Sprint => ({
  id: "s",
  name: "Sprint",
  startDate: "2026-10-05",
  endDate: "2026-10-15",
  pointsPlanned: 20,
  status: "active",
  ...partial,
});

describe("day line", () => {
  it("places today in the sprint, before it or after it", () => {
    const s = sprint();
    expect(sprintDayLine(s, "2026-10-05")).toBe("Day 0 of 10");
    expect(sprintDayLine(s, "2026-10-09")).toBe("Day 4 of 10");
    expect(sprintDayLine(s, "2026-10-04")).toBe("Starts in 1 day");
    expect(sprintDayLine(s, "2026-10-18")).toBe("Ended 3 days ago");
    expect(sprintDayLine(sprint({ startDate: "2020-01-02", endDate: "" }), "2026-10-09")).toBe(
      "No dates set"
    );
  });
});

describe("tiles", () => {
  it("don't call a sprint with nothing planned finished", () => {
    const finish = (pointsPlanned: number, remaining: number) => {
      const s = sprint({ pointsPlanned });
      const series: SprintSeries = { id: "s", days: [{ day: 0, remaining }] };
      return hubTiles(s, sprintStatus(s, series), { average: null, count: 0 }).find(
        (t) => t.id === "finish"
      );
    };
    expect(finish(0, 0)).toMatchObject({ value: "No points yet", empty: true });
    expect(finish(20, 0)).toMatchObject({ value: "Finished", tone: "success" });
  });

  it("call a sprint ahead of the ideal line ahead", () => {
    const s = sprint();
    // Ideal on day 5 is 10; 6 left is 4 ahead.
    const series: SprintSeries = {
      id: "s",
      days: [
        { day: 0, remaining: 20 },
        { day: 5, remaining: 6 },
      ],
    };
    const tiles = hubTiles(s, sprintStatus(s, series), { average: null, count: 0 });
    const gap = tiles.find((t) => t.id === "gap");
    expect(gap).toMatchObject({ value: "Ahead by 4 points", tone: "success" });
    expect(tiles.find((t) => t.id === "average")).toMatchObject({
      value: "No history yet",
      empty: true,
    });
  });

  it("show a closed sprint's points when nothing was logged", () => {
    const s = sprint({ status: "completed", pointsCompleted: 18 });
    const tiles = hubTiles(s, sprintStatus(s, undefined), { average: null, count: 0 });
    expect(tiles.find((t) => t.id === "done")).toMatchObject({
      value: "18",
      hint: "When the sprint closed",
    });
    expect(tiles.find((t) => t.id === "remaining")).toMatchObject({ value: "Not logged yet" });
  });
});

describe("averages", () => {
  it("leave the sprint itself out of its own comparison", () => {
    const done = (id: string, start: string, points: number): Sprint =>
      sprint({
        id,
        startDate: start,
        endDate: start,
        status: "completed",
        pointsCompleted: points,
      });
    const completed = completedSprints([
      done("a", "2026-08-01", 20),
      done("b", "2026-08-15", 24),
      done("c", "2026-09-01", 28),
      sprint({ id: "open", status: "active" }),
    ]);
    expect(completed.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(averageVelocity(completed)).toEqual({
      average: 24,
      count: 3,
      sprintIds: ["a", "b", "c"],
    });
    expect(averageVelocity(completed, "c")).toEqual({
      average: 22,
      count: 2,
      sprintIds: ["a", "b"],
    });
    expect(averageVelocity([])).toEqual({ average: null, count: 0, sprintIds: [] });
  });

  it("feed the Velocity card", () => {
    const lines = toolStatusLines(sprintStatus(sprint(), undefined), { average: 24, count: 3 }, []);
    expect(lines.velocity).toBe("Average 24 points over 3 sprints");
    expect(lines.burndown).toBe("Not logged yet");
  });
});

describe("the Release Planner card", () => {
  // Review note on the Release Planner branch: the line came from the
  // 3-sprint average, so it said "Ready to forecast from your last 2
  // sprints" while the planner still asked for MIN_SAMPLE.forecast (4), and
  // "your last 3 sprints" when the planner sampled all six.
  const closed = (n: number): Sprint[] =>
    Array.from({ length: n }, (_, i) =>
      sprint({
        id: `c${i}`,
        name: `Sprint ${i + 1}`,
        startDate: `2026-0${i + 1}-01`,
        endDate: `2026-0${i + 1}-14`,
        status: "completed",
        // A sprint that delivered 0 is history on both sides.
        pointsCompleted: i === 0 ? 0 : 20,
      })
    );
  const others = [
    // Closed without its points: neither side counts it.
    sprint({ id: "np", status: "completed", startDate: "2026-09-01", endDate: "2026-09-14" }),
    sprint({ id: "open", status: "active" }),
  ];
  const plannerForecasts = (sprints: Sprint[]): boolean => {
    const sample = sprintSample(sprints);
    const plan = planRelease(
      {
        scope: { source: "typed", points: 100, items: 0, unestimated: 0 },
        scopeChangePct: null,
        velocitySource: "sprints",
        sample: { points: sample.points, labels: sample.sprintIds },
        headline: velocity(sprints),
        lengthDays: 14,
        lengthFrom: "user",
        start: { date: "2026-10-01", from: "user" },
        targetDate: "",
        targetFrom: null,
      },
      { iterations: 200 }
    );
    return plan.blocked === null;
  };
  const line = (sprints: Sprint[]) =>
    toolStatusLines(
      sprintStatus(sprint(), undefined),
      averageVelocity(completedSprints(sprints)),
      sprints
    )["release-planner"];

  it("says ready only when the planner forecasts, from the sprints it samples", () => {
    const expected = [
      "Close 4 sprints with their points to forecast",
      "Close 3 more sprints with their points to forecast",
      "Close 2 more sprints with their points to forecast",
      "Close 1 more sprint with its points to forecast",
      "Ready to forecast from 4 completed sprints",
      "Ready to forecast from 5 completed sprints",
      "Ready to forecast from 6 completed sprints",
    ];
    const cases = expected.map((_, n) => [...closed(n), ...others]);
    expect(cases.map((s) => line(s).startsWith("Ready"))).toEqual(cases.map(plannerForecasts));
    expect(cases.map(line)).toEqual(expected);
  });

  it("says there's nothing to forecast from while every sprint it samples delivered 0", () => {
    // Fix-up round 1 note: with 4 or more sampled sprints that all
    // delivered 0, the line said "Ready to forecast" while the planner
    // blocks with "no-progress" and shows no forecast rows.
    const zeros = (n: number): Sprint[] => closed(n).map((s) => ({ ...s, pointsCompleted: 0 }));
    const oneDelivered = zeros(5).map((s, i) => (i === 4 ? { ...s, pointsCompleted: 20 } : s));
    const cases = [zeros(3), zeros(4), zeros(5), oneDelivered].map((s) => [...s, ...others]);
    expect(cases.map((s) => line(s).startsWith("Ready"))).toEqual(cases.map(plannerForecasts));
    expect(cases.map(line)).toEqual([
      "Close 1 more sprint with its points to forecast",
      "All 4 completed sprints delivered 0 points: nothing to forecast from yet",
      "All 5 completed sprints delivered 0 points: nothing to forecast from yet",
      "Ready to forecast from 5 completed sprints",
    ]);
  });

  it("counts the same from the completed sprints alone", () => {
    const sprints = [...closed(6), ...others];
    expect(line(completedSprints(sprints))).toBe(line(sprints));
  });
});

describe("the rating", () => {
  const rated: SprintSeries = { id: "s", ratings: { Velocity: 6, Quality: 8 } };

  it("averages the typed ratings when no computed score is given", () => {
    const status = sprintStatus(sprint(), rated);
    expect(
      hubTiles(sprint(), status, { average: null, count: 0 }).find((t) => t.id === "rating")
    ).toMatchObject({ value: "7", hint: "From Sprint Comparison" });
    expect(toolStatusLines(status, { average: null, count: 0 }, [])["sprint-compare"]).toBe(
      "Rated 7"
    );
  });

  it("shows Sprint Comparison's computed average when given, and nothing for null", () => {
    const status = sprintStatus(sprint(), rated);
    const tiles = hubTiles(sprint(), status, { average: null, count: 0 }, { rating: 8.4 });
    expect(tiles.find((t) => t.id === "rating")?.value).toBe("8.4");
    expect(
      hubTiles(sprint(), status, { average: null, count: 0 }, { rating: null }).find(
        (t) => t.id === "rating"
      )
    ).toBeUndefined();
    expect(
      toolStatusLines(status, { average: null, count: 0 }, [], { rating: null })["sprint-compare"]
    ).toBe("Not rated yet");
  });
});

describe("closing and nudges", () => {
  it("suggests completed points from the log, else what's stored", () => {
    const s = sprint({ pointsCompleted: 9 });
    const series: SprintSeries = { id: "s", days: [{ day: 3, completed: 12 }] };
    expect(suggestedCompletedPoints(s, series)).toEqual({ points: 12, fromDay: 3 });
    expect(suggestedCompletedPoints(s, undefined)).toEqual({ points: 9, fromDay: null });
    expect(suggestedCompletedPoints(sprint(), undefined)).toEqual({ points: null, fromDay: null });
  });

  it("flags each data problem, and a checked migration only once", () => {
    const s = sprint({ status: "completed", startDate: "2020-01-04", endDate: "" });
    const series: SprintSeries = { id: "s", migratedFrom: ["velocity"] };
    expect(sprintNudges(s, series)).toEqual(["no-points", "synthetic-dates", "migrated"]);
    expect(sprintNudges(s, series, new Set(["s"]))).toEqual(["no-points", "synthetic-dates"]);
    expect(sprintNudges(sprint(), undefined)).toEqual([]);
  });

  it("names where a migrated sprint came from", () => {
    expect(migratedSourceNames(["burndown"])).toBe("Burndown");
    expect(migratedSourceNames(["burndown", "burnup", "compare"])).toBe(
      "Burndown, Burnup and Sprint Comparison"
    );
    expect(migratedSourceNames([])).toBe("older tool data");
  });
});
