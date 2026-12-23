/**
 * "Fill to capacity" pulls in the backlog in its order, refined or not
 * (audit V3 T007). It doesn't skip a story that isn't refined, but it now
 * says which of the stories it added aren't, for a team that checks
 * readiness: the page in its toast, the agent's plan_sprint in
 * `notRefined`, so a plan is never committed without knowing.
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
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import { notRefinedText, planFill } from "@/app/(tools)/sprint-planning/view";
import "@/lib/actions/intents/plan-sprint";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });

const READY = { checked: ["a"], ready: true, updatedAt: "2026-10-01T00:00:00.000Z" };
const NOT_READY = { checked: [], ready: false, updatedAt: "2026-10-01T00:00:00.000Z" };

const story = (id: string, priorityScore: number, over: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  status: "backlog",
  points: 3,
  priorityScore,
  ...over,
});

const SPRINT: Sprint = {
  id: "s9",
  name: "Sprint 9",
  startDate: "2026-10-19",
  endDate: "2026-10-30",
  pointsPlanned: 0,
  status: "planned",
};

// a is refined, b was checked and isn't ready, c was never refined.
const STORIES: Story[] = [
  story("a", 9, { readiness: READY }),
  story("b", 8, { readiness: NOT_READY }),
  story("c", 7),
];

describe("notRefinedText", () => {
  it("names the added stories that aren't refined, for a team that checks readiness", () => {
    const fill = planFill(STORIES, 9);
    expect(fill.selected.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(notRefinedText(fill.selected, true)).toBe("Not refined yet: “Story b” and “Story c”.");
  });

  it("says nothing when every added story is ready, or the team doesn't check readiness", () => {
    expect(notRefinedText([STORIES[0]], true)).toBeUndefined();
    expect(notRefinedText(STORIES, false)).toBeUndefined();
  });
});

describe("intent.plan_sprint", () => {
  beforeEach(() => {
    rows.clear();
    useWorkspaceStore.setState({
      sprints: [SPRINT],
      stories: STORIES.map((s) => ({ ...s })),
      backlogItems: [],
    });
  });

  it("lists the picked stories that aren't refined, as the page's toast names them", async () => {
    const out = (await registry
      .get("intent.plan_sprint")!
      .handler({ sprintId: "s9", capacityPoints: 9 }, ctx())) as {
      selected: { id: string }[];
      notRefined: { id: string; title: string }[];
    };
    expect(out.selected.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(out.notRefined).toEqual([
      { id: "b", title: "Story b" },
      { id: "c", title: "Story c" },
    ]);
  });

  it("lists none for a team that doesn't check readiness", async () => {
    useWorkspaceStore.setState({
      stories: STORIES.map((s) => ({ ...s, readiness: undefined })),
    });
    const out = (await registry
      .get("intent.plan_sprint")!
      .handler({ sprintId: "s9", capacityPoints: 9 }, ctx())) as { notRefined: unknown[] };
    expect(out.notRefined).toEqual([]);
  });

  it("does the same on the server", async () => {
    rows.set("workspace:sprint/s9", SPRINT);
    for (const s of STORIES) rows.set(`workspace:story/${s.id}`, { ...s });
    const out = (await registry.get("intent.plan_sprint")!.mcpHandler!(
      { sprintId: "s9", capacityPoints: 6 },
      ctx()
    )) as { selected: { id: string }[]; notRefined: { id: string; title: string }[] };
    expect(out.selected.map((s) => s.id)).toEqual(["a", "b"]);
    expect(out.notRefined).toEqual([{ id: "b", title: "Story b" }]);
  });
});
