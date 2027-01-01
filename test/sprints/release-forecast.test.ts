/**
 * The Release Planner's points forecast (lib/sprints/release-forecast) with
 * decimal velocities (CALC-01). A run is done when its draws cover the
 * scope: floating point leaves a residue when decimals add up exactly to it
 * (101 minus ten draws of 10.1 leaves 1e-14), and that residue used to cost
 * every such run one more sprint, so the page showed a 0% chance beside a
 * P85 that delivers the whole scope.
 */

import { describe, expect, it } from "vitest";
import { chanceWithin, deliverableIn, simulateRelease } from "@/lib/sprints/release-forecast";
import { planRelease, type ReleasePlanInput } from "@/app/(tools)/release-planner/plan";
import { releaseForecast } from "@/lib/actions/tools/release-planner";
import { velocity } from "@/lib/sprints/metrics";

const OPTS = { iterations: 2000 };

function plan(points: number, velocities: number[], targetDate: string) {
  const input: ReleasePlanInput = {
    scope: { source: "typed", points, items: 0, unestimated: 0 },
    scopeChangePct: null,
    velocitySource: "manual",
    sample: { points: velocities, labels: velocities.map((_, i) => `Sprint ${i + 1}`) },
    headline: velocity([]),
    lengthDays: 14,
    lengthFrom: "user",
    start: { date: "2026-01-05", from: "user" },
    targetDate,
    targetFrom: "user",
  };
  return planRelease(input, OPTS);
}

describe("simulateRelease with decimal velocities (CALC-01)", () => {
  it("keeps each run's history the same for the date and scope forecasts", () => {
    for (const sample of [
      [0, 1, 2, 4],
      [0, 0.2, 0.6, 0.9, 0.05, 0.02, 0.36, 0.07],
      [7.96],
      [0.04],
    ]) {
      for (const length of [1, 2, 3, 6, 10]) {
        for (const options of [
          OPTS,
          { ...OPTS, shares: [0.8, 0, 1], weights: sample.map((_, i) => i + 1) },
        ]) {
          const scope = deliverableIn(sample, length, options)!;
          for (const q of [50, 85] as const) {
            const points = scope[`p${q}` as const];
            if (points === 0) continue;
            const result = simulateRelease(points, sample, options)!;
            expect(chanceWithin(result, length)).toBeGreaterThanOrEqual(q / 100);
          }
        }
      }
    }
    expect(deliverableIn([0.1], 500, { iterations: 10 })).toEqual({ p50: 50, p85: 50 });
  });

  it.each([
    [154, 50],
    [11, 85],
  ] as const)("includes an exact confidence boundary (seed %i, %i percent)", (seed, confidence) => {
    const options = { iterations: 20, seed };
    const history = [0, 1, 1, 1, 1];
    const byDate = simulateRelease(1, history, options)!;
    const atLeast = deliverableIn(history, 1, options)!;
    expect(chanceWithin(byDate, 1)).toBe(confidence / 100);
    expect(byDate[`p${confidence}` as const]).toBe(1);
    expect(atLeast[`p${confidence}` as const]).toBe(1);
  });

  it("can finish less than a tenth of a point on the page and through the action", () => {
    const velocities = [0.04, 0.04, 0.04, 0.04];
    const a = releaseForecast({ backlogPoints: 0.04, velocities });
    expect(a).toMatchObject({ effectiveBacklog: 0.04, avgVelocity: 0.04, sprints: { p85: 1 } });
    const p = plan(0.04, velocities, "2026-01-16");
    expect(p.target).toMatchObject({
      sprints: 1,
      chance: 1,
      deliverable: { p50: 0.04, p85: 0.04 },
    });
  });

  it("finishes in the sprints whose points add up to the scope exactly", () => {
    const f = simulateRelease(101, [10.1, 10.1, 10.1, 10.1], OPTS)!;
    expect([f.p50, f.p75, f.p85, f.p95]).toEqual([10, 10, 10, 10]);
    expect(chanceWithin(f, 10)).toBe(1);
    const tenths = simulateRelease(0.3, [0.1], OPTS)!;
    expect(tenths.p95).toBe(3);
  });

  it("still needs one more sprint for a real shortfall", () => {
    const f = simulateRelease(102, [10.1, 10.1, 10.1, 10.1], OPTS)!;
    expect([f.p50, f.p95]).toEqual([11, 11]);
    expect(chanceWithin(f, 10)).toBe(0);
    // A tenth of a point left over is scope, not rounding.
    expect(simulateRelease(30.1, [10], OPTS)!.p50).toBe(4);
  });

  it("gives the runs of the same sample counted in whole tenths", () => {
    // The same draws (same seed), so the only difference is the arithmetic.
    const cases: [number, number[]][] = [
      [100, [9.9, 10.1, 10, 10]],
      [60, [7.3, 8.1, 6.6, 9.2]],
      [200, [19.8, 20.2, 20.1, 19.9]],
    ];
    for (const [scope, draws] of cases) {
      const decimal = simulateRelease(scope, draws, OPTS)!;
      const whole = simulateRelease(
        scope * 10,
        draws.map((d) => Math.round(d * 10)),
        OPTS
      )!;
      expect(decimal.histogram, String(scope)).toEqual(whole.histogram);
    }
  });

  it("keeps the page's chance and its P85 promise in step", () => {
    // 10 sprints of 14 days from 5 Jan end on Sunday 24 May, their work on Friday the 22nd.
    const p = plan(101, [10.1, 10.1, 10.1, 10.1], "2026-05-25");
    expect(p.rows.map((r) => r.sprints)).toEqual([10, 10, 10, 10]);
    expect(p.target).toMatchObject({ sprints: 10, chance: 1, deliverable: { p85: 101 } });
    expect(plan(101, [10.1, 10.1, 10.1, 10.1], "2026-05-22").target?.chance).toBe(1);
    // A day before that Friday 9 sprints fit: no run finishes.
    expect(plan(101, [10.1, 10.1, 10.1, 10.1], "2026-05-21").target?.chance).toBe(0);
  });

  it("gives the forecast action the same sprints", () => {
    const r = releaseForecast({ backlogPoints: 101, velocities: [10.1, 10.1, 10.1, 10.1] });
    expect(r.sprints).toEqual({ p50: 10, p75: 10, p85: 10, p95: 10 });
  });
});
