/**
 * workspace.sprint.delete does the same over MCP as in the tab: the sprint's
 * unfinished stories go back to the backlog, done ones stay done, and its
 * daily log goes with it. The MCP delete used to remove only the sprint row,
 * so its stories kept a dead sprint's id and showed in no sprint, no backlog
 * and no left-over list. An agent workflow's nodes, the links to a node,
 * what a team member owned, a polarity's poles and what is on a whiteboard
 * had the same gap.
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
    serverDeleteContents: vi.fn(
      async (_u: string, kinds: readonly string[], field: string, value: string) => {
        for (const [k, v] of Array.from(rows.entries())) {
          if (!kinds.some((kind) => k.startsWith(`${kind}/`))) continue;
          if ((v as Record<string, unknown>)[field] === value) rows.delete(k);
        }
      }
    ),
  };
});

import { makeContext } from "@/lib/actions/context";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AgentNode, Impediment, Okr, Sprint, Story } from "@/lib/stores/workspace-types";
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

describe("workspace.agent_node.delete", () => {
  it("takes the links to the node along over MCP, as in the tab", async () => {
    const nodes = [
      { id: "n1", workflowId: "w1", next: ["n2", "n3"] },
      { id: "n2", workflowId: "w1", next: ["n3"] },
      { id: "n3", workflowId: "w1" },
    ];
    for (const n of nodes) rows.set(`workspace:agentNode/${n.id}`, n);
    useWorkspaceStore.setState({ agentNodes: nodes as unknown as AgentNode[] });
    const action = registry.get("workspace.agent_node.delete")!;
    await action.mcpHandler!({ id: "n2" }, makeContext("u", "mcp"));
    await action.handler({ id: "n2" }, makeContext("u", "agent"));
    const left = Array.from(rows.entries())
      .filter(([k]) => k.startsWith("workspace:agentNode/"))
      .map(([, v]) => v);
    expect(left).toEqual([{ ...nodes[0], next: ["n3"] }, nodes[2]]);
    expect(left).toEqual(useWorkspaceStore.getState().agentNodes);
  });
});

describe("workspace.team_member.delete", () => {
  it("clears the member from what they owned over MCP, as in the tab", async () => {
    const story = { id: "own", title: "Search", status: "todo", owner: "m1" } as Story;
    const other = { ...story, id: "other", owner: "Mona" };
    const okr = { id: "o1", objective: "Grow", owner: "m1" } as unknown as Okr;
    const blocker = { id: "i1", title: "No access", owner: "m1" } as unknown as Impediment;
    rows.set("workspace:teamMember/m1", { id: "m1", name: "Mona" });
    rows.set("workspace:story/own", story);
    rows.set("workspace:story/other", other);
    rows.set("workspace:okr/o1", okr);
    rows.set("workspace:impediment/i1", blocker);
    useWorkspaceStore.setState({ stories: [story, other], okrs: [okr], impediments: [blocker] });
    const action = registry.get("workspace.team_member.delete")!;
    await action.mcpHandler!({ id: "m1" }, makeContext("u", "mcp"));
    await action.handler({ id: "m1" }, makeContext("u", "agent"));
    const owner = (key: string) => (rows.get(`workspace:${key}`) as { owner?: string }).owner;
    expect(rows.has("workspace:teamMember/m1")).toBe(false);
    expect([owner("story/own"), owner("okr/o1"), owner("impediment/i1")]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // An owner typed by name isn't this member's id: it stays, there and here.
    expect(owner("story/other")).toBe("Mona");
    expect(useWorkspaceStore.getState().stories.map((s) => s.owner)).toEqual([undefined, "Mona"]);
  });
});

describe("workspace.polarity.delete", () => {
  it("takes the polarity's poles along over MCP, as in the tab", async () => {
    for (const id of ["p1", "p2"]) {
      rows.set(`workspace:polarity/${id}`, { id });
      rows.set(`workspace:polarityPole/${id}-left`, { id: `${id}-left`, polarityId: id });
    }
    const action = registry.get("workspace.polarity.delete")!;
    await action.mcpHandler!({ id: "p1" }, makeContext("u", "mcp"));
    const left = Array.from(rows.keys()).filter((k) => k.startsWith("workspace:polarity"));
    expect(left).toEqual(["workspace:polarity/p2", "workspace:polarityPole/p2-left"]);
  });
});

describe("workspace.whiteboard.delete", () => {
  it("takes what is on the board along over MCP, as in the tab", async () => {
    const parts = [
      "whiteboardObject",
      "whiteboardCommentThread",
      "whiteboardGroup",
      "whiteboardActivity",
    ];
    for (const id of ["b1", "b2"]) {
      rows.set(`workspace:whiteboard/${id}`, { id });
      for (const kind of parts)
        rows.set(`workspace:${kind}/${id}-${kind}`, { id: `${id}-${kind}`, boardId: id });
    }
    const action = registry.get("workspace.whiteboard.delete")!;
    await action.mcpHandler!({ id: "b1" }, makeContext("u", "mcp"));
    const left = Array.from(rows.keys()).filter((k) => k.startsWith("workspace:whiteboard"));
    expect(left).toEqual([
      "workspace:whiteboard/b2",
      ...parts.map((kind) => `workspace:${kind}/b2-${kind}`),
    ]);
  });
});
