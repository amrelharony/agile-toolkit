/**
 * tool.community_of_practice.* action coverage.
 *
 *   1. registration: list_state reads; add_topic, set_votes, log_session and
 *      add_member write without a confirmation, each with an MCP handler,
 *      and none is kept from visitors (it's the visitor's own data)
 *   2. list_state: every community with its charter and gaps, members,
 *      rhythm, topics (where from, planned in, done in a removed session),
 *      the newest sessions with the takeaways' live links, the last pulse
 *      and How it's going; the total leaves examples out
 *   3. add_topic: the kit's one topic rule (the stored cap, the cut title's
 *      key, the row's size), every refusal named, the stored row's other
 *      entries kept
 *   4. set_votes / log_session / add_member: their writes and refusals
 *   5. the MCP path reads and writes the user's rows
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
import { dateWords } from "@/lib/actions/confirm-words";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_KIND,
  COMMUNITY_PULSE_QUESTION_IDS,
  COMMUNITY_SESSION_KIND,
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  TRAINING_PLAN_KIND,
  type CommunityPulse,
  type CommunitySession,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

import "@/lib/actions/tools/community-of-practice";
import { nearCap } from "../community/near-cap";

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
const V = (name: string) => `tool.community_of_practice.${name}`;

const AT = "2026-11-20T09:00:00.000Z";
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const topic = (id: string, over: Partial<CommunityTopic> = {}): CommunityTopic => ({
  id,
  title: `Topic ${id}`,
  votes: 0,
  status: "open",
  createdAt: AT,
  ...over,
});
const session = (id: string, over: Partial<CommunitySession> = {}): CommunitySession => ({
  id,
  communityId: "cop_1",
  date: "2026-11-10",
  title: `Session ${id}`,
  format: "talk",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const stored = (id: string) => (ws().practiceCommunities ?? []).find((c) => c.id === id);

beforeEach(() => {
  useWorkspaceStore.setState({
    practiceCommunities: [],
    communitySessions: [],
    trainingPlans: [],
    decisions: [],
    impediments: [],
    workingAgreements: [],
  });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.community_of_practice: registration", () => {
  it("reads with list_state and writes with four verbs, for visitors too", () => {
    expect(registry.get(V("list_state"))?.category).toBe("read");
    expect(registry.get(V("list_state"))?.mcpHandler).toBeTypeOf("function");
    for (const name of ["add_topic", "set_votes", "log_session", "add_member"]) {
      const action = registry.get(V(name));
      expect(action?.category, name).toBe("write");
      expect(action?.requiresConfirmation, name).toBe(false);
      expect(action?.mcpHandler, name).toBeTypeOf("function");
      expect(action?.visitor, name).toBeUndefined();
    }
  });

  it("never writes a pulse: those come from the room or the page's count entry", () => {
    expect(registry.list().some((a) => a.id.startsWith(V("")) && /pulse/.test(a.name))).toBe(false);
  });
});

describe("tool.community_of_practice.list_state", () => {
  it("lists every community with what the page shows, leaving the example out of the total", async () => {
    const counts = Object.fromEntries(
      COMMUNITY_PULSE_QUESTION_IDS.map((q) => [q, [0, 1, 0, 0, 0]])
    ) as CommunityPulse["counts"];
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({
          sections: { domain: [{ id: "d", text: "Testing early" }] },
          members: [{ id: "m1", name: "Ana", team: "Payments", role: "core" }],
          cadence: { every: "weekly", from: "2026-01-05", time: "12:30" },
          topics: [
            topic("t1", {
              votes: 3,
              sourceRef: { tool: "training-planner", id: "q1", doc: "tplan_1" },
            }),
            topic("t2", { status: "done", doneIn: "cops_gone" }),
          ],
          pulses: [{ id: "p1", at: "2026-11-01", source: "count", responses: 1, counts }],
        }),
        community({ id: exampleId("cop"), name: "Example" }),
        { id: "", name: "Malformed" } as never,
      ],
      communitySessions: [
        session("cops_1", {
          takeaways: [
            {
              id: "k1",
              text: "Pair across teams",
              sentTo: [
                { route: "decision", targetId: "dec_1", at: AT },
                { route: "impediment", targetId: "imp_gone", at: AT },
              ],
            },
          ],
        }),
      ],
      trainingPlans: [
        {
          id: "tplan_9",
          title: "Contract tests, hands on",
          objectives: [],
          modules: [],
          sourceRef: { tool: "community-of-practice", id: "t1" },
          createdAt: AT,
          updatedAt: AT,
        } as never,
      ],
      decisions: [{ id: "dec_1" } as never],
    });
    const r = await run<{
      total: number;
      communities: {
        id: string;
        example: boolean;
        charter: { sections: { id: string; items: unknown[] }[]; gaps: string[] };
        members: unknown[];
        nextSessions: string[];
        topics: {
          id: string;
          from: string | null;
          plannedIn: string | null;
          sessionRemoved: boolean;
        }[];
        sessions: { takeaways: { sentTo: string[] }[] }[];
        pulse: { questions: { mean: number | null }[] } | null;
        health: string[];
      }[];
    }>(V("list_state"));
    expect(r.total).toBe(1);
    expect(r.communities.map((c) => [c.id, c.example])).toEqual([
      ["cop_1", false],
      [exampleId("cop"), true],
    ]);
    const [c] = r.communities;
    expect(c.charter.sections[0]).toMatchObject({
      id: "domain",
      items: [{ id: "d", text: "Testing early" }],
    });
    expect(c.charter.gaps[0]).toBe("“Why it matters now” is empty.");
    expect(c.members).toEqual([{ name: "Ana", team: "Payments", role: "core" }]);
    expect(c.nextSessions).toHaveLength(3);
    expect(c.topics).toEqual([
      expect.objectContaining({
        id: "t1",
        from: "From training plan",
        plannedIn: "Contract tests, hands on",
        sessionRemoved: false,
      }),
      expect.objectContaining({ id: "t2", sessionRemoved: true }),
    ]);
    // A takeaway's sentTo lists only routes whose target is still there.
    expect(c.sessions[0].takeaways[0].sentTo).toEqual(["decision"]);
    // One answer: every mean held back.
    expect(c.pulse?.questions.every((q) => q.mean === null)).toBe(true);
    expect(c.health).toContain(
      "Only 1 core member: a community needs at least two people who keep it going."
    );
  });

  it("reads the user's rows over MCP", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === COMMUNITY_KIND ? [community({ name: "Server guild" })] : []
    );
    const r = await runMcp<{ total: number; communities: { name: string }[] }>(V("list_state"));
    expect(r.communities.map((c) => c.name)).toEqual(["Server guild"]);
    const kinds = vi.mocked(serverStore.serverListEntities).mock.calls.map((c) => c[1]);
    expect(kinds).toEqual(
      expect.arrayContaining([COMMUNITY_KIND, COMMUNITY_SESSION_KIND, TRAINING_PLAN_KIND])
    );
  });
});

describe("tool.community_of_practice.add_topic", () => {
  it("adds an open topic with no votes, keeping the stored row's other entries", async () => {
    const odd = { title: "No id" } as never;
    useWorkspaceStore.setState({
      practiceCommunities: [community({ topics: [topic("t1"), odd] })],
    });
    const r = await run<{ added: boolean; topicId: string }>(V("add_topic"), {
      communityId: "cop_1",
      title: "  Contract   tests ",
      proposedBy: "Sam",
    });
    expect(r.added).toBe(true);
    expect(stored("cop_1")?.topics).toEqual([
      topic("t1"),
      odd,
      expect.objectContaining({
        id: r.topicId,
        title: "Contract tests",
        proposedBy: "Sam",
        votes: 0,
        status: "open",
      }),
    ]);
  });

  it("names every refusal", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({ topics: [topic("t1", { title: "Contract tests" })] }),
        community({ id: exampleId("cop") }),
        community({
          id: "cop_full",
          topics: Array.from({ length: TOOL_LIST_MAX.communityTopics }, (_, i) => topic(`f${i}`)),
        }),
        community({ id: "cop_big", brief: "x".repeat(ENTITY_ROW_MAX_BYTES - 200) }),
      ],
    });
    const add = (communityId: string, title = "New one") =>
      run<{ added: boolean; reason?: string }>(V("add_topic"), { communityId, title });
    expect(await add("cop_none")).toEqual({ added: false, reason: "not_found" });
    expect(await add(exampleId("cop"))).toEqual({ added: false, reason: "example" });
    expect(await add("cop_full")).toEqual({ added: false, reason: "full" });
    expect(await add("cop_1", "CONTRACT  tests")).toEqual({ added: false, reason: "duplicate" });
    expect(await add("cop_big", "y".repeat(200))).toEqual({ added: false, reason: "too_large" });
  });

  it("writes the user's row over MCP", async () => {
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === COMMUNITY_KIND ? [community()] : []
    );
    const r = await runMcp<{ added: boolean }>(V("add_topic"), {
      communityId: "cop_1",
      title: "Hi",
    });
    expect(r.added).toBe(true);
    const [, kind, row] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0];
    expect(kind).toBe(COMMUNITY_KIND);
    expect((row as PracticeCommunity).topics?.[0].title).toBe("Hi");
  });
});

describe("tool.community_of_practice.set_votes", () => {
  it("sets the counts, refusing an unknown topic", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [community({ topics: [topic("t1"), topic("t2")] })],
    });
    expect(
      await run(V("set_votes"), { communityId: "cop_1", votes: [{ topicId: "t1", votes: 5 }] })
    ).toEqual({ set: true, updated: 1 });
    expect(stored("cop_1")?.topics?.[0].votes).toBe(5);
    expect(
      await run(V("set_votes"), { communityId: "cop_1", votes: [{ topicId: "zz", votes: 1 }] })
    ).toEqual({ set: false, reason: "unknown_topic" });
  });

  it("refuses counts that would make the community too big to save, in the tab and over MCP", async () => {
    // At the cap exactly: 9 → 10 adds one byte.
    const full = nearCap(community({ topics: [topic("t1", { votes: 9 })] }), 0);
    useWorkspaceStore.setState({ practiceCommunities: [full] });
    const params = { communityId: "cop_1", votes: [{ topicId: "t1", votes: 10 }] };
    expect(await run(V("set_votes"), params)).toEqual({ set: false, reason: "too_large" });
    expect(stored("cop_1")?.topics?.[0].votes).toBe(9);
    // The same digits still go in.
    expect(
      await run(V("set_votes"), { communityId: "cop_1", votes: [{ topicId: "t1", votes: 8 }] })
    ).toEqual({ set: true, updated: 1 });
    vi.mocked(serverStore.serverListEntities).mockImplementation(async (_u, kind) =>
      kind === COMMUNITY_KIND ? [full] : []
    );
    expect(await runMcp(V("set_votes"), params)).toEqual({ set: false, reason: "too_large" });
    expect(serverStore.serverUpsertEntity).not.toHaveBeenCalled();
  });

  it("names the community and the topics voted on, with their counts, on the confirm card", async () => {
    const action = registry.get(V("set_votes"))!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(action.paramsSchema.parse(p) as never);
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({
          topics: [
            topic("t1", { title: "Contract tests" }),
            topic("t2", { title: "Flaky builds" }),
            topic("t3", { title: "Test data" }),
          ],
        }),
        community({ id: exampleId("cop"), topics: [topic("t1")] }),
      ],
    });
    const votes = (...pairs: [string, number][]) =>
      pairs.map(([topicId, n]) => ({ topicId, votes: n }));
    expect(
      await detail({ communityId: "cop_1", votes: votes(["t2", 5], ["t1", 1], ["t3", 0]) })
    ).toBe(
      "Community: “Testing guild” · Votes: “Flaky builds” (5 votes), “Contract tests” (1 vote) and 1 more"
    );
    // set_votes would refuse: the card falls back to its own reading.
    expect(await detail({ communityId: "cop_1", votes: votes(["zz", 1]) })).toBeNull();
    expect(await detail({ communityId: exampleId("cop"), votes: votes(["t1", 1]) })).toBeNull();
    expect(await detail({ communityId: "cop_9", votes: votes(["t1", 1]) })).toBeNull();
    useWorkspaceStore.setState({
      practiceCommunities: [nearCap(community({ topics: [topic("t1", { votes: 9 })] }), 0)],
    });
    expect(await detail({ communityId: "cop_1", votes: votes(["t1", 10]) })).toBeNull();
  });
});

describe("tool.community_of_practice.log_session", () => {
  it("logs a session, marking the open topics it covered done in it", async () => {
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({ topics: [topic("t1"), topic("t2", { status: "dropped" })] }),
      ],
    });
    const r = await run<{ logged: boolean; sessionId: string; topicsDone: number }>(
      V("log_session"),
      {
        communityId: "cop_1",
        date: "2026-11-01",
        title: "Pairing",
        format: "workshop",
        topicIds: ["t1", "t2"],
        attendees: 7,
      }
    );
    expect(r).toMatchObject({ logged: true, topicsDone: 1 });
    expect(ws().communitySessions?.[0]).toMatchObject({
      id: r.sessionId,
      communityId: "cop_1",
      topicIds: ["t1", "t2"],
      attendees: 7,
    });
    expect(stored("cop_1")?.topics?.map((t) => [t.status, t.doneIn])).toEqual([
      ["done", r.sessionId],
      ["dropped", undefined],
    ]);
  });

  it("refuses an unknown topic, a day still to come and a day that doesn't exist", async () => {
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    const log = (over: Record<string, unknown>) =>
      run(V("log_session"), {
        communityId: "cop_1",
        date: "2026-11-01",
        title: "T",
        format: "talk",
        ...over,
      });
    expect(await log({ topicIds: ["nope"] })).toEqual({ logged: false, reason: "unknown_topic" });
    expect(await log({ date: "2999-01-01" })).toEqual({ logged: false, reason: "future" });
    expect(await log({ date: "2026-02-30" })).toEqual({ logged: false, reason: "invalid" });
    expect(ws().communitySessions).toEqual([]);
  });

  it("names the community, the session and the topics it covers by their titles on the confirm card", async () => {
    const action = registry.get(V("log_session"))!;
    const detail = (p: Record<string, unknown>) =>
      action.confirmDetail!(
        action.paramsSchema.parse({
          communityId: "cop_1",
          date: "2026-11-01",
          title: "Pairing",
          format: "workshop",
          ...p,
        }) as never
      );
    useWorkspaceStore.setState({
      practiceCommunities: [
        community({
          topics: [
            topic("t1", { title: "Contract tests" }),
            topic("t2", { title: "Flaky builds", status: "dropped" }),
            topic("t3", { title: "Test data" }),
          ],
        }),
        community({ id: exampleId("cop"), topics: [topic("t1")] }),
      ],
    });
    const day = dateWords("2026-11-01");
    expect(await detail({ topicIds: ["t2", "t1", "t3"], attendees: 7 })).toBe(
      `Community: “Testing guild” · Session: “Pairing” (Hands-on workshop), ${day} · Topics: “Flaky builds”, “Contract tests” and 1 more · 1 more`
    );
    expect(await detail({ format: "lean-coffee", host: "Ana", attendees: 12 })).toBe(
      `Community: “Testing guild” · Session: “Pairing” (Lean Coffee), ${day} · Host: Ana · 1 more`
    );
    // The card reads the plan only: nothing is logged or marked done.
    expect(ws().communitySessions).toEqual([]);
    expect(stored("cop_1")?.topics?.map((t) => t.status)).toEqual(["open", "dropped", "open"]);
    // log_session would refuse: the card falls back to its own reading.
    expect(await detail({ topicIds: ["nope"] })).toBeNull();
    expect(await detail({ date: "2999-01-01" })).toBeNull();
    expect(await detail({ date: "2026-02-30" })).toBeNull();
    expect(await detail({ communityId: exampleId("cop") })).toBeNull();
    expect(await detail({ communityId: "cop_9" })).toBeNull();
  });
});

describe("tool.community_of_practice.add_member", () => {
  it("adds a member once, as regular by default", async () => {
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    const r = await run<{ added: boolean; memberId: string }>(V("add_member"), {
      communityId: "cop_1",
      name: "Ana",
      team: "Payments",
    });
    expect(r.added).toBe(true);
    expect(stored("cop_1")?.members).toEqual([
      expect.objectContaining({ id: r.memberId, name: "Ana", team: "Payments", role: "regular" }),
    ]);
    expect(await run(V("add_member"), { communityId: "cop_1", name: "ana" })).toEqual({
      added: false,
      reason: "duplicate",
    });
  });
});
