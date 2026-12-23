import { describe, expect, it } from "vitest";
import type { Sprint } from "@/lib/stores/workspace-types";
import { exampleBurndown } from "@/app/(tools)/burndown/example";
import { burndownTiles } from "@/app/(tools)/burndown/tiles";
import { burnSeries, burnStatus, trendPoints } from "@/lib/sprints/burn";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { projectFinish, sprintStatus } from "@/lib/sprints/metrics";
import { seriesFor, sprintWorkingDays } from "@/lib/sprints/series";

/**
 * A projection is judged late or on time on where the pace really crosses,
 * not on that crossing rounded to a tenth (audit V3 T014's remaining note,
 * J06): a crossing at 10.03 of 10 working days, rounded to 10.0, read
 * "finishes on the last day", though the work runs past the end. The pace is
 * carried on from the points left now, so on the built-in example (15 Dec
 * 2026) it is late by more than that; the hub's case below is the narrow one.
 */

const TODAY = "2026-12-15";

/** The least-squares crossing of `target`, unrounded. */
function rawCrossing(points: { x: number; y: number }[], target: number): number {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my);
    sxx += (p.x - mx) ** 2;
  }
  const slope = sxy / sxx;
  return (target - (my - slope * mx)) / slope;
}

describe("the built-in example's projected finish", () => {
  const ex = exampleBurndown(TODAY);
  const sprint = ex.current;
  const burn = burnSeries({
    sprint,
    series: seriesFor(ex.series, sprint.id),
    stories: ex.stories,
    calendar: DEFAULT_CALENDAR,
    today: TODAY,
  });
  const status = burnStatus(burn, sprint);
  const raw = rawCrossing(trendPoints(burn, sprint, "remaining"), 0);
  const total = sprintWorkingDays(sprint, DEFAULT_CALENDAR);

  it("is late when the pace crosses after the last working day", () => {
    expect(raw).toBeGreaterThan(total);
    expect(status.willFinishOnTime).toBe(false);
  });

  it("names a day after the last one, in the verdict and the tile", () => {
    expect(status.projectedFinishDay).toBeGreaterThan(burn.lengthDays);
    expect(status.verdict).not.toMatch(/finishes on the last day/);
    expect(status.verdict).toMatch(/finishes on day \d+, \d+ days? late/);
    const tile = burndownTiles(sprint, burn, status).find((t) => t.id === "finish")!;
    expect(tile.tone).toBe("warning");
    expect(tile.hint).toMatch(/after the last day/);
  });

  it("leaves Burnup's day, which the trend reaches well inside the sprint", () => {
    expect(status.projectedMeetDay).toBe(12);
    expect(status.willMeetOnTime).toBe(true);
  });
});

describe("projectFinish", () => {
  it("rounds a crossing up to the next tenth, never down past it", () => {
    // 24.3, 14.3: the trend reaches 0 at 2.43, which used to read 2.4.
    expect(projectFinish([24.3, 14.3])).toBe(2.5);
    // Just past a whole day stays past it.
    const pts = [
      { x: 0, y: 30.1 },
      { x: 10, y: 0.1 },
    ];
    expect(projectFinish(pts)).toBe(10.1);
  });

  it("keeps a crossing that falls on a tenth (or a whole day) where it is", () => {
    expect(projectFinish([40, 30, 20])).toBe(4);
    // 2 a day, carried on from the 31 left now.
    expect(projectFinish([40, 37, 37, 35, 31])).toBe(19.5);
    // 0.1 steps carry float noise (0.30000000000000004): still 3.3, not 3.4.
    expect(projectFinish([3.3, 2.2, 1.1])).toBe(3);
    expect(projectFinish([0, 1.1], { target: 3.63 })).toBe(3.3);
  });
});

describe("the hub's sprintStatus", () => {
  it("is late too when the remaining trend crosses just after the last day", () => {
    // Ten calendar days, no calendar: 30.1 → 0.1 over days 0 … 10 crosses at 10.03.
    const sprint: Sprint = {
      id: "h",
      name: "Hub",
      startDate: "2026-11-02",
      endDate: "2026-11-12",
      pointsPlanned: 30,
      status: "active",
    };
    const days = Array.from({ length: 11 }, (_, d) => ({ day: d, remaining: 30.1 - 3 * d }));
    const s = sprintStatus(sprint, { id: "h", days });
    expect(s.projectedFinishDay).toBeGreaterThan(10);
    expect(s.willFinishOnTime).toBe(false);
  });
});
