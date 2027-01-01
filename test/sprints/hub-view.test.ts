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
  velocityFor,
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
  it("shows entered totals without rounding a quarter of a point to a tenth", () => {
    const s = sprint({ pointsPlanned: 1.25 });
    const series: SprintSeries = { id: "s", days: [{ day: 0, remaining: 0.25 }] };
    const tiles = hubTiles(s, sprintStatus(s, series), { average: 1.2, count: 3 });
    const tile = (id: string) => tiles.find((t) => t.id === id);
    expect(tile("committed")?.value).toBe("1.25");
    expect(tile("remaining")?.value).toBe("0.25");
    expect(tile("done")?.value).toBe("1");
    expect(tile("average")?.hint).toContain("0.05 over");
  });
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

  it("never measure a sprint nobody committed to against a promise of 0", () => {
    // Brought in from a tracker: "Committed 0 points", "Plan vs average 0 vs 10, 10 under the last sprint".
    const s = sprint({ status: "completed", pointsPlanned: 0, pointsCompleted: 10 });
    const average = { average: 10, count: 1 };
    const byId = (tiles: ReturnType<typeof hubTiles>) =>
      Object.fromEntries(tiles.map((t) => [t.id, t]));
    const closed = byId(hubTiles(s, sprintStatus(s, undefined), average));
    expect(closed.committed).toMatchObject({ value: "No commitment", empty: true });
    expect(closed.committed.unit).toBeUndefined();
    expect(closed.scope).toMatchObject({ value: "Not logged yet", empty: true });
    expect(closed.done).toMatchObject({ value: "10", hint: "When the sprint closed" });
    expect(closed.gap).toMatchObject({ value: "No commitment", empty: true });
    expect(closed.average).toEqual({
      id: "average",
      label: "Recent average",
      value: "10",
      unit: "points",
      hint: "The last sprint",
      tone: "default",
    });
    // Running, with a typed log: "+13 since the plan" in amber, and "Behind by 6 points".
    const running = sprint({ pointsPlanned: 0 });
    const log: SprintSeries = {
      id: "s",
      days: [
        { day: 0, remaining: 13 },
        { day: 5, remaining: 6 },
      ],
    };
    const open = byId(
      hubTiles(running, sprintStatus(running, log), { average: 30, count: 3, atLength: true })
    );
    // Its first reading says what the sprint started with.
    expect(open.scope).toMatchObject({ value: "13", tone: "default" });
    expect(open.scope.hint).toBeUndefined();
    expect(open.done).toMatchObject({ value: "7", hint: "54% of the scope" });
    expect(open.gap).toMatchObject({ value: "No commitment", tone: "default", empty: true });
    expect(open.remaining).toMatchObject({ value: "6" });
    expect(open.average).toMatchObject({ value: "30", hint: "The last 3 sprints at this length" });
    // A scope typed on Burnup says it.
    const scoped: SprintSeries = {
      ...log,
      days: [
        { day: 0, remaining: 13, scope: 13 },
        { day: 5, remaining: 6, scope: 15 },
      ],
    };
    const typed = byId(hubTiles(running, sprintStatus(running, scoped), average));
    expect(typed.scope).toMatchObject({ value: "15", tone: "default" });
    expect(typed.scope.hint).toBeUndefined();
    expect(typed.done).toMatchObject({ value: "9", hint: "60% of the scope" });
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

  it("hold a sprint's plan against the velocity at its own length, as Planning does", () => {
    // Four two-week sprints around 30, Monday to Friday.
    const past = [30, 29, 30, 31].map((points, i) => {
      const day = (n: number) =>
        new Date(Date.UTC(2026, 9, 26) + n * 86_400_000).toISOString().slice(0, 10);
      return sprint({
        id: `p${i}`,
        startDate: day(i * 14),
        endDate: day(i * 14 + 11),
        pointsPlanned: 30,
        pointsCompleted: points,
        status: "completed",
      });
    });
    const tile = (startDate: string, endDate: string, pointsPlanned: number, history = past) => {
      const s = sprint({ id: "now", startDate, endDate, pointsPlanned });
      return hubTiles(s, sprintStatus(s, undefined), velocityFor(s, [...history, s])).find(
        (t) => t.id === "average"
      )!;
    };
    // Three weeks at the 45 Planning suggests: "15 over", in amber.
    expect(tile("2026-12-21", "2027-01-08", 45)).toMatchObject({
      value: "45 vs 45",
      hint: "Same as the last 3 sprints at this length",
      tone: "default",
    });
    // One week at 28: "2 under", and Planning says twice what fits.
    expect(tile("2026-12-21", "2026-12-25", 28)).toMatchObject({
      value: "28 vs 15",
      hint: "13 over the last 3 sprints at this length",
      tone: "warning",
    });
    // Two weeks, as before.
    expect(tile("2026-12-21", "2027-01-01", 33)).toMatchObject({
      value: "33 vs 30",
      hint: "3 over the last 3 sprints' average",
      tone: "default",
    });
    expect(tile("2026-12-21", "2026-12-25", 15, past.slice(0, 1)).hint).toBe(
      "Same as the last sprint at this length"
    );
    expect(tile("2026-12-21", "2026-12-25", 15, [])).toMatchObject({ value: "No history yet" });
  });

  it("say that sprints finished without points, not that none has finished", () => {
    // A team that doesn't estimate closes each at 0 of 0. The cockpit said
    // "No history yet: close a sprint to compare", and the card "No finished sprints yet".
    const closed = [0, 1, 2].map((i) =>
      sprint({
        id: `c${i}`,
        startDate: `2026-11-0${i + 1}`,
        endDate: `2026-11-1${i}`,
        status: "completed",
        pointsPlanned: 0,
        pointsCompleted: 0,
      })
    );
    const now = sprint({ id: "now", pointsPlanned: 0 });
    const read = (history: Sprint[]) => {
      const all = [...history, now];
      const status = sprintStatus(now, undefined);
      const tile = (average: ReturnType<typeof averageVelocity>) => {
        const t = hubTiles(now, status, average).find((x) => x.id === "average")!;
        return `${t.value}: ${t.hint}`;
      };
      // The cockpit's own average, and its export's.
      const tiles = [velocityFor(now, all), averageVelocity(completedSprints(all), "now")];
      return [
        ...tiles.map(tile),
        toolStatusLines(status, averageVelocity(completedSprints(all)), all).velocity,
      ];
    };
    const three = "The 3 finished sprints were closed with no points planned or done";
    expect(read(closed)).toEqual([`No velocity: ${three}`, `No velocity: ${three}`, three]);
    const one = "The finished sprint was closed with no points planned or done";
    expect(read(closed.slice(0, 1))).toEqual([`No velocity: ${one}`, `No velocity: ${one}`, one]);
    // None finished, and one closed without its points: as before.
    const none = [
      "No history yet: Close a sprint to compare",
      "No history yet: Close a sprint to compare",
      "No finished sprints yet",
    ];
    expect(read([])).toEqual(none);
    expect(read([sprint({ id: "np", status: "completed", pointsPlanned: 0 })])).toEqual(none);
    // One with points beside them: there is a velocity, and nothing to explain.
    const pointed = { ...closed[0], id: "p", pointsPlanned: 10, pointsCompleted: 12 };
    expect(averageVelocity([...closed, pointed])).toEqual({
      average: 12,
      count: 1,
      sprintIds: ["p"],
    });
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
