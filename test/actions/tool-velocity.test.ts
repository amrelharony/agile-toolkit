/**
 * tool.velocity.compute coverage.
 *
 *   1. registered as a read action
 *   2. empty → zeroed metrics, no forecast (no NaN)
 *   3. explicit velocities → correct average + rolling avg (last 3)
 *   4. reads completed sprints from the workspace when no array is passed
 *      (and ignores non-completed / missing-points sprints)
 *   5. a steadily rising series trends "up" and forecasts a positive next
 *   6. the page's numbers: the shared velocity (last 3 by END date, not
 *      store order), the graded say/do and points per person-day
 *   7. the MCP path reads the same rows and returns the same numbers
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

// The MCP path lists rows from the server store: an in-memory list per kind.
const rows = vi.hoisted(() => new Map<string, unknown[]>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(async (_u: string, kind: string) => rows.get(kind) ?? []),
    // The team's cadence (its working week), for the next sprint's length.
    serverGetEntity: vi.fn(async (_u: string, kind: string) => rows.get(kind)?.[0] ?? null),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  CEREMONY_CADENCE_ID,
  type CapacityPlan,
  type CeremonyCadenceDoc,
  type Sprint,
} from "@/lib/stores/workspace-types";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { capacityPlanIdFor, CAPACITY_PLAN_ID } from "@/lib/sprints/capacity";
import { toVelocityRows, velocitySummary } from "@/app/(tools)/velocity/view";

import "@/lib/actions/tools/velocity";

function ctx(source: "agent" | "mcp" = "agent") {
  return { userId: "test-user", source, squadProfileIds: [] as string[] };
}

type Metrics = {
  count: number;
  average: number;
  rollingAverage: number;
  trend: "up" | "down" | "none";
  trendSignificant: boolean;
  predictability: number;
  forecastNext: null | { yHat: number; lower80: number; upper80: number };
  velocities: number[];
  velocity: {
    average: number | null;
    count: number;
    window: number;
    sprintIds: string[];
    unpointed?: number;
  };
  sayDo: null | {
    perSprint: { sprintId: string; pct: number; grade: string }[];
    met: number;
    close: number;
    missed: number;
    over: number;
    considered: number;
    metPct: number | null;
    meanPct: number | null;
  };
  perPersonDay: null | {
    average: number | null;
    count: number;
    perSprint: { sprintId: string; points: number; personDays: number; perDay: number }[];
  };
};

function sprint(p: Partial<Sprint> & Pick<Sprint, "id">): Sprint {
  return {
    name: p.id,
    startDate: "2026-01-01",
    endDate: "2026-01-14",
    pointsPlanned: 20,
    status: "completed",
    ...p,
  } as Sprint;
}

const plan = (sprintId: string | null, people: { availability: number; daysOff: number }[]) =>
  ({
    id: sprintId ? capacityPlanIdFor(sprintId) : CAPACITY_PLAN_ID,
    ...(sprintId ? { sprintId } : {}),
    members: people.map((m, i) => ({ id: `m${i}`, name: `P${i}`, role: "Dev", ...m })),
    config: {
      sprintDays: 10,
      ceremonyOverhead: 10,
      focusFactor: 0.8,
      hoursPerDay: 6,
      pointsCommitted: "",
    },
  }) as CapacityPlan;

describe("tool.velocity.compute", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ sprints: [], capacityPlans: [] });
    rows.clear();
  });

  it("is a read action", () => {
    expect(registry.get("tool.velocity.compute")?.category).toBe("read");
  });

  it("returns zeroed metrics for no data (no NaN)", async () => {
    const action = registry.get("tool.velocity.compute");
    const r = (await action!.handler({ velocities: [] }, ctx())) as Metrics;
    expect(r.count).toBe(0);
    expect(r.average).toBe(0);
    expect(r.forecastNext).toBeNull();
    // The shared velocity says "none", never 0.
    expect(r.velocity.average).toBeNull();
    expect(r.sayDo).toBeNull();
    expect(r.perPersonDay).toBeNull();
  });

  it("says how many sprints a team that doesn't estimate has finished", async () => {
    const compute = async () =>
      ((await registry.get("tool.velocity.compute")!.handler({}, ctx())) as Metrics).velocity;
    const closed = (id: string, over: Partial<Sprint> = {}) =>
      sprint({ id, pointsPlanned: 0, pointsCompleted: 0, ...over });
    useWorkspaceStore.setState({ sprints: [closed("a"), closed("b"), closed("c")] });
    expect(await compute()).toEqual({
      average: null,
      count: 0,
      window: 3,
      sprintIds: [],
      unpointed: 3,
    });
    // Nothing to explain with an average, or with no sprint finished.
    useWorkspaceStore.setState({ sprints: [closed("a"), closed("b", { pointsCompleted: 8 })] });
    expect(await compute()).toEqual({ average: 8, count: 1, window: 3, sprintIds: ["b"] });
    useWorkspaceStore.setState({ sprints: [closed("a", { status: "active" })] });
    expect(await compute()).toEqual({ average: null, count: 0, window: 3, sprintIds: [] });
  });

  it("computes average and rolling average (last 3) from an explicit series", async () => {
    const action = registry.get("tool.velocity.compute");
    const r = (await action!.handler({ velocities: [10, 20, 30, 40] }, ctx())) as Metrics;
    expect(r.count).toBe(4);
    expect(r.average).toBe(25); // (10+20+30+40)/4
    expect(r.rollingAverage).toBe(30); // (20+30+40)/3
    expect(r.velocity).toMatchObject({ average: 30, count: 3, window: 3 });
  });

  it("reads completed sprints from the workspace, ignoring non-completed", async () => {
    useWorkspaceStore.getState().upsertSprint(sprint({ id: "s1", pointsCompleted: 18 }));
    useWorkspaceStore.getState().upsertSprint(sprint({ id: "s2", pointsCompleted: 22 }));
    useWorkspaceStore
      .getState()
      .upsertSprint(sprint({ id: "s3", status: "active", pointsCompleted: 999 }));

    const action = registry.get("tool.velocity.compute");
    const r = (await action!.handler({}, ctx())) as Metrics;
    expect(r.count).toBe(2); // active sprint excluded
    expect(r.average).toBe(20); // (18+22)/2
  });

  it("flags a clear upward trend and forecasts a positive next sprint", async () => {
    const action = registry.get("tool.velocity.compute");
    // 10 monotonically rising points → Mann-Kendall is significant at α=0.05.
    const rising = [10, 12, 14, 16, 18, 20, 22, 24, 26, 28];
    const r = (await action!.handler({ velocities: rising }, ctx())) as Metrics;
    expect(r.trend).toBe("up");
    expect(r.trendSignificant).toBe(true);
    expect(r.forecastNext).not.toBeNull();
    expect(r.forecastNext!.yHat).toBeGreaterThan(0);
  });

  it("counts a 0 that was sent as a sprint that finished nothing", async () => {
    const action = registry.get("tool.velocity.compute")!;
    const r = (await action.handler({ velocities: [30, 0, 30, 28] }, ctx())) as Metrics;
    // It said 29.3 beside a rolling average of 19.3, and gave no forecast.
    expect(r).toMatchObject({
      count: 4,
      rollingAverage: 19.3,
      velocity: { average: 19.3, count: 3 },
      forecastNext: { yHat: 19.3 },
    });
  });

  it("reads the trend by the working day when the sprints differ in length", async () => {
    // Ten steady sprints at 3 points a day, the last five a week long.
    const sprints = [30, 31, 29, 30, 31, 15, 16, 14, 15, 14].map((points, i): Sprint => {
      const start = i < 5 ? i * 14 : 70 + (i - 5) * 7;
      const iso = (n: number) =>
        new Date(Date.UTC(2026, 0, 5) + n * 86_400_000).toISOString().slice(0, 10);
      return {
        id: `s${i}`,
        name: `Sprint ${i + 1}`,
        startDate: iso(start),
        endDate: iso(start + (i < 5 ? 11 : 4)),
        pointsPlanned: points,
        pointsCompleted: points,
        status: "completed",
      };
    });
    useWorkspaceStore.setState({ sprints });
    const action = registry.get("tool.velocity.compute")!;
    expect(await action.handler({}, ctx())).toMatchObject({
      trend: "none",
      trendSignificant: false,
      forecastNext: { yHat: 14.3 },
    });
    // The same points without dates: all there is to go by is the points.
    expect(
      await action.handler({ velocities: sprints.map((s) => s.pointsCompleted!) }, ctx())
    ).toMatchObject({ trend: "down" });
  });

  it("scores the consistency at one length when the sprints differ in length", async () => {
    // Four sprints of two weeks, then four of one, at a steady 3 points a day.
    const day = (n: number) =>
      new Date(Date.UTC(2026, 0, 5) + n * 86_400_000).toISOString().slice(0, 10);
    const sprints = [30, 31, 29, 30, 15, 16, 14, 15].map((points, i) => {
      const start = i < 4 ? i * 14 : 56 + (i - 4) * 7;
      return sprint({
        id: `s${i}`,
        startDate: day(start),
        endDate: day(start + (i < 4 ? 11 : 4)),
        pointsCompleted: points,
      });
    });
    const compute = async (rows: Sprint[], ceremonyCadences: CeremonyCadenceDoc[] = []) => {
      useWorkspaceStore.setState({ sprints: rows, ceremonyCadences });
      const metrics = await registry.get("tool.velocity.compute")!.handler({}, ctx());
      useWorkspaceStore.setState({ ceremonyCadences: [] });
      return metrics as Metrics;
    };
    // It said 67 of a team whose forecast is 13.9 to 16.1.
    expect(await compute(sprints)).toMatchObject({
      average: 22.5,
      predictability: 96,
      predictabilityWorkingDays: 5,
    });
    // One length: the points as they are.
    expect(await compute(sprints.slice(0, 4))).toMatchObject({
      predictability: 98,
      predictabilityWorkingDays: null,
    });
    // The team is off all through the one planned next: there is no length there to put them at.
    const off = [84, 85, 86, 87, 88].map(day);
    const next = sprint({ id: "next", status: "planned", startDate: off[0], endDate: off[4] });
    const cadence = { ...DEFAULT_CADENCE, id: CEREMONY_CADENCE_ID, holidays: off };
    expect((await compute([...sprints, next], [cadence])).predictability).toBe(96);
    const explicit = await registry
      .get("tool.velocity.compute")!
      .handler({ velocities: [30, 31, 29, 30, 15, 16, 14, 15] }, ctx());
    expect(explicit).toMatchObject({ predictability: 67, predictabilityWorkingDays: null });
  });
});

describe("tool.velocity.compute: the page's numbers", () => {
  // Stored newest first: the last 3 by end date are b, c, d, not a, d, c.
  const SPRINTS = [
    sprint({ id: "d", endDate: "2026-04-14", pointsPlanned: 30, pointsCompleted: 40 }),
    sprint({ id: "a", endDate: "2026-01-14", pointsPlanned: 30, pointsCompleted: 10 }),
    sprint({ id: "c", endDate: "2026-03-14", pointsPlanned: 30, pointsCompleted: 30 }),
    sprint({ id: "b", endDate: "2026-02-14", pointsPlanned: 30, pointsCompleted: 20 }),
    sprint({ id: "open", status: "active", endDate: "2026-05-14" }),
  ];
  // c: 10 days × (1 + 0.5) = 15 person-days; d: 10 + 8 = 18; b only has the fallback.
  const PLANS = [
    plan("c", [
      { availability: 100, daysOff: 0 },
      { availability: 50, daysOff: 0 },
    ]),
    plan("d", [
      { availability: 100, daysOff: 0 },
      { availability: 100, daysOff: 2 },
    ]),
    plan(null, [{ availability: 100, daysOff: 0 }]),
  ];

  beforeEach(() => {
    useWorkspaceStore.setState({ sprints: SPRINTS, capacityPlans: PLANS });
    rows.clear();
  });

  it("orders by end date, not the order the sprints were stored", async () => {
    const r = (await registry.get("tool.velocity.compute")!.handler({}, ctx())) as Metrics;
    expect(r.velocities).toEqual([10, 20, 30, 40]);
    expect(r.rollingAverage).toBe(30);
    expect(r.velocity).toEqual({ average: 30, count: 3, window: 3, sprintIds: ["b", "c", "d"] });
  });

  it("grades say/do and counts each grade", async () => {
    const r = (await registry.get("tool.velocity.compute")!.handler({}, ctx())) as Metrics;
    expect(r.sayDo?.perSprint.map((s) => [s.sprintId, s.pct, s.grade])).toEqual([
      ["a", 33, "missed"],
      ["b", 67, "missed"],
      ["c", 100, "met"],
      ["d", 133, "over"],
    ]);
    expect(r.sayDo).toMatchObject({ met: 1, close: 0, missed: 2, over: 1, considered: 4 });
    expect(r.sayDo?.metPct).toBe(25);
  });

  it("gives points per person-day from each sprint's own plan only", async () => {
    const r = (await registry.get("tool.velocity.compute")!.handler({}, ctx())) as Metrics;
    expect(r.perPersonDay?.perSprint).toEqual([
      { sprintId: "c", points: 30, personDays: 15, perDay: 2 },
      { sprintId: "d", points: 40, personDays: 18, perDay: 2.22 },
    ]);
    // A ratio of sums: 70 points over 33 person-days.
    expect(r.perPersonDay?.average).toBe(2.12);
    expect(r.perPersonDay?.count).toBe(2);
  });

  it("matches the Velocity page for the same sprints", async () => {
    const r = (await registry.get("tool.velocity.compute")!.handler({}, ctx())) as Metrics;
    const page = velocitySummary(SPRINTS, PLANS);
    expect(r.velocity.average).toBe(page.velocity.average);
    expect(r.velocity.sprintIds).toEqual(page.velocity.sprintIds);
    expect(r.sayDo?.met).toBe(page.sayDo.byGrade.met);
    expect(r.perPersonDay?.average).toBe(page.perPersonDay.average);
    const pageRows = toVelocityRows(SPRINTS, PLANS).filter((row) => row.finished);
    expect(pageRows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
    expect(pageRows.map((row) => row.sayDo?.grade)).toEqual(r.sayDo?.perSprint.map((s) => s.grade));
  });

  it("reads the same numbers over MCP", async () => {
    rows.set("workspace:sprint", SPRINTS);
    rows.set("workspace:capacityPlan", PLANS);
    useWorkspaceStore.setState({ sprints: [], capacityPlans: [] });
    const action = registry.get("tool.velocity.compute")!;
    const mcp = (await action.mcpHandler!({}, ctx("mcp"))) as Metrics;
    useWorkspaceStore.setState({ sprints: SPRINTS, capacityPlans: PLANS });
    const browser = (await action.handler({}, ctx())) as Metrics;
    expect(mcp).toEqual(browser);
  });
});
