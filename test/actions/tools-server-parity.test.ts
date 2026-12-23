/**
 * The MCP side of the actions that quote a capacity forecast or a P85 reads
 * the same rows as the browser side, the team's settings included: the
 * forecast compares with the sprints behind the velocity, else with the
 * team's usual sprint from the cadence, and cycle time reads the days set
 * on the Team Dashboard.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, row: { id: string }) => {
      rows.set(`${kind}/${row.id}`, row);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { addDays } from "@/lib/flow";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import { capacityPlanIdFor } from "@/lib/sprints/capacity";
import { todayIso } from "@/lib/sprints/series";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  CEREMONY_CADENCE_ID,
  HEALTH_DASHBOARD_ID,
  KANBAN_BOARD_ID,
  WORKFLOW_DEFINITION_ID,
  type CapacityPlan,
  type CeremonyCadenceDoc,
  type HealthDashboardConfig,
  type KanbanBoard,
  type KanbanCard,
  type Sprint,
  type Story,
  type WorkflowDefinition,
} from "@/lib/stores/workspace-types";
import "@/lib/actions/tools/capacity-planner";
import "@/lib/actions/tools/cycle-time";
import "@/lib/actions/tools/kanban";

const TODAY = todayIso();
const day = (n: number) => addDays(TODAY, -n) as string;
const at = (n: number) => new Date(`${day(n)}T12:00:00`).toISOString();

interface World {
  stories: Story[];
  sprints: Sprint[];
  kanbanBoards: KanbanBoard[];
  capacityPlans: CapacityPlan[];
  ceremonyCadences: CeremonyCadenceDoc[];
  healthDashboards: HealthDashboardConfig[];
  workflowDefinitions: WorkflowDefinition[];
}
/** Each workspace list's kind on the server, as the browser sync names it. */
const KINDS: Record<keyof World, string> = {
  stories: "workspace:story",
  sprints: "workspace:sprint",
  kanbanBoards: "workspace:kanbanBoard",
  capacityPlans: "workspace:capacityPlan",
  ceremonyCadences: "workspace:ceremonyCadence",
  healthDashboards: "workspace:healthDashboard",
  workflowDefinitions: "workspace:workflowDefinition",
};
const EMPTY: World = {
  stories: [],
  sprints: [],
  kanbanBoards: [],
  capacityPlans: [],
  ceremonyCadences: [],
  healthDashboards: [],
  workflowDefinitions: [],
};

/** The same workspace in the browser's store and on the server. */
const seed = (world: Partial<World>) => {
  const all = { ...EMPTY, ...world };
  useWorkspaceStore.setState(all);
  rows.clear();
  for (const key of Object.keys(KINDS) as (keyof World)[])
    for (const row of all[key]) rows.set(`${KINDS[key]}/${row.id}`, row);
};

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
/** The action's answer on the MCP side, once both sides give the same one. */
const both = async (id: string, input: Record<string, unknown> = {}) => {
  const action = registry.get(id)!;
  const params = action.paramsSchema.parse(input);
  const server = await action.mcpHandler!(params, ctx);
  expect(server).toEqual(await action.handler(params, ctx));
  return server;
};

beforeEach(() => seed({}));

describe("the capacity forecast", () => {
  const sprint = (id: string, ago: number): Sprint => ({
    id,
    name: id,
    startDate: day(ago + 11),
    endDate: day(ago),
    pointsPlanned: 30,
    pointsCompleted: 30,
    status: "completed",
  });
  const plan = (sprintId: string, sprintDays: number, people = 2): CapacityPlan => ({
    id: capacityPlanIdFor(sprintId),
    sprintId,
    members: Array.from({ length: people }, (_, i) => ({
      id: `m${i}`,
      name: `Person ${i}`,
      role: "Developer",
      availability: 80,
      daysOff: 0,
    })),
    config: {
      sprintDays,
      ceremonyOverhead: 15,
      focusFactor: 0.8,
      hoursPerDay: 8,
      pointsCommitted: "",
    },
  });
  const id = "tool.capacity_planner.list_state";

  it("keeps the velocity for a team always at 80%, on both sides", async () => {
    seed({ sprints: [sprint("s1", 3)], capacityPlans: [plan("s2", 10)] });
    expect(await both(id, { sprintId: "s2" })).toMatchObject({
      normalFrom: "usual_sprint",
      capacityRatio: 1,
      suggestedPoints: 30,
    });
  });

  it("goes by the finished sprints' dates for a one-week team without a cadence", async () => {
    const week = (id: string, from: string, to: string, status: Sprint["status"]): Sprint => ({
      ...sprint(id, 3),
      startDate: from,
      endDate: to,
      status,
    });
    seed({
      sprints: [
        week("s1", "2026-10-05", "2026-10-12", "completed"),
        week("s2", "2026-10-12", "2026-10-19", "planned"),
      ],
      capacityPlans: [plan("s2", 5)],
    });
    expect(await both(id, { sprintId: "s2" })).toMatchObject({
      personDays: 8,
      normalPersonDays: 8,
      capacityRatio: 1,
      suggestedPoints: 30,
    });
  });

  it("reads the cadence's sprint length when the finished sprints have no real dates", async () => {
    seed({
      sprints: [{ ...sprint("s1", 3), startDate: "2020-01-01", endDate: "2020-01-02" }],
      capacityPlans: [plan("s2", 10)],
      ceremonyCadences: [{ ...DEFAULT_CADENCE, id: CEREMONY_CADENCE_ID, sprintLengthDays: 28 }],
    });
    // Ten days of a team whose sprint is usually twenty.
    expect(await both(id, { sprintId: "s2" })).toMatchObject({
      capacityRatio: 0.5,
      suggestedPoints: 15,
    });
  });

  it("starts a new plan at the sprint's length, not at ten days", async () => {
    const add = registry.get("tool.capacity_planner.add_member")!;
    const set = registry.get("tool.capacity_planner.set_config")!;
    const dated = (id: string, from: string, to: string): Sprint => ({
      ...sprint(id, 3),
      startDate: from,
      endDate: to,
      status: id === "s2" ? "planned" : "completed",
    });
    const weekly = { ...DEFAULT_CADENCE, id: CEREMONY_CADENCE_ID, sprintLengthDays: 7 };
    const oneWeek = [
      dated("s1", "2026-10-05", "2026-10-12"),
      dated("s2", "2026-10-12", "2026-10-19"),
    ];
    const threeWeeks = [
      dated("s1", "2026-09-07", "2026-09-28"),
      dated("s2", "2026-09-28", "2026-10-19"),
    ];
    const cases = [
      { world: { sprints: threeWeeks }, sprintId: "s2", days: 15 },
      { world: { sprints: oneWeek }, sprintId: "s2", days: 5 },
      { world: { sprints: oneWeek, ceremonyCadences: [weekly] }, sprintId: undefined, days: 5 },
      { world: { sprints: oneWeek, capacityPlans: [plan("s1", 5, 1)] }, sprintId: "s2", days: 5 },
    ];
    for (const { world, sprintId, days } of cases) {
      const planId = capacityPlanIdFor(sprintId);
      const onServer = () => rows.get(`workspace:capacityPlan/${planId}`);
      const inBrowser = () =>
        useWorkspaceStore.getState().capacityPlans?.find((p) => p.id === planId);
      const input = { name: "Dana", availability: 80, sprintId };
      seed(world);
      await add.handler(input, ctx);
      await add.mcpHandler!(input, ctx);
      for (const made of [inBrowser(), onServer()])
        expect(made).toMatchObject({ config: { sprintDays: days }, members: [{ name: "Dana" }] });
      // The browser's row on both sides: the two made their own member ids.
      rows.set(`workspace:capacityPlan/${planId}`, inBrowser());
      expect(await both(id, { sprintId })).toMatchObject({
        countedDays: days,
        capacityRatio: 1,
        suggestedPoints: 30,
      });
      // set_config makes one too, and what it is given wins.
      seed(world);
      await set.handler({ focusFactor: 0.7, sprintId }, ctx);
      await set.mcpHandler!({ sprintDays: 3, sprintId }, ctx);
      expect(inBrowser()).toMatchObject({ config: { sprintDays: days, focusFactor: 0.7 } });
      expect(onServer()).toMatchObject({ config: { sprintDays: 3, focusFactor: 0.8 } });
    }
  });

  it("reads the finished sprints' own plans", async () => {
    seed({
      sprints: [sprint("s1", 3)],
      capacityPlans: [plan("s1", 10, 4), plan("s2", 10)],
    });
    expect(await both(id, { sprintId: "s2" })).toMatchObject({
      normalFrom: "past_sprints",
      capacityRatio: 0.5,
      suggestedPoints: 15,
    });
  });
});

describe("cycle time's window", () => {
  const story = (id: string, took: number, ago: number): Story => ({
    id,
    title: id,
    status: "done",
    startedAt: at(ago + took - 1),
    doneAt: at(ago),
    statusHistory: [
      { status: "in_progress", from: "todo", at: at(ago + took - 1) },
      { status: "done", from: "in_progress", at: at(ago) },
    ],
  });
  const card = (id: string, took: number, ago: number): KanbanCard => ({
    id,
    title: id,
    column: "done",
    class: "standard",
    createdAt: at(ago + took),
    startedAt: at(ago + took - 1),
    completedAt: at(ago),
  });
  const FAST = [1, 2, 3, 4, 5];
  const world: Partial<World> = {
    stories: [
      ...FAST.map((n) => story(`q${n}`, n, 10)),
      ...FAST.map((n) => story(`s${n}`, 20 + n, 120)),
    ],
    kanbanBoards: [
      {
        id: KANBAN_BOARD_ID,
        cards: [
          ...FAST.map((n) => card(`c${n}`, n + 1, 10)),
          ...FAST.map((n) => card(`d${n}`, 30 + n, 120)),
        ],
        wipLimits: { backlog: 0, ready: 0, in_progress: 0, review: 0, done: 0 },
      },
    ],
    workflowDefinitions: [{ id: WORKFLOW_DEFINITION_ID, board: "flow" }],
  };
  const wider = [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 200 }];

  it("is 90 days until the team changes it on the Team Dashboard", async () => {
    seed(world);
    expect(await both("tool.cycle_time.list_state")).toMatchObject({
      count: 10,
      earlier: 10,
      p85: 5,
      range: { from: day(89), to: TODAY },
    });
    expect(await both("tool.cycle_time.by_stage")).toMatchObject({ count: 5 });
    expect(await both("tool.kanban.list_state")).toMatchObject({
      p85CycleTimeDays: 6,
      cycleTimeSample: 5,
      cycleTimeWindowDays: 90,
    });
    expect(await both("tool.kanban.get_workflow")).toMatchObject({
      sleFromHistory: { days: 6, pct: 85, sample: 5 },
    });
  });

  it("keeps the example board's figures under a shorter window", async () => {
    const cards = FAST.map((n) => ({ ...card(`example-c${n}`, n + 1, 10) }));
    const shorter = [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 3 }];
    const [example] = world.kanbanBoards!;
    seed({ kanbanBoards: [{ ...example, cards }], healthDashboards: shorter });
    expect(await both("tool.kanban.list_state")).toMatchObject({
      p85CycleTimeDays: 6,
      cycleTimeWindowDays: 90,
    });
    seed({
      kanbanBoards: [{ ...example, cards: [...cards, card("mine", 2, 1)] }],
      healthDashboards: shorter,
    });
    expect(await both("tool.kanban.list_state")).toMatchObject({
      cycleTimeSample: 1,
      cycleTimeWindowDays: 3,
    });
  });

  it("then follows it", async () => {
    seed({ ...world, healthDashboards: wider });
    expect(await both("tool.cycle_time.list_state")).toMatchObject({ count: 20, earlier: 0 });
    expect(await both("tool.cycle_time.by_stage")).toMatchObject({ count: 10 });
    expect(await both("tool.kanban.list_state")).toMatchObject({
      p85CycleTimeDays: 34,
      cycleTimeSample: 10,
      cycleTimeWindowDays: 200,
    });
    expect(await both("tool.kanban.get_workflow")).toMatchObject({
      sleFromHistory: { days: 34, pct: 85, sample: 10 },
    });
    // Days asked for still win.
    expect(await both("tool.cycle_time.list_state", { sinceDays: 30 })).toMatchObject({
      count: 10,
    });
  });
});
