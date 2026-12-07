/**
 * The workspace.community_session CRUD follows tool.community_of_practice.log_session's
 * rules, so the same session gives the same result whichever verb saves it:
 *
 *   1. its day is today or before (a session is logged once it has met);
 *   2. a create marks the open topics it covered done in its stored community,
 *      in the tab and over MCP, leaving done and dropped topics as they are;
 *   3. a create whose marked community would be too big for one row is refused,
 *      with nothing saved;
 *   4. an update never re-marks topics (only a new session is logged).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async () => {}),
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverDeleteEntity: vi.fn(async () => {}),
    serverBulkUpsertEntities: vi.fn(async () => {}),
  };
});

import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  COMMUNITY_KIND,
  COMMUNITY_SESSION_KIND,
  type CommunitySession,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import "@/lib/actions/workspace";
import { nearCap } from "../community/near-cap";

const upsertEntity = vi.mocked(serverStore.serverUpsertEntity);
const getEntity = vi.mocked(serverStore.serverGetEntity);
const ws = () => useWorkspaceStore.getState();

const NOW = "2026-12-01T08:00:00.000Z";
const AT = "2026-11-20T09:00:00.000Z";
const S = "workspace.community_session";

const topic = (id: string, over: Partial<CommunityTopic> = {}): CommunityTopic => ({
  id,
  title: `Topic ${id}`,
  votes: 0,
  status: "open",
  createdAt: AT,
  ...over,
});

const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  topics: [topic("t1"), topic("t2", { status: "dropped" }), topic("t3")],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const session = (over: Partial<CommunitySession> = {}): Omit<CommunitySession, "id"> => ({
  communityId: "cop_1",
  date: "2026-11-26",
  title: "Contract tests",
  format: "lean-coffee",
  topicIds: ["t1", "t2"],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

/** Run `create` the way both transports do: params validated first. */
async function create(entity: unknown, mcp = false) {
  const a = registry.get(`${S}.create`)!;
  const parsed = a.paramsSchema.safeParse({ entity });
  if (!parsed.success) throw new Error(`rejected: ${parsed.error.message}`);
  return (
    mcp
      ? await a.mcpHandler!(parsed.data, makeContext("u", "mcp"))
      : await a.handler(parsed.data, makeContext("u", "agent"))
  ) as { id: string };
}

/** Each topic's [id, status, doneIn]. */
const marks = (c: PracticeCommunity | undefined) =>
  (c?.topics ?? []).map((t) => [t.id, t.status, t.doneIn]);

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  upsertEntity.mockClear();
  getEntity.mockReset();
  getEntity.mockResolvedValue(null);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("workspace.community_session follows log_session's rules", () => {
  it("refuses a day still to come, as log_session does", () => {
    const parse = (date: string) =>
      registry.get(`${S}.create`)!.paramsSchema.safeParse({ entity: session({ date }) }).success;
    expect(parse("2026-12-01")).toBe(true);
    expect(parse("2999-01-01")).toBe(false);
    expect(parse("2026-02-30")).toBe(false);
  });

  it("marks the open topics a new session covered done in its community, in the tab", async () => {
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    const { id } = await create(session());
    expect(id).toMatch(/^cops_/);
    expect(ws().communitySessions?.map((s) => s.id)).toEqual([id]);
    const stored = ws().practiceCommunities?.[0];
    expect(marks(stored)).toEqual([
      ["t1", "done", id],
      ["t2", "dropped", undefined],
      ["t3", "open", undefined],
    ]);
    expect(stored?.updatedAt).toBe(NOW);
  });

  it("does the same over MCP, writing the community before the session", async () => {
    getEntity.mockImplementation(async (_u, kind) =>
      kind === COMMUNITY_KIND ? (community() as never) : null
    );
    const { id } = await create(session(), true);
    expect(upsertEntity.mock.calls.map((c) => c[1])).toEqual([
      COMMUNITY_KIND,
      COMMUNITY_SESSION_KIND,
    ]);
    expect(marks(upsertEntity.mock.calls[0][2] as PracticeCommunity)).toEqual([
      ["t1", "done", id],
      ["t2", "dropped", undefined],
      ["t3", "open", undefined],
    ]);
  });

  it("leaves the community alone when nothing it covered is open, or it isn't stored", async () => {
    useWorkspaceStore.setState({ practiceCommunities: [community()] });
    const before = ws().practiceCommunities?.[0];
    await create(session({ topicIds: ["t2"] }));
    expect(ws().practiceCommunities?.[0]).toBe(before);
    await create(session({ communityId: "cop_gone" }), true);
    expect(upsertEntity.mock.calls.map((c) => c[1])).toEqual([COMMUNITY_SESSION_KIND]);
  });

  it("refuses a session whose marked community would be too big to save, saving nothing", async () => {
    // At the cap exactly: the mark adds a doneIn to the topic.
    const full = nearCap(community({ topics: [topic("t1")] }), 0);
    useWorkspaceStore.setState({ practiceCommunities: [full] });
    await expect(create(session({ topicIds: ["t1"] }))).rejects.toThrow(
      /would be too big to save.*Nothing was saved\./
    );
    expect(ws().communitySessions ?? []).toEqual([]);
    expect(ws().practiceCommunities?.[0]).toBe(full);
  });

  it("never re-marks topics on an update", async () => {
    const c = community();
    const s = { ...session({ topicIds: [] }), id: "cops_1" } as CommunitySession;
    useWorkspaceStore.setState({ practiceCommunities: [c], communitySessions: [s] });
    await registry
      .get(`${S}.update`)!
      .handler({ id: "cops_1", patch: { topicIds: ["t1"] } }, makeContext("u", "agent"));
    expect(ws().communitySessions?.[0].topicIds).toEqual(["t1"]);
    expect(ws().practiceCommunities?.[0]).toBe(c);
  });
});
