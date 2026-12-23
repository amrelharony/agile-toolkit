/**
 * tool.refinement.* action coverage (refinement with several teams).
 *
 *   1. registration: list_sessions reads; start_session, set_story_team and
 *      end_session write without a confirmation, each with an MCP handler,
 *      none kept from visitors (it's the visitor's own data)
 *   2. list_sessions: the open session per team over the stories still to
 *      refine, what needs several teams, what isn't decided, the questions
 *      and what is still on the Dependency Map; the earlier sessions;
 *      picks for a story that's gone and a second open session read as
 *      the page reads them
 *   3. start_session: one open at a time, two to eight teams once each
 *   4. set_story_team: the session's own spelling, every refusal named
 *   5. end_session
 *   6. the MCP path reads and writes the user's rows
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async () => null),
    serverListEntities: vi.fn(async () => []),
    serverUpsertEntity: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  MULTI_TEAM_REFINEMENT_KIND,
  MULTI_TEAM_REFINEMENT_MAX,
  type MultiTeamRefinement,
  type Story,
} from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/refinement";

const ctx = () => ({
  userId: "test-user",
  source: "agent" as const,
  squadProfileIds: [] as string[],
});
const ws = () => useWorkspaceStore.getState();
const run = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.handler(params, ctx())) as T;
const runMcp = async <T>(id: string, params: Record<string, unknown> = {}) =>
  (await registry.get(id)!.mcpHandler!(params, ctx())) as T;

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-21T09:00:00.000Z";

const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: `Story ${id}`,
  status: "backlog",
  ...over,
});

function session(over: Partial<MultiTeamRefinement> = {}): MultiTeamRefinement {
  return {
    id: "mtref_open",
    title: "Joint refinement",
    date: "2026-11-20",
    teams: ["Payments", "Platform"],
    picks: [],
    status: "open",
    createdAt: AT,
    updatedAt: AT,
    ...over,
  };
}

const stored = (id: string) => (ws().multiTeamRefinements ?? []).find((s) => s.id === id);

beforeEach(() => {
  useWorkspaceStore.setState({
    multiTeamRefinements: [],
    stories: [],
    dependencyMaps: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.refinement: registration", () => {
  it("reads with list_sessions and writes with start_session, set_story_team and end_session", () => {
    expect(registry.get("tool.refinement.list_sessions")?.category).toBe("read");
    for (const name of ["start_session", "set_story_team", "end_session"]) {
      const action = registry.get(`tool.refinement.${name}`);
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
    }
    for (const name of ["list_sessions", "start_session", "set_story_team", "end_session"]) {
      const action = registry.get(`tool.refinement.${name}`);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).not.toBe(false);
    }
  });
});

describe("tool.refinement.list_sessions", () => {
  it("is empty with no session", async () => {
    expect(await run("tool.refinement.list_sessions")).toEqual({ open: null, closed: [] });
  });

  it("summarises the open session over the stories still to refine, and lists the earlier ones", async () => {
    useWorkspaceStore.setState({
      stories: [
        story("a", { points: 3, readiness: { checked: [], ready: true, updatedAt: AT } }),
        story("b"),
        story("c"),
        story("done", { status: "done" }),
        story("example-refinement-1"),
      ],
      dependencyMaps: [
        { id: "dependency-map:current", nodes: [{ id: "node_1", label: "Story a" }], edges: [] },
      ],
      multiTeamRefinements: [
        session({
          picks: [
            {
              storyId: "a",
              team: "payments",
              also: ["Platform"],
              question: "Who runs the tests?",
              questionFor: "Platform",
              sentTo: [{ route: "dependency", targetId: "node_1", at: AT }],
            },
            {
              storyId: "b",
              team: "Platform",
              also: ["Payments"],
              sentTo: [{ route: "dependency", targetId: "deleted", at: AT }],
            },
            { storyId: "gone", team: "Payments" },
          ],
        }),
        session({
          id: "mtref_old",
          title: "Last quarter",
          status: "closed",
          closedAt: LATER,
          picks: [{ storyId: "done", team: "Payments" }],
        }),
      ],
    });
    const out = await run<{
      open: Record<string, unknown> & { byTeam: unknown[] };
      closed: unknown[];
    }>("tool.refinement.list_sessions");
    expect(out.open).toEqual({
      id: "mtref_open",
      title: "Joint refinement",
      date: "2026-11-20",
      teams: ["Payments", "Platform"],
      byTeam: [
        { team: "Payments", storyIds: ["a"], ready: 1, unsized: 0 },
        { team: "Platform", storyIds: ["b"], ready: 0, unsized: 1 },
      ],
      multiTeam: ["a", "b"],
      undecided: ["c"],
      questions: [{ storyId: "a", question: "Who runs the tests?", for: "Platform" }],
      // The other dependency was deleted on the map: it can be sent again.
      sent: ["a"],
    });
    expect(out.closed).toEqual([
      {
        id: "mtref_old",
        title: "Last quarter",
        date: "2026-11-20",
        teams: ["Payments", "Platform"],
        picks: 1,
      },
    ]);
  });

  it("keeps only the newest open session open, as the page does", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_a", createdAt: AT }),
        session({ id: "mtref_b", createdAt: LATER }),
      ],
    });
    const out = await run<{ open: { id: string }; closed: { id: string }[] }>(
      "tool.refinement.list_sessions"
    );
    expect(out.open.id).toBe("mtref_b");
    expect(out.closed.map((s) => s.id)).toEqual(["mtref_a"]);
  });
});

describe("tool.refinement.start_session", () => {
  it("opens a session for two to eight teams, titled for today by default", async () => {
    const out = await run<{ created: boolean; sessionId: string; title: string; teams: string[] }>(
      "tool.refinement.start_session",
      { teams: [" Payments ", "Platform"] }
    );
    expect(out.created).toBe(true);
    expect(out.sessionId).toMatch(/^mtref_/);
    expect(out.title).toMatch(/^Refinement \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(out.teams).toEqual(["Payments", "Platform"]);
    expect(stored(out.sessionId)).toMatchObject({ status: "open", picks: [] });
  });

  it("refuses a second open session, too few teams and a team twice", async () => {
    expect(await run("tool.refinement.start_session", { teams: ["Payments", "payments"] })).toEqual(
      { created: false, reason: "duplicate_team" }
    );
    expect(await run("tool.refinement.start_session", { teams: ["Payments"] })).toEqual({
      created: false,
      reason: "too_few_teams",
    });
    useWorkspaceStore.setState({ multiTeamRefinements: [session()] });
    expect(
      await run("tool.refinement.start_session", { teams: ["A", "B"], title: "Another" })
    ).toEqual({ created: false, reason: "session_open", sessionId: "mtref_open" });
    expect(ws().multiTeamRefinements).toHaveLength(1);
  });
});

describe("tool.refinement.set_story_team", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({
      stories: [story("a"), story("b", { status: "done" })],
      multiTeamRefinements: [session()],
    });
  });

  it("sets a story's likely team, what else it needs and a question, in the session's spelling", async () => {
    const out = await run("tool.refinement.set_story_team", {
      storyId: "a",
      team: "PAYMENTS",
      also: ["platform"],
      question: "Who runs the tests?",
      questionFor: "platform",
    });
    expect(out).toEqual({
      set: true,
      storyId: "a",
      team: "Payments",
      also: ["Platform"],
      question: "Who runs the tests?",
      questionFor: "Platform",
    });
    expect(stored("mtref_open")?.picks).toEqual([
      {
        storyId: "a",
        team: "Payments",
        also: ["Platform"],
        question: "Who runs the tests?",
        questionFor: "Platform",
      },
    ]);
    expect(stored("mtref_open")?.updatedAt).not.toBe(AT);
    // Null is "not decided"; what's left out stays.
    expect(await run("tool.refinement.set_story_team", { storyId: "a", team: null })).toMatchObject(
      {
        set: true,
        team: null,
        also: ["Platform"],
      }
    );
  });

  it("names every refusal", async () => {
    expect(
      await run("tool.refinement.set_story_team", {
        storyId: "example-refinement-1",
        team: "Payments",
      })
    ).toEqual({ set: false, reason: "example" });
    expect(await run("tool.refinement.set_story_team", { storyId: "b", team: "Payments" })).toEqual(
      { set: false, reason: "unknown_story" }
    );
    expect(
      await run("tool.refinement.set_story_team", { storyId: "nope", team: "Payments" })
    ).toEqual({ set: false, reason: "unknown_story" });
    expect(
      await run("tool.refinement.set_story_team", { storyId: "a", team: "Marketing" })
    ).toEqual({ set: false, reason: "unknown_team" });
    expect(
      await run("tool.refinement.set_story_team", {
        storyId: "a",
        team: "Payments",
        also: ["Data"],
      })
    ).toEqual({ set: false, reason: "unknown_team" });
    useWorkspaceStore.setState({
      stories: [
        story("a"),
        ...Array.from({ length: MULTI_TEAM_REFINEMENT_MAX.picks }, (_, i) => story(`x${i}`)),
      ],
      multiTeamRefinements: [
        session({
          picks: Array.from({ length: MULTI_TEAM_REFINEMENT_MAX.picks }, (_, i) => ({
            storyId: `x${i}`,
            team: "Payments",
          })),
        }),
      ],
    });
    expect(await run("tool.refinement.set_story_team", { storyId: "a", team: "Payments" })).toEqual(
      { set: false, reason: "full" }
    );
    useWorkspaceStore.setState({ multiTeamRefinements: [] });
    expect(await run("tool.refinement.set_story_team", { storyId: "a", team: "Payments" })).toEqual(
      { set: false, reason: "no_session" }
    );
  });

  it("names the story and its teams on the confirm card, in the team panel's words", async () => {
    const action = registry.get("tool.refinement.set_story_team")!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      stories: [story("a", { title: "Checkout redesign" }), story("b", { status: "done" })],
      multiTeamRefinements: [
        session({
          teams: ["Payments", "Platform", "Search"],
          picks: [{ storyId: "a", team: "Payments", also: ["Search"], question: "Who owns it?" }],
        }),
      ],
    });
    // The session's spelling, never the story's id.
    expect(
      await detail({ storyId: "a", team: "platform", also: ["PAYMENTS", "search", "Platform"] })
    ).toBe("Story: “Checkout redesign” · Likely team: Platform · Also needs: Payments, Search");
    expect(
      await detail({
        storyId: "a",
        team: "Payments",
        question: "Who runs the tests?",
        questionFor: "search",
      })
    ).toBe(
      "Story: “Checkout redesign” · Likely team: Payments · Question: “Who runs the tests?” · 1 more"
    );
    // Nulls and empties that clear read as the page's words, or a label alone.
    expect(await detail({ storyId: "a", team: null })).toBe(
      "Story: “Checkout redesign” · Likely team: Not decided"
    );
    expect(await detail({ storyId: "a", team: null, also: [], question: "" })).toBe(
      "Story: “Checkout redesign” · Likely team: Not decided · Needs no other team · 1 more"
    );
    expect(await detail({ storyId: "a", team: "Payments", questionFor: null })).toBe(
      "Story: “Checkout redesign” · Likely team: Payments · Question for: Any team"
    );
    // set_story_team would refuse: the card falls back to its own reading.
    expect(await detail({ storyId: "a", team: "Marketing" })).toBeNull();
    expect(await detail({ storyId: "a", team: "Payments", also: ["Data"] })).toBeNull();
    expect(await detail({ storyId: "b", team: "Payments" })).toBeNull();
    expect(await detail({ storyId: "example-refinement-1", team: "Payments" })).toBeNull();
    useWorkspaceStore.setState({ multiTeamRefinements: [] });
    expect(await detail({ storyId: "a", team: "Payments" })).toBeNull();
  });
});

describe("tool.refinement.end_session", () => {
  it("closes the open session, keeping its picks", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [session({ picks: [{ storyId: "a", team: "Payments" }] })],
      stories: [story("a")],
    });
    expect(await run("tool.refinement.end_session")).toEqual({
      ended: true,
      sessionId: "mtref_open",
    });
    expect(stored("mtref_open")).toMatchObject({
      status: "closed",
      picks: [{ storyId: "a", team: "Payments" }],
    });
    expect(stored("mtref_open")?.closedAt).toBeTypeOf("string");
    expect(await run("tool.refinement.end_session")).toEqual({
      ended: false,
      reason: "no_session",
    });
  });

  it("names the open session on the confirm card, and falls back with none open", async () => {
    const action = registry.get("tool.refinement.end_session")!;
    const detail = () => action.confirmDetail!(action.paramsSchema.parse({}) as never);
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_old", title: "Last week", status: "closed", closedAt: AT }),
        session(),
      ],
    });
    expect(await detail()).toBe("Session: “Joint refinement”");
    useWorkspaceStore.setState({ multiTeamRefinements: [session({ status: "closed" })] });
    expect(await detail()).toBeNull();
  });
});

describe("tool.refinement.end_session with an older session still stored open", () => {
  it("stores it closed too, so none reads as open afterwards", async () => {
    useWorkspaceStore.setState({
      multiTeamRefinements: [
        session({ id: "mtref_a", createdAt: AT }),
        session({ id: "mtref_b", createdAt: LATER, updatedAt: LATER }),
      ],
    });
    expect(await run("tool.refinement.end_session")).toEqual({
      ended: true,
      sessionId: "mtref_b",
    });
    expect(stored("mtref_a")).toMatchObject({ status: "closed", closedAt: AT });
    expect(stored("mtref_b")?.status).toBe("closed");
    const out = await run<{ open: unknown; closed: { id: string }[] }>(
      "tool.refinement.list_sessions"
    );
    expect(out.open).toBeNull();
    expect(out.closed.map((s) => s.id).sort()).toEqual(["mtref_a", "mtref_b"]);
  });

  it("does the same with the user's rows over MCP", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === MULTI_TEAM_REFINEMENT_KIND
        ? ([
            session({ id: "mtref_a", createdAt: AT }),
            session({ id: "mtref_b", createdAt: LATER }),
          ] as never)
        : ([] as never)
    );
    expect(await runMcp("tool.refinement.end_session")).toEqual({
      ended: true,
      sessionId: "mtref_b",
    });
    const rows = vi
      .mocked(serverStore.serverUpsertEntity)
      .mock.calls.map(([, , row]) => row as MultiTeamRefinement);
    expect(rows.map((r) => [r.id, r.status])).toEqual([
      ["mtref_b", "closed"],
      ["mtref_a", "closed"],
    ]);
  });
});

describe("tool.refinement over MCP", () => {
  it("reads and writes the user's rows", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_user, kind) =>
      kind === MULTI_TEAM_REFINEMENT_KIND ? ([session()] as never) : ([story("a")] as never)
    );
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(null);
    const out = await runMcp("tool.refinement.set_story_team", { storyId: "a", team: "Platform" });
    expect(out).toMatchObject({ set: true, team: "Platform" });
    const [user, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect(user).toBe("test-user");
    expect(kind).toBe(MULTI_TEAM_REFINEMENT_KIND);
    expect((row as MultiTeamRefinement).picks).toEqual([{ storyId: "a", team: "Platform" }]);
    expect(await runMcp("tool.refinement.list_sessions")).toMatchObject({
      open: { id: "mtref_open", undecided: ["a"] },
    });
    // Nothing was written to this browser's store.
    expect(ws().multiTeamRefinements).toEqual([]);
  });
});
