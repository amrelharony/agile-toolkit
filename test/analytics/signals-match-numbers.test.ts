import { describe, expect, it } from "vitest";
import {
  detectCommitmentErosion,
  detectTechDebtAcceleration,
  detectVelocityDecline,
  runAntiPatternRules,
} from "@/lib/analytics/anti-patterns";
import { workspaceInsights } from "@/lib/analytics/insights";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, TechDebtItem, Workspace } from "@/lib/stores/workspace-types";

/**
 * The warnings on the home page and the tools say only what the team's
 * numbers support: no fall that isn't one, no trend from a few sprints, and
 * no "cut your commitment" for a team that meets it.
 */

const workspace = (over: Partial<Workspace>): Workspace =>
  ({ ...useWorkspaceStore.getState(), ...over }) as unknown as Workspace;

/** Finished sprints two weeks apart, oldest first: [points done, points planned]. */
const sprints = (rows: [done: number, planned: number][], first = 1): Sprint[] =>
  rows.map(([done, planned], i) => {
    const start = Date.UTC(2026, 0, 5) + i * 14 * 86_400_000;
    const day = (t: number) => new Date(t).toISOString().slice(0, 10);
    return {
      id: `s${i}`,
      name: `Sprint ${first + i}`,
      status: "completed",
      startDate: day(start),
      endDate: day(start + 11 * 86_400_000),
      pointsPlanned: planned,
      pointsCompleted: done,
    } as Sprint;
  });

const done = (...points: number[]) =>
  workspace({ sprints: sprints(points.map((p) => [p, 40] as [number, number])) });

describe("the velocity forecast", () => {
  const body = (...points: number[]) =>
    workspaceInsights(done(...points)).find((i) => i.id === "forecast-velocity")?.body;

  it("gives a range only when there is one", () => {
    expect(body(20, 30, 40, 25, 35)).toMatch(/It lands between \d+ and \d+ about 4 times in 5\.$/);
    // It said "It lands between 30 and 30".
    expect(body(30, 30, 30, 30)).toBe("The average of the last 3 finished sprints.");
  });
});

describe("velocity trending down", () => {
  it("isn't said of a team whose velocity went up", () => {
    expect(detectVelocityDecline(done(20, 40, 39, 38))).toBeNull();
    expect(detectVelocityDecline(done(40, 39, 38, 60))).toBeNull();
    expect(detectVelocityDecline(done(20, 21, 20, 40, 39, 38))).toBeNull();
    expect(runAntiPatternRules(done(20, 40, 39, 38)).map((s) => s.id)).not.toContain(
      "VELOCITY_DECLINE_WITH_SCOPE_CREEP"
    );
  });

  it("isn't said of a steady team, nor from too few sprints for a trend", () => {
    expect(detectVelocityDecline(done(31, 29, 32, 30, 31, 28))).toBeNull();
    expect(detectVelocityDecline(done(40, 38, 35, 33, 30))).toBeNull();
  });

  it("is said of a real fall, over the sprints it names", () => {
    const signal = detectVelocityDecline(done(48, 50, 45, 41, 38, 33));
    expect(signal?.description).toBe(
      "Velocity has fallen steadily over the last 6 sprints (48 → 50 → 45 → 41 → 38 → 33)."
    );
    expect(signal?.evidence.at(-1)).toBe("Sprint 6: 33 pts");
  });
});

describe("commitment erosion", () => {
  const signal = (...rows: [number, number][]) =>
    detectCommitmentErosion(workspace({ sprints: sprints(rows) }));

  it("isn't said of a team that meets or beats its commitment", () => {
    expect(signal([26, 20], [25, 20], [24, 20])).toBeNull();
    expect(signal([40, 40], [39, 40], [38, 40])).toBeNull();
  });

  it("is said when the last three all fall short, not of one short sprint after two good ones", () => {
    expect(signal([30, 40], [30, 40], [30, 40])?.description).toBe(
      "The last 3 sprints finished 75% of their commitment on average, and none of them reached 85%."
    );
    // Its title is "Three sprints in a row under the commitment": the first met it.
    expect(signal([40, 40], [36, 40], [30, 40])).toBeNull();
  });

  it("doesn't count a sprint with no commitment as one that was met", () => {
    expect(signal([20, 0], [36, 40], [30, 40])).toBeNull();
    expect(signal([30, 40], [30, 40], [20, 0], [30, 40])).not.toBeNull();
  });

  it("isn't said of old sprints once the team no longer commits to points", () => {
    expect(signal([30, 40], [30, 40], [30, 40], [20, 0], [22, 0])).toBeNull();
  });
});

describe("tech debt accumulating", () => {
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const debt = (raised: number[], resolved: (number | null)[] = []) =>
    workspace({
      techDebt: raised.map(
        (days, i): TechDebtItem => ({
          id: `d${i}`,
          title: `Debt ${i}`,
          impact: 3,
          effort: 2,
          raisedAt: daysAgo(days),
          ...(typeof resolved[i] === "number" ? { resolvedAt: daysAgo(resolved[i]) } : {}),
        })
      ),
    });

  it("isn't said of a team that is paying its debt down", () => {
    const raised = [40, 39, 38, 37, 36, 35, 4, 3, 2];
    // The same nine items with nothing fixed: fewer new ones than the month before.
    expect(detectTechDebtAcceleration(debt(raised))).toBeNull();
    expect(detectTechDebtAcceleration(debt(raised, [9, 8, 7, 6, 5, 4]))).toBeNull();
  });

  it("isn't said when as much was paid down as raised", () => {
    expect(detectTechDebtAcceleration(debt([20, 10, 5, 90, 90, 90], [2, 2, 2]))).toBeNull();
    expect(
      detectTechDebtAcceleration(debt([20, 10, 5, 90, 90, 90], [null, null, null, 3, 3, 3]))
    ).toBeNull();
  });

  it("is said when more is raised than paid down, with both numbers", () => {
    // A list that was started this quarter has nothing to compare with yet.
    expect(detectTechDebtAcceleration(debt([3, 2, 1]))).toBeNull();
    const mixed = detectTechDebtAcceleration(debt([25, 20, 15, 10, 5, 2, 45, 120], [3, 3, 3]));
    expect(mixed?.description).toBe(
      "In the last 90 days 7 debt items were raised and 3 resolved: 4 more than before."
    );
    expect(mixed?.evidence.map((e) => e.slice(0, 6))).toEqual(["Debt 3", "Debt 4", "Debt 5"]);
  });
});

describe("velocity outlier", () => {
  const rows = [30, 31, 60, 29, 30, 31, 30, 70].map((p) => [p, 30] as [number, number]);
  const outlier = (list: Sprint[]) =>
    workspaceInsights(workspace({ sprints: list })).find((i) => i.kind === "anomaly")?.title;

  it("names the sprint as the team does, not by its place in the list", () => {
    expect(outlier(sprints(rows, 21))).toBe(
      "Sprint 28 finished 70 points, more than twice the usual 30.5"
    );
    const own = sprints(rows).map((s, i) => (i === 7 ? { ...s, name: "Checkout week" } : s));
    expect(outlier(own)).toMatch(/^Checkout week finished 70 points/);
    // The 60 of five sprints ago is history: only the last one is remarked on.
    expect(outlier(sprints(rows.slice(0, 7)))).toBeUndefined();
  });

  it("falls back to its place when it has no name", () => {
    expect(outlier(sprints(rows, 21).map((s) => ({ ...s, name: " " })))).toMatch(
      /^Sprint 8 finished 70 points/
    );
  });
});
