/**
 * workspace.sprint.delete does the same over MCP as in the tab: the sprint's
 * unfinished stories go back to the backlog, done ones stay done, and its
 * daily log goes with it. The MCP delete used to remove only the sprint row,
 * so its stories kept a dead sprint's id and showed in no sprint, no backlog
 * and no left-over list. An agent workflow's nodes had the same gap.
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
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverBulkUpsertEntities: vi.fn(async (_u: string, kind: string, all: { id: string }[]) => {
      for (const e of all) rows.set(`${kind}/${e.id}`, e);
    }),
    serverDeleteEntity: vi.fn(async (_u: string, kind: string, id: string) => {
      rows.delete(`${kind}/${id}`);
    }),
  };
});

import { makeContext } from "@/lib/actions/context";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint, Story } from "@/lib/stores/workspace-types";
import { backlogStories } from "@/app/(tools)/sprint-planning/view";
import "@/lib/actions/workspace";

const sprint = (id: string): Sprint => ({
  id,
  name: id,
  startDate: "2026-10-05",
  endDate: "2026-10-16",
  pointsPlanned: 8,
  status: "active",
});
const STORIES: Story[] = [
  { id: "a", title: "Checkout with Fawry", status: "todo", sprintId: "s1", points: 5 },
  {
    id: "b",
    title: "Refund screen",
    status: "in_progress",
    sprintId: "s1",
    startedAt: "2026-10-06T09:00:00.000Z",
  },
  { id: "c", title: "Receipts", status: "done", sprintId: "s1" },
  { id: "d", title: "Never planned", status: "backlog" },
  { id: "e", title: "In the other sprint", status: "todo", sprintId: "s2" },
];
const SERIES = { id: "s1", days: [{ day: 0, remaining: 8 }] };

const place = (all: readonly Story[]) =>
  all.map((s) => [s.id, s.status, s.sprintId, s.startedAt] as const);
const EXPECTED = [
  ["a", "backlog", undefined, undefined],
  ["b", "backlog", undefined, undefined],
  ["c", "done", undefined, undefined],
  ["d", "backlog", undefined, undefined],
  ["e", "todo", "s2", undefined],
];
const del = () => registry.get("workspace.sprint.delete")!;

beforeEach(() => {
  rows.clear();
  for (const s of [sprint("s1"), sprint("s2")]) rows.set(`workspace:sprint/${s.id}`, s);
  for (const s of STORIES) rows.set(`workspace:story/${s.id}`, { ...s });
  rows.set("workspace:sprintSeries/s1", SERIES);
  useWorkspaceStore.setState({
    sprints: [sprint("s1"), sprint("s2")],
    stories: STORIES.map((s) => ({ ...s })),
    sprintSeries: [SERIES],
  });
});

describe("workspace.sprint.delete", () => {
  it("over MCP, sends the unfinished stories back to the backlog and takes the log along", async () => {
    const out = await del().mcpHandler!({ id: "s1" }, makeContext("u", "mcp"));
    expect(out).toEqual({ deleted: true });
    const stories = Array.from(rows.entries())
      .filter(([k]) => k.startsWith("workspace:story/"))
      .map(([, v]) => v as Story);
    expect(place(stories)).toEqual(EXPECTED);
    expect(backlogStories(stories).map((s) => s.id)).toEqual(["a", "b", "d"]);
    // The moves are stamped, as the tab stamps them.
    expect(stories[1].statusHistory).toEqual([
      { status: "backlog", from: "in_progress", at: expect.any(String) },
    ]);
    expect(stories[0].sprintHistory).toEqual([{ from: "s1", at: expect.any(String), points: 5 }]);
    expect(rows.has("workspace:sprint/s1")).toBe(false);
    expect(rows.has("workspace:sprintSeries/s1")).toBe(false);
    expect(rows.has("workspace:sprint/s2")).toBe(true);
  });

  it("does the same in the tab, and says so to the agent", async () => {
    await del().handler({ id: "s1" }, makeContext("u", "agent"));
    const s = useWorkspaceStore.getState();
    expect(place(s.stories)).toEqual(EXPECTED);
    expect(s.sprints.map((x) => x.id)).toEqual(["s2"]);
    expect(s.sprintSeries).toEqual([]);
    expect(del().description).toContain("Its unfinished stories go back to the backlog");
  });
});

describe("workspace.agent_workflow.delete", () => {
  it("takes the workflow's nodes along over MCP, as in the tab", async () => {
    for (const id of ["w1", "w2"]) rows.set(`workspace:agentWorkflow/${id}`, { id });
    for (const [id, workflowId] of [
      ["n1", "w1"],
      ["n2", "w2"],
    ])
      rows.set(`workspace:agentNode/${id}`, { id, workflowId });
    const action = registry.get("workspace.agent_workflow.delete")!;
    await action.mcpHandler!({ id: "w1" }, makeContext("u", "mcp"));
    const left = Array.from(rows.keys()).filter((k) => k.startsWith("workspace:agent"));
    expect(left).toEqual(["workspace:agentWorkflow/w2", "workspace:agentNode/n2"]);
  });
});
