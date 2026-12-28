/**
 * tool.release_planner.* action coverage.
 *
 * Pure compute (Monte-Carlo), so we assert shape + monotonic percentile
 * ordering + sane magnitude rather than exact values:
 *   1. forecast is a read action
 *   2. empty velocities / zero backlog → all-zero forecast (no NaN)
 *   3. valid input → p50 ≤ p75 ≤ p85 ≤ p95, all finite, and the P50 is in
 *      the right ballpark (backlog / avg velocity)
 *   4. scopeBufferPct inflates the effective backlog
 *   5. it takes what the page takes: the minimum sample, the sprint
 *      lengths and the scope changes
 */

import { describe, it, expect } from "vitest";
import { registry } from "@/lib/actions/registry";
import { planRelease } from "@/app/(tools)/release-planner/plan";
import { validateScopeChange, validateSprintLength } from "@/app/(tools)/release-planner/validate";
import { velocity } from "@/lib/sprints/metrics";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CEREMONY_CADENCE_ID } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/release-planner";

function ctx() {
  return { userId: "test-user", source: "agent" as const, squadProfileIds: [] as string[] };
}

type Forecast = {
  effectiveBacklog: number;
  avgVelocity: number;
  sprints: { p50: number; p75: number; p85: number; p95: number };
  minSprints: number;
  maxSprints: number;
  unfinishedRuns: number;
  finishDates: { p50: string; p85: string; p95: string } | null;
  target: {
    date: string;
    sprints: number;
    chance: number;
    deliverable: { p50: number; p85: number };
  } | null;
  daysOff: { days: number; text: string } | null;
  note: string | null;
};

describe("tool.release_planner.forecast", () => {
  it("is registered as a read action", () => {
    expect(registry.get("tool.release_planner.forecast")?.category).toBe("read");
  });

  it("can't forecast without velocities: nulls, not 0 sprints (no NaN)", async () => {
    const action = registry.get("tool.release_planner.forecast");
    const r = (await action!.handler({ backlogPoints: 100, velocities: [] }, ctx())) as Forecast;
    expect(r.sprints).toEqual({ p50: null, p75: null, p85: null, p95: null });
    expect(r.avgVelocity).toBe(0);
  });

  it("returns an all-zero forecast for a zero backlog", async () => {
    const action = registry.get("tool.release_planner.forecast");
    const r = (await action!.handler(
      { backlogPoints: 0, velocities: [20, 22, 18, 21] },
      ctx()
    )) as Forecast;
    expect(r.sprints.p95).toBe(0);
  });

  it("produces monotonically ordered percentiles in a sane range", async () => {
    const action = registry.get("tool.release_planner.forecast");
    // 200 pts at ~20/sprint → ~10 sprints around the median.
    const r = (await action!.handler(
      { backlogPoints: 200, velocities: [18, 22, 19, 25, 21, 17, 23, 20], iterations: 3000 },
      ctx()
    )) as Forecast;
    expect(Number.isFinite(r.sprints.p50)).toBe(true);
    expect(r.sprints.p50).toBeGreaterThan(0);
    expect(r.sprints.p50).toBeLessThanOrEqual(r.sprints.p75);
    expect(r.sprints.p75).toBeLessThanOrEqual(r.sprints.p85);
    expect(r.sprints.p85).toBeLessThanOrEqual(r.sprints.p95);
    // ballpark: 200 / 20 = 10 sprints; allow a wide MC band.
    expect(r.sprints.p50).toBeGreaterThanOrEqual(7);
    expect(r.sprints.p50).toBeLessThanOrEqual(14);
  });

  it("inflates the effective backlog by scopeBufferPct", async () => {
    const action = registry.get("tool.release_planner.forecast");
    const r = (await action!.handler(
      { backlogPoints: 100, velocities: [20, 20, 20, 20], scopeBufferPct: 25 },
      ctx()
    )) as Forecast;
    expect(r.effectiveBacklog).toBe(125);
  });
});

describe("tool.release_planner.forecast matches the page", () => {
  const run = async (params: Record<string, unknown>) =>
    (await registry.get("tool.release_planner.forecast")!.handler(params, ctx())) as Forecast;

  it("counts 0-point sprints instead of dropping them", async () => {
    const withZero = await run({
      backlogPoints: 100,
      velocities: [20, 0, 20, 0],
      iterations: 2000,
    });
    const without = await run({
      backlogPoints: 100,
      velocities: [20, 20, 20, 20],
      iterations: 2000,
    });
    expect(without.sprints.p50).toBe(5);
    expect(withZero.sprints.p50).toBeGreaterThan(5);
  });

  it("never finishes when every sprint delivered 0", async () => {
    const r = await run({ backlogPoints: 50, velocities: [0, 0, 0, 0], iterations: 200 });
    expect(r.sprints.p50).toBeNull();
    expect(r.unfinishedRuns).toBe(200);
  });

  it("prefers scopeChangePct, and accepts a cut", async () => {
    expect(
      (
        await run({
          backlogPoints: 100,
          velocities: [20, 20, 20, 20],
          scopeChangePct: -20,
          scopeBufferPct: 50,
        })
      ).effectiveBacklog
    ).toBe(80);
  });

  it("forecasts the page's scope after a change, to the same tenth (CALC-03)", async () => {
    const page = (points: number, scopeChangePct: number | null) =>
      planRelease({
        scope: { source: "typed", points, items: 0, unestimated: 0 },
        scopeChangePct,
        velocitySource: "manual",
        sample: { points: [10, 10, 10, 10], labels: [] },
        headline: velocity([]),
        lengthDays: 14,
        lengthFrom: "user",
        start: { date: "2026-01-05", from: "user" },
        targetDate: "2026-03-02",
        targetFrom: "user",
      });
    // 40 at +1% is 40.4 points: the page rounded it to 40, a sprint short of the action's.
    for (const [points, change] of [
      [40, 1],
      [40.4, null],
      [48, 4.2],
    ] as const) {
      const p = page(points, change);
      const a = await run({
        backlogPoints: points,
        ...(change === null ? {} : { scopeChangePct: change }),
        velocities: [10, 10, 10, 10],
        startDate: "2026-01-05",
        sprintLengthDays: 14,
        targetDate: "2026-03-02",
      });
      expect(a.effectiveBacklog, `${points} ${change}`).toBe(p.effective);
      expect(a.finishDates?.p85).toBe(p.rows.find((r) => r.pct === 85)?.date);
      expect(a.target?.chance).toBe(p.target?.chance);
    }
    expect(page(40, 1).effective).toBe(40.4);
  });

  it("gives the page's chance by the target date, not one rounded again", async () => {
    const velocities = [18, 22, 19, 25, 21, 17, 23, 20];
    const start = { date: "2026-01-05", from: "user" as const };
    // Where the page shows 91%, 52% and 97%: the action's chance, rounded to
    // a tenth of a percent first, read 92%, 53% and 98%.
    for (const [points, change] of [
      [130, 20],
      [137, 20],
      [144, 5],
    ]) {
      const plan = (targetDate: string) =>
        planRelease({
          scope: { source: "typed", points, items: 0, unestimated: 0 },
          scopeChangePct: change,
          velocitySource: "manual",
          sample: { points: velocities, labels: [] },
          headline: velocity([]),
          lengthDays: 14,
          lengthFrom: "user",
          start,
          targetDate,
          targetFrom: "user",
        });
      const p50 = plan("").rows.find((r) => r.pct === 50)!.date;
      const p = plan(p50);
      const a = await run({
        backlogPoints: points,
        scopeChangePct: change,
        velocities,
        startDate: start.date,
        sprintLengthDays: 14,
        targetDate: p50,
      });
      expect(a.target?.chance, `${points} ${change}`).toBe(p.target?.chance);
    }
  });

  it("says a release with nothing left is done by the target date", async () => {
    const r = await run({
      backlogPoints: 0,
      velocities: [10, 10, 10, 10],
      startDate: "2026-01-05",
      sprintLengthDays: 14,
      targetDate: "2026-03-02",
    });
    expect(r.sprints.p85).toBe(0);
    expect(r.finishDates?.p85).toBe("2026-01-05");
    expect(r.target?.chance).toBe(1);
  });

  it("answers 'by this date?' with dates and the deliverable scope", async () => {
    const r = await run({
      backlogPoints: 100,
      velocities: [20, 20, 20, 20],
      startDate: "2026-11-02",
      sprintLengthDays: 14,
      targetDate: "2026-12-28",
    });
    // The fifth sprint's last working day, a Friday.
    expect(r.finishDates?.p50).toBe("2027-01-08");
    expect(r.target).toEqual({
      date: "2026-12-28",
      sprints: 4,
      chance: 0,
      deliverable: { p50: 80, p85: 80 },
    });
  });
});

describe("tool.release_planner.forecast takes what the page takes", () => {
  const schema = () => registry.get("tool.release_planner.forecast")!.paramsSchema;
  const accepts = (params: Record<string, unknown>) =>
    schema().safeParse({ backlogPoints: 100, velocities: [20, 20, 20, 20], ...params }).success;
  const pageBlocked = (velocities: number[]) =>
    planRelease({
      scope: { source: "typed", points: 100, items: 0, unestimated: 0 },
      scopeChangePct: null,
      velocitySource: "manual",
      sample: { points: velocities, labels: [] },
      headline: velocity([]),
      lengthDays: 14,
      lengthFrom: "user",
      start: { date: "2026-01-05", from: "user" },
      targetDate: "",
      targetFrom: null,
    }).blocked;

  it("forecasts from as many past sprints as the page, no fewer", () => {
    expect(pageBlocked([20, 20, 20])).toBe("small-sample");
    const three = schema().safeParse({ backlogPoints: 100, velocities: [20, 20, 20] });
    expect(three.success).toBe(false);
    expect(JSON.stringify(three.error?.issues)).toContain("at least 4 past sprints");
    expect(pageBlocked([20, 20, 20, 20])).toBeNull();
    expect(accepts({ velocities: [20, 20, 20, 20] })).toBe(true);
  });

  it("takes the page's sprint lengths", () => {
    for (const days of [1, 61, 90]) {
      expect(validateSprintLength(String(days)).ok, `page ${days}`).toBe(true);
      expect(accepts({ sprintLengthDays: days }), `action ${days}`).toBe(true);
    }
    for (const days of [0, 91]) {
      expect(validateSprintLength(String(days)).ok, `page ${days}`).toBe(false);
      expect(accepts({ sprintLengthDays: days }), `action ${days}`).toBe(false);
    }
  });

  it("takes the page's scope changes, under either name", () => {
    for (const pct of [-90, 0, 300]) {
      expect(validateScopeChange(String(pct)).ok, `page ${pct}`).toBe(true);
      expect(accepts({ scopeChangePct: pct }), `action ${pct}`).toBe(true);
    }
    for (const pct of [-91, 301, 500]) {
      expect(validateScopeChange(String(pct)).ok, `page ${pct}`).toBe(false);
      expect(accepts({ scopeChangePct: pct }), `action ${pct}`).toBe(false);
    }
    expect(accepts({ scopeBufferPct: 300 })).toBe(true);
    expect(accepts({ scopeBufferPct: 301 })).toBe(false);
  });
});

describe("tool.release_planner.throughput_forecast matches the page", () => {
  type Items = {
    when: { items: number; dates: { p85: string }; chance: number } | null;
    cutLine: {
      rows: {
        name: string;
        items: number;
        p85Date: string | null;
        inByTarget: boolean | null;
        unknown?: true;
        notBefore?: true;
      }[];
      above: number;
    } | null;
  };
  const WEEKS = [4, 6, 3, 5, 5, 4, 6, 5];
  const run = async (input: object) =>
    (await registry
      .get("tool.release_planner.throughput_forecast")!
      .handler(
        { source: "typed", weeklyThroughput: WEEKS, startDate: "2027-01-04", ...input },
        ctx()
      )) as Items;

  it("counts the week the target ends", async () => {
    // Friday 29 January closes the fourth week: it used to be 2% there and 79% on the Monday.
    const friday = await run({ items: 18, targetDate: "2027-01-29" });
    expect(friday.when!.chance).toBeGreaterThan(0.7);
    expect((await run({ items: 18, targetDate: "2027-02-01" })).when!.chance).toBe(
      friday.when!.chance
    );
  });

  it("takes an expected change of the item counts", async () => {
    const plain = await run({ items: 40, targetDate: "2027-03-08" });
    const grown = await run({ items: 40, scopeChangePct: 30, targetDate: "2027-03-08" });
    expect(plain.when).toMatchObject({ items: 40, dates: { p85: "2027-03-05" } });
    expect(grown.when).toMatchObject({ items: 52, dates: { p85: "2027-03-26" } });
    expect(plain.when!.chance).toBeGreaterThan(0.8);
    expect(grown.when!.chance).toBeLessThan(0.01);
  });

  it("gives a feature nobody has counted no date, nor the ones after it", async () => {
    const r = await run({
      targetDate: "2027-02-01",
      features: [
        { name: "Saved cards", items: 8 },
        { name: "New checkout" },
        { name: "Refunds", items: 6 },
      ],
    });
    const rows = r.cutLine!.rows;
    expect(rows[0]).toMatchObject({ name: "Saved cards", inByTarget: true });
    expect(rows[1]).toMatchObject({ unknown: true, p85Date: null, inByTarget: null });
    expect(rows[2]).toMatchObject({ notBefore: true, inByTarget: null });
    expect(rows[2].p85Date).not.toBeNull();
    expect(r.cutLine!.above).toBe(1);
  });
});

describe("tool.release_planner.forecast follows the team's week", () => {
  it("ends a sprint on its last working day", async () => {
    const forecast = (input: object) =>
      registry.get("tool.release_planner.forecast")!.handler(
        {
          backlogPoints: 40,
          velocities: [20, 20, 20, 20],
          startDate: "2027-01-03",
          sprintLengthDays: 14,
          ...input,
        },
        ctx()
      ) as Promise<Forecast>;
    // Sunday to Thursday, then with that last Thursday off.
    const workingDays = [0, 1, 2, 3, 4];
    expect((await forecast({ workingDays })).finishDates?.p85).toBe("2027-01-28");
    // 38 points fit now, so one point fewer than the 39 asked for: two left out of 40.
    expect(
      (await forecast({ workingDays, holidays: ["2027-01-28"], backlogPoints: 38 })).finishDates
        ?.p85
    ).toBe("2027-01-27");
    expect((await forecast({})).finishDates?.p85).toBe("2027-01-29");
  });

  it("reads the saved week and holidays when the caller leaves them out, as the page does", async () => {
    useWorkspaceStore.setState({
      ceremonyCadences: [
        {
          id: CEREMONY_CADENCE_ID,
          ...DEFAULT_CADENCE,
          workingDays: [0, 1, 2, 3, 4],
          holidays: ["2027-01-11", "2027-01-12"],
        },
      ],
    });
    const input = {
      backlogPoints: 40,
      velocities: [20, 20, 20, 20],
      startDate: "2027-01-03",
      sprintLengthDays: 14,
      targetDate: "2027-01-28",
    };
    const forecast = (extra: object = {}) =>
      registry
        .get("tool.release_planner.forecast")!
        .handler({ ...input, ...extra }, ctx()) as Promise<Forecast>;
    // Two of the first sprint's ten days off: 36 points by the target, a third sprint for the rest.
    expect(await forecast()).toMatchObject({
      finishDates: { p85: "2027-02-11" },
      target: { sprints: 2, chance: 0, deliverable: { p50: 36, p85: 36 } },
      daysOff: { days: 2, text: "2 working days (Jan 11, 2027 to Jan 12, 2027)" },
    });
    // The caller's own win, one at a time; [] is no holidays.
    expect(await forecast({ holidays: [] })).toMatchObject({
      finishDates: { p85: "2027-01-28" },
      target: { sprints: 2, chance: 1 },
      daysOff: null,
    });
    // Monday to Friday, with the saved holidays.
    expect((await forecast({ workingDays: [1, 2, 3, 4, 5] })).target).toMatchObject({ sprints: 1 });
    useWorkspaceStore.setState({ ceremonyCadences: [] });
  });

  it("says how rough a short history is", async () => {
    const forecast = (velocities: number[]) =>
      registry
        .get("tool.release_planner.forecast")!
        .handler({ backlogPoints: 80, velocities }, ctx()) as Promise<Forecast>;
    expect((await forecast([20, 21, 20, 22])).note).toMatch(/^With 4 sprints of history/);
    expect((await forecast(Array(10).fill(20))).note).toBeNull();
  });

  it("grows the features of an item forecast to what the whole grows to", async () => {
    const r = (await registry.get("tool.release_planner.throughput_forecast")!.handler(
      {
        weeklyThroughput: [4, 6, 3, 5, 5, 4, 6, 5],
        items: 26,
        scopeChangePct: 15,
        startDate: "2027-01-04",
        targetDate: "2027-02-12",
        features: [3, 2, 3, 3, 2, 3, 3, 1, 3, 3].map((items, i) => ({ name: `F${i}`, items })),
      },
      ctx()
    )) as { when: { items: number }; cutLine: { rows: { cumulative: number }[]; above: number } };
    expect(r.when.items).toBe(30);
    expect(r.cutLine.rows[9].cumulative).toBe(30);
    expect(r.cutLine.above).toBe(9);
  });
});
