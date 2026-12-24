import { describe, expect, it } from "vitest";
import {
  detectCommitmentErosion,
  detectVelocityDecline,
  runAntiPatternRules,
} from "@/lib/analytics/anti-patterns";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Workspace } from "@/lib/stores/workspace-types";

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
    const signal = detectVelocityDecline(done(20, 48, 50, 45, 41, 38, 33));
    expect(signal?.description).toBe(
      "Velocity has fallen across the last 6 sprints (48 → 50 → 45 → 41 → 38 → 33)."
    );
    expect(signal?.evidence.at(-1)).toBe("Sprint 7: 33 pts");
  });
});

describe("commitment erosion", () => {
  const signal = (...rows: [number, number][]) =>
    detectCommitmentErosion(workspace({ sprints: sprints(rows) }));

  it("isn't said of a team that meets or beats its commitment", () => {
    expect(signal([26, 20], [25, 20], [24, 20])).toBeNull();
    expect(signal([40, 40], [39, 40], [38, 40])).toBeNull();
  });

  it("is said when the last three all fall short, or slide well below it", () => {
    expect(signal([30, 40], [30, 40], [30, 40])).not.toBeNull();
    expect(signal([40, 40], [36, 40], [30, 40])?.description).toBe(
      "The last 3 sprints completed 100%, 90% and 75% of their commitment."
    );
  });

  it("doesn't count a sprint with no commitment as one that was met", () => {
    expect(signal([20, 0], [36, 40], [30, 40])).toBeNull();
    expect(signal([30, 40], [30, 40], [20, 0], [30, 40])).not.toBeNull();
  });
});
