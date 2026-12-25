/**
 * An agent's first change to a sprint's capacity keeps the team. The general
 * plan stands in for a sprint without one, so "add Sara to Sprint 12" and
 * "focus factor 70% for Sprint 12" start the sprint's own plan from its people
 * and settings. It started empty: Sprint 12 was left with only Sara, or with
 * nobody. In the tab and over MCP.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

// The MCP path talks to the server store: an in-memory row per kind + id.
const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async (_u: string, kind: string, id: string) => {
      return rows.get(`${kind}/${id}`) ?? null;
    }),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CapacityMember, CapacityPlan, Sprint } from "@/lib/stores/workspace-types";
import "@/lib/actions/tools/capacity-planner";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const GENERAL_ID = "capacity-planner:current";
const S12_ID = "capacity-planner:sprint:s12";

// Two working weeks up to the next Monday: 10 working days.
const S12: Sprint = {
  id: "s12",
  name: "Sprint 12",
  startDate: "2026-10-19",
  endDate: "2026-11-02",
  pointsPlanned: 0,
  status: "planned",
};

const member = (id: string, over: Partial<CapacityMember> = {}): CapacityMember => ({
  id,
  name: id,
  role: "dev",
  availability: 100,
  daysOff: 0,
  ...over,
});
const TEAM = [member("Ali"), member("Bea", { availability: 50 }), member("Cy", { daysOff: 2 })];
const GENERAL: CapacityPlan = {
  id: GENERAL_ID,
  members: TEAM,
  config: {
    sprintDays: 15,
    ceremonyOverhead: 10,
    focusFactor: 0.75,
    hoursPerDay: 7,
    pointsCommitted: "30",
  },
};

const TRANSPORTS = {
  "in the tab": {
    seed: (plans: CapacityPlan[]) =>
      useWorkspaceStore.setState({ sprints: [S12], capacityPlans: plans }),
    run: (id: string, params: object) =>
      registry.get(`tool.capacity_planner.${id}`)!.handler(params, ctx()),
    plan: (id: string) =>
      (useWorkspaceStore.getState().capacityPlans ?? []).find((p) => p.id === id),
  },
  "over MCP": {
    seed: (plans: CapacityPlan[]) => {
      rows.set("workspace:sprint/s12", S12);
      for (const p of plans) rows.set(`workspace:capacityPlan/${p.id}`, p);
    },
    run: (id: string, params: object) =>
      registry.get(`tool.capacity_planner.${id}`)!.mcpHandler!(params, ctx()),
    plan: (id: string) => rows.get(`workspace:capacityPlan/${id}`) as CapacityPlan | undefined,
  },
};

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ sprints: [], capacityPlans: [], ceremonyCadences: [] });
});

describe.each(Object.entries(TRANSPORTS))("a sprint's first capacity change %s", (_name, t) => {
  it("adds a person to the team that was counted, and says where the plan came from", async () => {
    t.seed([GENERAL]);
    const added = await t.run("add_member", { name: "Sara", sprintId: "s12" });
    expect(added).toMatchObject({ added: true, planId: S12_ID, startedFrom: "general" });
    const plan = t.plan(S12_ID)!;
    expect(plan.sprintId).toBe("s12");
    // Availability and days off as they were, so before and after compare.
    expect(plan.members.slice(0, 3)).toEqual(TEAM);
    expect(plan.members.map((m) => m.name)).toEqual(["Ali", "Bea", "Cy", "Sara"]);
    // The settings too; the length is the sprint's own, not the general plan's 15.
    expect(plan.config).toEqual({ ...GENERAL.config, sprintDays: 10 });
    // The general plan is untouched, and the next change edits the sprint's.
    expect(t.plan(GENERAL_ID)).toEqual(GENERAL);
    expect(await t.run("add_member", { name: "Dee", sprintId: "s12" })).not.toHaveProperty(
      "startedFrom"
    );
    expect(t.plan(S12_ID)!.members).toHaveLength(5);
  });

  it("changes one setting and keeps everybody", async () => {
    t.seed([GENERAL]);
    expect(await t.run("set_config", { focusFactor: 0.7, sprintId: "s12" })).toMatchObject({
      updated: true,
      startedFrom: "general",
    });
    expect(t.plan(S12_ID)).toMatchObject({
      members: TEAM,
      config: { ...GENERAL.config, focusFactor: 0.7, sprintDays: 10 },
    });
    expect(await t.run("list_state", { sprintId: "s12" })).toMatchObject({
      perSprint: true,
      memberCount: 3,
    });
  });

  it("leaves example people and blank rows behind", async () => {
    t.seed([
      { ...GENERAL, members: [...TEAM, member("example-1"), member("m0", { name: "", role: "" })] },
    ]);
    await t.run("set_config", { sprintDays: 8, sprintId: "s12" });
    expect(t.plan(S12_ID)!.members).toEqual(TEAM);
    expect(t.plan(S12_ID)!.config.sprintDays).toBe(8);
  });

  it("starts empty when the general plan is only the example team, or there is none", async () => {
    t.seed([{ ...GENERAL, members: [member("example-1")] }]);
    expect(await t.run("add_member", { name: "Sara", sprintId: "s12" })).not.toHaveProperty(
      "startedFrom"
    );
    expect(t.plan(S12_ID)!.members.map((m) => m.name)).toEqual(["Sara"]);
    expect(t.plan(S12_ID)!.config).toMatchObject({ focusFactor: 0.8, pointsCommitted: "" });
  });
});
