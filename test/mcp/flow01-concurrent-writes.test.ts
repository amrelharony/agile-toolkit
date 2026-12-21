/**
 * Audit V3 FLOW-01: two MCP calls in flight at once (a JSON-RPC batch, or
 * parallel tools/call requests) read the same documents and the later write
 * dropped the earlier one's change: two quotes sent to the Opportunity Tree
 * left one node.
 *
 * These drive real actions through the real transport (handleJsonRpc, what
 * /api/mcp runs for each request and each batch element) over a stateful
 * fake of the Supabase sync tables (fake-sync-tables.ts) that stamps
 * updated_at on every write as the database trigger does. `holdFirstWrites(2)`
 * holds the first two writes until both are waiting, so both calls have read
 * before either writes: the interleaving that lost data.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@supabase/supabase-js", async () => {
  const { fakeDb } = await import("./fake-sync-tables");
  return { createClient: () => fakeDb.client() };
});

import { fakeDb, type Statement } from "./fake-sync-tables";
import { handleJsonRpc } from "@/lib/mcp/transport-http";
import { registry } from "@/lib/actions/registry";
import { serverGetEntity, serverUpsertEntity } from "@/lib/actions/server-store";
import type { Interview, OpportunityTree, UserInterviewLog } from "@/lib/stores/workspace-types";
import { OPPORTUNITY_TREE_ID } from "@/lib/stores/workspace-types";
import { UI_ID } from "@/lib/interviews/model";
import "@/lib/actions/tools/user-interviews";
import "@/lib/actions/workspace";

const U = "u1";
const KIND_UI = "workspace:userInterviewLog";
const KIND_OT = "workspace:opportunityTree";
const KIND_SPRINT = "workspace:sprint";

let rid = 0;
async function call(name: string, args: Record<string, unknown>) {
  const res = await handleJsonRpc(
    { jsonrpc: "2.0", id: ++rid, method: "tools/call", params: { name, arguments: args } },
    U
  );
  const r = res!.result as { content: { text: string }[]; isError: boolean };
  return { isError: r.isError, body: JSON.parse(r.content[0].text) };
}
const send = (quoteId: string) =>
  call("tool.user_interviews.send_quote_to_opportunity", { interviewId: "i1", quoteId });

function seedInterviews() {
  const iv: Interview = {
    id: "i1",
    date: "2026-12-15",
    participant: "P7",
    quotes: [
      { id: "q1", text: "Delay", tags: [] },
      { id: "q2", text: "Refund", tags: [] },
    ],
  };
  const log: UserInterviewLog = { id: UI_ID, interviews: [iv] };
  const tree: OpportunityTree = { id: OPPORTUNITY_TREE_ID, nodes: [] };
  fakeDb.write("user_entities", { user_id: U, kind: KIND_UI, entity_id: UI_ID, payload: log });
  fakeDb.write("user_entities", {
    user_id: U,
    kind: KIND_OT,
    entity_id: OPPORTUNITY_TREE_ID,
    payload: tree,
  });
}

function interviewState() {
  const log = fakeDb.entity(U, KIND_UI, UI_ID)!.payload as UserInterviewLog;
  const tree = fakeDb.entity(U, KIND_OT, OPPORTUNITY_TREE_ID)!.payload as OpportunityTree;
  const quotes = log.interviews[0].quotes;
  const linkOf = (id: string) =>
    quotes.find((q) => q.id === id)?.sentTo?.find((l) => l.route === "opportunity")?.targetId ??
    null;
  return {
    titles: tree.nodes.map((n) => n.text).sort(),
    nodeIds: tree.nodes.map((n) => n.id),
    quoteTexts: quotes.map((q) => q.text),
    q1: linkOf("q1"),
    q2: linkOf("q2"),
  };
}

const sprint = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  name: "Sprint 1",
  startDate: "2026-12-01",
  endDate: "2026-12-14",
  pointsPlanned: 10,
  status: "planned",
  ...over,
});

/** Whether a write statement aims at this entity id. */
const writesTo = (s: Statement, id: string) =>
  s.verb !== "select" &&
  s.table === "user_entities" &&
  (s.filters.some((f) => f.col === "entity_id" && f.value === id) ||
    (s.rows ?? []).some((r) => r.entity_id === id));

beforeEach(() => {
  fakeDb.reset();
  rid = 0;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
});

describe("FLOW-01: send_quote_to_opportunity calls in flight together", () => {
  it("two quotes sent at once both become opportunities, each linked to its node", async () => {
    seedInterviews();
    fakeDb.holdFirstWrites(2);
    const [a, b] = await Promise.all([send("q1"), send("q2")]);
    expect([a, b]).toEqual([
      { isError: false, body: expect.objectContaining({ sent: true }) },
      { isError: false, body: expect.objectContaining({ sent: true }) },
    ]);
    const s = interviewState();
    expect(s.titles).toEqual(["Delay", "Refund"]);
    expect(s.nodeIds).toContain(s.q1);
    expect(s.nodeIds).toContain(s.q2);
  });

  it("a quote added while another is being sent survives, and the sent one is linked", async () => {
    seedInterviews();
    fakeDb.holdFirstWrites(2);
    const [added, sent] = await Promise.all([
      call("tool.user_interviews.add_quote", { interviewId: "i1", text: "New quote" }),
      send("q1"),
    ]);
    expect(added.body.added).toBe(true);
    expect(sent.body.sent).toBe(true);
    const s = interviewState();
    expect(s.quoteTexts).toContain("New quote");
    expect(s.titles).toEqual(["Delay"]);
    expect(s.nodeIds).toContain(s.q1);
  });

  it("the same quote sent twice at once makes one node: the second call sees the first", async () => {
    seedInterviews();
    fakeDb.holdFirstWrites(2);
    const [a, b] = await Promise.all([send("q1"), send("q1")]);
    const bodies = [a.body, b.body];
    expect(bodies.filter((x) => x.sent === true)).toHaveLength(1);
    expect(bodies.filter((x) => x.reason === "already_sent")).toHaveLength(1);
    expect(interviewState().titles).toEqual(["Delay"]);
  });
});

describe("FLOW-01: a call the transport runs again", () => {
  const ID = "__flow01.append_args";
  const KIND = "workspace:flow01Doc";
  let runs = 0;
  beforeAll(() => {
    registry.register({
      id: ID,
      toolId: "__flow01",
      name: "append_args",
      category: "write",
      description: "Appends its own argument list, changed in place, to a doc.",
      paramsSchema: z.object({ list: z.array(z.string()) }),
      handler: async () => ({}),
      mcpHandler: async (p: { list: string[] }, ctx) => {
        runs += 1;
        const doc = await serverGetEntity<{ id: string; items: string[] }>(ctx.userId, KIND, "d1");
        if (runs === 1) {
          // Another write lands after the read, so this run's save is refused.
          fakeDb.write("user_entities", {
            user_id: U,
            kind: KIND,
            entity_id: "d1",
            payload: { id: "d1", items: [...doc!.items, "theirs"] },
          });
        }
        p.list.push("added by the handler");
        await serverUpsertEntity(ctx.userId, KIND, { ...doc!, items: [...doc!.items, ...p.list] });
        return { runs };
      },
    });
  });
  afterAll(() => registry.unregister(ID));

  it("gets the arguments as they were sent, not as the first run left them", async () => {
    runs = 0;
    fakeDb.write("user_entities", {
      user_id: U,
      kind: KIND,
      entity_id: "d1",
      payload: { id: "d1", items: [] },
    });
    const res = await call(ID, { list: ["sent"] });
    expect(res).toEqual({ isError: false, body: { runs: 2 } });
    expect((fakeDb.entity(U, KIND, "d1")!.payload as { items: string[] }).items).toEqual([
      "theirs",
      "sent",
      "added by the handler",
    ]);
  });
});

describe("FLOW-01: the generic workspace CRUD", () => {
  it("two updates of one sprint at once keep both patches", async () => {
    fakeDb.write("user_entities", {
      user_id: U,
      kind: KIND_SPRINT,
      entity_id: "s1",
      payload: sprint(),
    });
    fakeDb.holdFirstWrites(2);
    const [a, b] = await Promise.all([
      call("workspace.sprint.update", { id: "s1", patch: { pointsPlanned: 20 } }),
      call("workspace.sprint.update", { id: "s1", patch: { name: "Renamed" } }),
    ]);
    expect([a.body, b.body]).toEqual([{ updated: true }, { updated: true }]);
    expect(fakeDb.entity(U, KIND_SPRINT, "s1")!.payload).toMatchObject({
      name: "Renamed",
      pointsPlanned: 20,
    });
  });

  it("two creates of the same explicit id at once: one wins, the other is told it exists", async () => {
    fakeDb.holdFirstWrites(2);
    const [a, b] = await Promise.all([
      call("workspace.sprint.create", { entity: sprint({ id: "s7", name: "A" }) }),
      call("workspace.sprint.create", { entity: sprint({ id: "s7", name: "B" }) }),
    ]);
    const winner = a.isError ? b : a;
    const loser = a.isError ? a : b;
    expect(winner).toEqual({ isError: false, body: { id: "s7" } });
    expect(loser.isError).toBe(true);
    expect(loser.body.error).toMatch(/already exists/);
    const stored = fakeDb.entity(U, KIND_SPRINT, "s7")!.payload as { name: string };
    expect(stored.name).toBe(winner === a ? "A" : "B");
  });

  it("a create without an id is saved as a new row", async () => {
    const res = await call("workspace.sprint.create", { entity: sprint({ id: undefined }) });
    expect(res.isError).toBe(false);
    expect(res.body.id).toMatch(/^sprint_/);
    expect(fakeDb.entity(U, KIND_SPRINT, res.body.id)).toMatchObject({
      deleted: false,
      payload: { id: res.body.id, name: "Sprint 1" },
    });
  });

  it("a create over a deleted row revives it", async () => {
    fakeDb.write("user_entities", {
      user_id: U,
      kind: KIND_SPRINT,
      entity_id: "s9",
      payload: {},
      deleted: true,
    });
    const res = await call("workspace.sprint.create", { entity: sprint({ id: "s9" }) });
    expect(res).toEqual({ isError: false, body: { id: "s9" } });
    expect(fakeDb.entity(U, KIND_SPRINT, "s9")).toMatchObject({
      deleted: false,
      payload: { id: "s9", name: "Sprint 1" },
    });
  });

  it("a create over a deleted row that someone revives meanwhile doesn't overwrite theirs", async () => {
    fakeDb.write("user_entities", {
      user_id: U,
      kind: KIND_SPRINT,
      entity_id: "s9",
      payload: {},
      deleted: true,
    });
    let revived = false;
    fakeDb.beforeStatement = (s) => {
      if (revived || !writesTo(s, "s9")) return;
      revived = true;
      fakeDb.write("user_entities", {
        user_id: U,
        kind: KIND_SPRINT,
        entity_id: "s9",
        payload: sprint({ id: "s9", name: "Theirs" }),
        deleted: false,
      });
    };
    const res = await call("workspace.sprint.create", { entity: sprint({ id: "s9" }) });
    expect(res.isError).toBe(true);
    expect(res.body.error).toMatch(/already exists/);
    expect(fakeDb.entity(U, KIND_SPRINT, "s9")).toMatchObject({
      deleted: false,
      payload: { name: "Theirs" },
    });
  });
});

describe("FLOW-01: a save that fails for another reason than a changed row", () => {
  // A database error as supabase-js hands it over: a plain object, not an Error.
  const DB_ERROR = {
    code: "XX000",
    message: "could not extend file",
    details: "No space left on device.",
    hint: "Check free disk space.",
  };
  // send_quote writes the tree, then the log (kind order); the log's write fails.
  const failLogWrite = (alsoMeanwhile: () => void = () => {}) => {
    let failed = false;
    fakeDb.beforeStatement = (s) => {
      if (failed || s.verb !== "update" || !writesTo(s, UI_ID)) return;
      failed = true;
      alsoMeanwhile();
      return { error: DB_ERROR };
    };
  };
  const treeWrites = () =>
    fakeDb.statements
      .filter((s) => writesTo(s, OPPORTUNITY_TREE_ID))
      .map((s) => (s.values!.payload as OpportunityTree).nodes.map((n) => n.text));

  it("puts back the row it wrote, and the client gets a plain error, not the database's", async () => {
    seedInterviews();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    failLogWrite();
    const res = await send("q1");
    expect(res).toEqual({ isError: true, body: { error: "internal tool error" } });
    // The tree was written, then put back as it was.
    expect(treeWrites()).toEqual([["Delay"], []]);
    expect(interviewState()).toMatchObject({ titles: [], q1: null });
    expect(logged).toHaveBeenCalledWith(
      "[mcp/tools-call] tool.user_interviews.send_quote_to_opportunity threw a non-Error:",
      DB_ERROR
    );
    logged.mockRestore();
  });

  it("when the row it wrote can't be put back, says what was saved and what wasn't", async () => {
    seedInterviews();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    // Someone writes over the tree this call just saved, then the log's write fails.
    failLogWrite(() =>
      fakeDb.write("user_entities", { user_id: U, kind: KIND_OT, entity_id: OPPORTUNITY_TREE_ID })
    );
    const res = await send("q1");
    expect(res).toEqual({
      isError: true,
      body: {
        error: `Only part of this call was saved: ${KIND_OT}/${OPPORTUNITY_TREE_ID} was saved; ${KIND_UI}/${UI_ID} was not, because saving the rest failed. Read them before calling it again.`,
      },
    });
    expect(interviewState()).toMatchObject({ titles: ["Delay"], q1: null });
    expect(logged).toHaveBeenCalledWith(
      "[server-store] a write unit's commit failed after part of it was saved:",
      DB_ERROR
    );
    logged.mockRestore();
  });
});
