/**
 * intent.plan_sprint fills only the room the sprint has left, as the Sprint
 * Planning page's Fill to capacity does: the points already planned come off
 * the capacity, a story of another sprint stays there, and a closed sprint
 * takes no more. Asked to plan Sprint 12 to 40 points with 25 in it, the
 * agent added 39 more. In the tab and over MCP.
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

import { planFill } from "@/app/(tools)/sprint-planning/view";
import { registry } from "@/lib/actions/registry";
import { totalStoryPoints } from "@/lib/sprints/plan";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import "@/lib/actions/intents/plan-sprint";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const sprint = (id: string, name: string, status: Sprint["status"]): Sprint => ({
  id,
  name,
  startDate: "2026-10-19",
  endDate: "2026-10-30",
  pointsPlanned: 0,
  status,
});
const SPRINTS = [
  sprint("s10", "Sprint 10", "completed"),
  sprint("s11", "Sprint 11", "active"),
  sprint("s12", "Sprint 12", "planned"),
  sprint("s13", "Sprint 13", "cancelled"),
];

const story = (id: string, points: number, priorityScore: number, over: Partial<Story> = {}) => ({
  id,
  title: id,
  status: "backlog" as const,
  points,
  priorityScore,
  ...over,
});
const STORIES: Story[] = [
  story("refunds", 8, 9),
  story("apple-pay", 13, 8),
  story("invoices", 5, 7),
  story("reports", 13, 6),
  // 25 points already in Sprint 12, one of them done.
  story("receipts", 12, 5, { sprintId: "s12", status: "done" }),
  story("saved-cards", 13, 4, { sprintId: "s12", status: "todo" }),
];

interface Plan {
  selected: { id: string }[];
  alreadyPlanned: number;
  totalPointsSelected: number;
}

/** plan_sprint over the same workspace, in the tab or on the server. */
const TRANSPORTS = {
  "in the tab": {
    seed: (stories: Story[]) => useWorkspaceStore.setState({ sprints: SPRINTS, stories }),
    run: (params: object) => registry.get("intent.plan_sprint")!.handler(params, ctx()),
    stories: () => useWorkspaceStore.getState().stories,
  },
  "over MCP": {
    seed: (stories: Story[]) => {
      for (const s of SPRINTS) rows.set(`workspace:sprint/${s.id}`, s);
      for (const s of stories) rows.set(`workspace:story/${s.id}`, s);
    },
    run: (params: object) => registry.get("intent.plan_sprint")!.mcpHandler!(params, ctx()),
    stories: () =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith("workspace:story/"))
        .map(([, v]) => v as Story),
  },
};

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ sprints: [], stories: [], backlogItems: [] });
});

describe.each(Object.entries(TRANSPORTS))("intent.plan_sprint %s", (_name, t) => {
  const inSprint = (id: string) => t.stories().filter((s) => s.sprintId === id);

  it("does not round a quarter-point opening up to three tenths", async () => {
    t.seed([
      story("booked", 1.25, 10, { sprintId: "s12", status: "todo" }),
      story("too-large", 0.3, 9),
      story("fits", 0.25, 8),
    ]);
    expect(await t.run({ sprintId: "s12", capacityPoints: 1.5, commit: true })).toMatchObject({
      pointsLeft: 0.25,
      totalPointsSelected: 0.25,
      selected: [{ id: "fits" }],
    });
    expect(totalStoryPoints(inSprint("s12"))).toBe(1.5);
  });

  it("fills the points left, as the page does, and says how many were there", async () => {
    t.seed(STORIES);
    const plan = (await t.run({ sprintId: "s12", capacityPoints: 40, commit: true })) as Plan;
    const page = planFill(
      STORIES.filter((s) => !s.sprintId),
      40 - 25
    );
    expect(plan.selected.map((s) => s.id)).toEqual(page.selected.map((s) => s.id));
    expect(plan).toMatchObject({ alreadyPlanned: 25, totalPointsSelected: 13 });
    expect(totalStoryPoints(inSprint("s12"))).toBe(38);
  });

  it("adds nothing to a sprint that is at its capacity or past it", async () => {
    t.seed(STORIES);
    expect(await t.run({ sprintId: "s12", capacityPoints: 20, commit: true })).toMatchObject({
      selected: [],
      alreadyPlanned: 25,
      totalPointsSelected: 0,
    });
    expect(inSprint("s12")).toHaveLength(2);
  });

  it("leaves a story in the sprint it is in, though its status still says backlog", async () => {
    t.seed([
      story("in-11", 3, 99, { sprintId: "s11" }),
      story("in-12", 3, 98, { sprintId: "s12" }),
    ]);
    expect(await t.run({ sprintId: "s12", capacityPoints: 40, commit: true })).toMatchObject({
      selected: [],
      alreadyPlanned: 3,
    });
    expect(inSprint("s11").map((s) => s.id)).toEqual(["in-11"]);
  });

  it("refuses a closed sprint, a proposal included", async () => {
    t.seed(STORIES);
    await expect(t.run({ sprintId: "s10", capacityPoints: 40, commit: true })).rejects.toThrow(
      "Sprint 10 is completed, so no stories can be planned into it."
    );
    await expect(t.run({ sprintId: "s13", capacityPoints: 40 })).rejects.toThrow(
      "Sprint 13 is cancelled"
    );
    expect(t.stories()).toEqual(STORIES);
  });
});
