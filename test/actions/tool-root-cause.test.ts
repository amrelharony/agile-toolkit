/**
 * tool.root_cause.* action coverage.
 *
 *   1. registration: list_state reads; add_why, add_cause and set_outcome
 *      write without a confirmation, each with an MCP handler, and none is
 *      kept from visitors (it's the visitor's own data)
 *   2. list_state: every analysis with its stage, whys, Pareto order and
 *      the page's verdict, newest change first, and a malformed row read
 *      safely
 *   3. add_why / add_cause: appended within the caps, stamped, refused for
 *      an unknown analysis or a full list
 *   4. set_outcome: sets and clears the root cause and the countermeasure,
 *      leaving out what isn't passed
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ROOT_CAUSE_ANALYSIS_KIND,
  TOOL_LIST_MAX,
  type RetroBoard,
  type RootCauseAnalysis,
} from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/root-cause";
import { buildExample } from "@/app/(tools)/root-cause/example";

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

function analysis(
  over: Partial<RootCauseAnalysis> & Pick<RootCauseAnalysis, "id">
): RootCauseAnalysis {
  return {
    title: "Releases rolled back",
    problem: "Two of three releases rolled back.",
    method: "five-whys",
    whys: [],
    causes: [],
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...over,
  };
}

const stored = (id: string) => (ws().rootCauseAnalyses ?? []).find((a) => a.id === id);

/** A retro board holding action cards with these ids (only the ids matter here). */
const retroBoard = (id: string, cardIds: string[]): RetroBoard =>
  ({
    id,
    cards: cardIds.map((cardId) => ({ id: cardId, text: cardId, isActionItem: true })),
  }) as unknown as RetroBoard;

beforeEach(() => {
  useWorkspaceStore.setState({ rootCauseAnalyses: [], retroBoards: [] });
  vi.mocked(serverStore.serverGetEntity).mockReset().mockResolvedValue(null);
  vi.mocked(serverStore.serverListEntities).mockReset().mockResolvedValue([]);
  vi.mocked(serverStore.serverUpsertEntity)
    .mockReset()
    .mockResolvedValue(undefined as never);
});

describe("tool.root_cause: registration", () => {
  it("reads with list_state and writes with add_why, add_cause and set_outcome", () => {
    expect(registry.get("tool.root_cause.list_state")?.category).toBe("read");
    for (const name of ["add_why", "add_cause", "set_outcome"]) {
      const action = registry.get(`tool.root_cause.${name}`);
      expect(action?.category).toBe("write");
      expect(action?.requiresConfirmation).toBe(false);
      expect(action?.mcpHandler).toBeTypeOf("function");
      // The visitor's own data: nothing reaches other people.
      expect(action?.visitor).not.toBe(false);
    }
  });
});

describe("tool.root_cause.list_state", () => {
  it("is empty with no analysis", async () => {
    const r = await run<{ total: number; verdict: string; analyses: unknown[] }>(
      "tool.root_cause.list_state"
    );
    expect(r).toMatchObject({ total: 0, verdict: "No analysis yet.", analyses: [] });
  });

  it("lists analyses newest first, with stage, whys and the Pareto order", async () => {
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_old",
        whys: [{ id: "w1", text: "A migration failed." }],
        rootCause: "Staging data is tiny.",
        updatedAt: "2026-11-02T09:00:00.000Z",
      })
    );
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_new",
        title: "Checkout errors noticed late",
        method: "fishbone",
        causes: [
          { id: "c1", category: "Measurement", text: "No alert", count: 12 },
          { id: "c2", category: "Process", text: "Tickets once a day", count: 6 },
          { id: "c3", category: "Tools", text: "Split logs", count: 2 },
        ],
        updatedAt: "2026-11-05T09:00:00.000Z",
        sentTo: [{ route: "retro-action", targetId: "card-9", at: "2026-11-05T09:00:00.000Z" }],
        countermeasure: "Alert on the error rate.",
      })
    );
    // The countermeasure's action is still in Retro Actions.
    useWorkspaceStore.setState({ retroBoards: [retroBoard("retro:current", ["card-9"])] });
    const r = await run<{
      total: number;
      byStage: Record<string, number>;
      verdict: string;
      analyses: {
        id: string;
        stage: string;
        whys: { text: string }[];
        pareto: { id: string; cumulativePct: number; vital: boolean }[];
        paretoSummary: string | null;
        sentToRetroActions: boolean;
        rootCause: string | null;
      }[];
    }>("tool.root_cause.list_state");
    expect(r.total).toBe(2);
    expect(r.analyses.map((a) => a.id)).toEqual(["rca_new", "rca_old"]);
    expect(r.byStage).toEqual({ started: 0, "root-cause": 1, countermeasure: 0, sent: 1 });
    expect(r.verdict).toContain("root cause but no countermeasure");
    const [fresh, old] = r.analyses;
    expect(fresh.stage).toBe("sent");
    expect(fresh.sentToRetroActions).toBe(true);
    expect(fresh.pareto.map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    expect(fresh.pareto[0]).toMatchObject({ cumulativePct: 60, vital: true });
    expect(fresh.pareto[2].vital).toBe(false);
    expect(fresh.pareto[1].vital).toBe(false);
    expect(fresh.paretoSummary).toBe("One cause accounts for 60% of the counts: “No alert”.");
    expect(old.paretoSummary).toBeNull();
    expect(old).toMatchObject({ stage: "root-cause", rootCause: "Staging data is tiny." });
    expect(old.whys.map((w) => w.text)).toEqual(["A migration failed."]);
  });

  it("doesn't count a countermeasure as sent once its action was deleted in Retro Actions", async () => {
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_1",
        rootCause: "No owner.",
        countermeasure: "Name an owner.",
        sentTo: [{ route: "retro-action", targetId: "card-gone", at: "2026-11-05T09:00:00.000Z" }],
      })
    );
    useWorkspaceStore.setState({ retroBoards: [retroBoard("retro:current", ["card-other"])] });
    const r = await run<{
      byStage: Record<string, number>;
      verdict: string;
      analyses: { stage: string; sentToRetroActions: boolean }[];
    }>("tool.root_cause.list_state");
    expect(r.byStage).toEqual({ started: 0, "root-cause": 0, countermeasure: 1, sent: 0 });
    expect(r.analyses[0]).toMatchObject({ stage: "countermeasure", sentToRetroActions: false });
    expect(r.verdict).toMatch(/isn't in Retro Actions yet/);
  });

  it("lists example analyses, marked, but leaves them out of the totals and the verdict", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "example-rca-1", rootCause: "From the example." }));
    let r = await run<{
      total: number;
      byStage: Record<string, number>;
      verdict: string;
      analyses: { id: string; example: boolean }[];
    }>("tool.root_cause.list_state");
    expect(r.total).toBe(0);
    expect(r.byStage).toEqual({ started: 0, "root-cause": 0, countermeasure: 0, sent: 0 });
    expect(r.verdict).toBe("No analysis yet.");
    expect(r.analyses).toEqual([expect.objectContaining({ id: "example-rca-1", example: true })]);

    ws().upsertRootCauseAnalysis(analysis({ id: "rca_mine" }));
    r = await run("tool.root_cause.list_state");
    expect(r.total).toBe(1);
    expect(r.byStage.started).toBe(1);
    expect(r.analyses.find((a) => a.id === "rca_mine")?.example).toBe(false);
  });

  it("reads a malformed row safely and drops what isn't an analysis", async () => {
    useWorkspaceStore.setState({
      rootCauseAnalyses: [
        {
          id: "rca_odd",
          title: "",
          method: "guesswork",
          whys: [{ id: "w1", text: "  " }, null, { id: "w2", text: "Real" }],
          causes: [{ id: "c1", text: "No alert", count: -4, category: "" }],
        } as unknown as RootCauseAnalysis,
        { title: "no id" } as unknown as RootCauseAnalysis,
      ],
    });
    const r = await run<{
      total: number;
      analyses: { title: string; method: string; whys: { text: string }[]; causeCount: number }[];
    }>("tool.root_cause.list_state");
    expect(r.total).toBe(1);
    expect(r.analyses[0]).toMatchObject({
      title: "Untitled problem",
      method: "five-whys",
      causeCount: 1,
    });
    expect(r.analyses[0].whys.map((w) => w.text)).toEqual(["Real"]);
  });
});

describe("tool.root_cause.add_why", () => {
  it("appends the next why, stamped", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_1", whys: [{ id: "w1", text: "First." }] }));
    const r = await run<{ added: boolean; whyId: string; count: number }>(
      "tool.root_cause.add_why",
      { analysisId: "rca_1", text: "  The migration never ran on real data.  " }
    );
    expect(r).toMatchObject({ added: true, count: 2 });
    const a = stored("rca_1")!;
    expect(a.whys.map((w) => w.text)).toEqual(["First.", "The migration never ran on real data."]);
    expect(a.whys[1].id).toBe(r.whyId);
    expect(a.updatedAt > "2026-11-01T09:00:00.000Z").toBe(true);
  });

  it("refuses an unknown analysis and a full chain", async () => {
    expect(await run("tool.root_cause.add_why", { analysisId: "rca_nope", text: "x" })).toEqual({
      added: false,
      reason: "not_found",
    });
    const whys = Array.from({ length: TOOL_LIST_MAX.whys }, (_, i) => ({
      id: `w${i}`,
      text: `Why ${i}`,
    }));
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_full", whys }));
    expect(
      await run("tool.root_cause.add_why", { analysisId: "rca_full", text: "One more" })
    ).toEqual({ added: false, reason: "chain_full" });
    expect(stored("rca_full")!.whys).toHaveLength(TOOL_LIST_MAX.whys);
  });

  it("refuses blank or over-long text at the schema", () => {
    const schema = registry.get("tool.root_cause.add_why")!.paramsSchema;
    expect(schema.safeParse({ analysisId: "rca_1", text: "   " }).success).toBe(false);
    expect(schema.safeParse({ analysisId: "rca_1", text: "x".repeat(1001) }).success).toBe(false);
  });
});

describe("tool.root_cause.add_cause", () => {
  it("adds a cause under its category, counting 1 by default", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_1", method: "fishbone" }));
    const r = await run<{ added: boolean; causeId: string; count: number }>(
      "tool.root_cause.add_cause",
      { analysisId: "rca_1", category: "Measurement", text: "No alert on errors" }
    );
    expect(r).toMatchObject({ added: true, count: 1 });
    await run("tool.root_cause.add_cause", {
      analysisId: "rca_1",
      category: "Suppliers",
      text: "The provider changed its codes",
      count: 4,
    });
    expect(stored("rca_1")!.causes).toEqual([
      { id: r.causeId, category: "Measurement", text: "No alert on errors", count: 1 },
      expect.objectContaining({ category: "Suppliers", count: 4 }),
    ]);
  });

  it("refuses an unknown analysis, a full fishbone and a bad count", async () => {
    expect(
      await run("tool.root_cause.add_cause", { analysisId: "x", category: "People", text: "y" })
    ).toEqual({ added: false, reason: "not_found" });
    const causes = Array.from({ length: TOOL_LIST_MAX.causes }, (_, i) => ({
      id: `c${i}`,
      category: "Other",
      text: `Cause ${i}`,
      count: 1,
    }));
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_full", causes }));
    expect(
      await run("tool.root_cause.add_cause", {
        analysisId: "rca_full",
        category: "People",
        text: "One more",
      })
    ).toEqual({ added: false, reason: "fishbone_full" });
    const schema = registry.get("tool.root_cause.add_cause")!.paramsSchema;
    expect(
      schema.safeParse({ analysisId: "a", category: "People", text: "x", count: 1.5 }).success
    ).toBe(false);
    expect(schema.safeParse({ analysisId: "a", category: "", text: "x" }).success).toBe(false);
  });
});

describe("tool.root_cause.set_outcome", () => {
  it("sets the root cause and countermeasure, and clears with null or blank", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_1" }));
    expect(
      await run("tool.root_cause.set_outcome", {
        analysisId: "rca_1",
        rootCause: "Nobody owns staging data.",
      })
    ).toEqual({ updated: true, stage: "root-cause" });
    expect(
      await run("tool.root_cause.set_outcome", {
        analysisId: "rca_1",
        countermeasure: "Name an owner.\nCheck: no rollback in three releases.",
      })
    ).toEqual({ updated: true, stage: "countermeasure" });
    expect(stored("rca_1")).toMatchObject({
      rootCause: "Nobody owns staging data.",
      countermeasure: "Name an owner.\nCheck: no rollback in three releases.",
    });
    await run("tool.root_cause.set_outcome", { analysisId: "rca_1", countermeasure: null });
    await run("tool.root_cause.set_outcome", { analysisId: "rca_1", rootCause: "  " });
    expect(stored("rca_1")!.countermeasure).toBeUndefined();
    expect(stored("rca_1")!.rootCause).toBeUndefined();
  });

  it("says sent only while the action is still in Retro Actions, here and over MCP", async () => {
    const sent = analysis({
      id: "rca_1",
      countermeasure: "Name an owner.",
      sentTo: [{ route: "retro-action", targetId: "card-9", at: "2026-11-12T09:00:00.000Z" }],
    });
    const params = { analysisId: "rca_1", rootCause: "Nobody owns staging data." };
    ws().upsertRootCauseAnalysis(sent);
    useWorkspaceStore.setState({ retroBoards: [retroBoard("retro:current", ["card-9"])] });
    expect(await run("tool.root_cause.set_outcome", params)).toMatchObject({ stage: "sent" });
    useWorkspaceStore.setState({ retroBoards: [retroBoard("retro:current", ["card-other"])] });
    expect(await run("tool.root_cause.set_outcome", params)).toMatchObject({
      stage: "countermeasure",
    });

    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(sent as never);
    vi.mocked(serverStore.serverListEntities).mockResolvedValue([
      retroBoard("retro:current", ["card-9"]),
    ] as never);
    expect(await runMcp("tool.root_cause.set_outcome", params)).toMatchObject({ stage: "sent" });
    vi.mocked(serverStore.serverListEntities).mockResolvedValue([]);
    expect(await runMcp("tool.root_cause.set_outcome", params)).toMatchObject({
      stage: "countermeasure",
    });
  });

  it("refuses an unknown analysis", async () => {
    expect(
      await run("tool.root_cause.set_outcome", { analysisId: "nope", rootCause: "x" })
    ).toEqual({ updated: false, reason: "not_found" });
  });
});

describe("tool.root_cause: the MCP path", () => {
  it("lists the user's rows and writes a why back to them", async () => {
    const row = analysis({ id: "rca_srv", whys: [{ id: "w1", text: "First." }] });
    vi.mocked(serverStore.serverListEntities).mockResolvedValue([row] as never);
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(row as never);
    const listed = await runMcp<{ total: number }>("tool.root_cause.list_state");
    expect(listed.total).toBe(1);
    expect(serverStore.serverListEntities).toHaveBeenCalledWith(
      "test-user",
      ROOT_CAUSE_ANALYSIS_KIND
    );
    const r = await runMcp<{ added: boolean; count: number }>("tool.root_cause.add_why", {
      analysisId: "rca_srv",
      text: "Second.",
    });
    expect(r).toMatchObject({ added: true, count: 2 });
    const [, kind, saved] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0] as unknown as [
      string,
      string,
      RootCauseAnalysis,
    ];
    expect(kind).toBe(ROOT_CAUSE_ANALYSIS_KIND);
    expect(saved.whys.map((w) => w.text)).toEqual(["First.", "Second."]);
    // The browser's store is untouched on the MCP path.
    expect(ws().rootCauseAnalyses).toEqual([]);
  });

  it("reads the user's retro boards to tell whether a sent countermeasure's action is still there", async () => {
    const row = analysis({
      id: "rca_srv",
      countermeasure: "Name an owner.",
      sentTo: [{ route: "retro-action", targetId: "card-1", at: "2026-11-05T09:00:00.000Z" }],
    });
    const byKind = (boards: RetroBoard[]) => async (_user: string, kind: string) =>
      (kind === ROOT_CAUSE_ANALYSIS_KIND
        ? [row]
        : kind === "workspace:retroBoard"
          ? boards
          : []) as never;
    vi.mocked(serverStore.serverListEntities).mockImplementation(
      byKind([retroBoard("retro:current", ["card-1"])])
    );
    let listed = await runMcp<{ analyses: { stage: string }[] }>("tool.root_cause.list_state");
    expect(listed.analyses[0].stage).toBe("sent");
    expect(serverStore.serverListEntities).toHaveBeenCalledWith(
      "test-user",
      "workspace:retroBoard"
    );
    vi.mocked(serverStore.serverListEntities).mockImplementation(byKind([]));
    listed = await runMcp("tool.root_cause.list_state");
    expect(listed.analyses[0].stage).toBe("countermeasure");
  });
});

/* ── The causal loop ─────────────────────────────────────────────────── */

interface LoopState {
  analyses: {
    id: string;
    loop: null | {
      nodes: { id: string; text: string }[];
      links: { id: string; from: string; to: string; polarity: string; delay: boolean }[];
      loops: { key: string; label: string; kind: string; name: string | null; path: string[] }[];
      truncated: boolean;
      busiest: { id: string; text: string } | null;
    };
  }[];
}

describe("tool.root_cause: the causal loop verbs", () => {
  it("adds things and arrows without a confirmation, on both transports, open to visitors", () => {
    for (const name of ["add_loop_node", "add_loop_link"]) {
      const action = registry.get(`tool.root_cause.${name}`);
      expect(action?.category).toBe("write");
      expect(action?.requiresConfirmation).toBe(false);
      expect(action?.mcpHandler).toBeTypeOf("function");
      expect(action?.visitor).not.toBe(false);
    }
    expect(registry.get("tool.root_cause.list_state")?.description).toContain(
      "'five-whys'|'fishbone'|'causal-loop'"
    );
  });

  it("list_state reports no loop, then the example's loops, names and busiest thing", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_none" }));
    ws().upsertRootCauseAnalysis({ ...buildExample()[1], updatedAt: "2026-11-09T09:00:00.000Z" });
    const r = await run<LoopState>("tool.root_cause.list_state");
    const [checkout, none] = r.analyses;
    expect(none.loop).toBeNull();
    expect(checkout.loop?.nodes).toHaveLength(5);
    expect(checkout.loop?.links.find((l) => l.delay)).toBeTruthy();
    expect(checkout.loop?.loops.map((l) => [l.label, l.kind, l.name])).toEqual([
      ["B1", "balancing", null],
      ["R1", "reinforcing", "Firefighting crowds out the fix"],
    ]);
    expect(checkout.loop?.loops[1].path[0]).toBe("Checkout errors customers see");
    expect(checkout.loop?.truncated).toBe(false);
    expect(checkout.loop?.busiest?.text).toBe("Alerts on checkout");
  });

  it("add_loop_node adds a thing, refusing an unknown analysis, the same words and a full loop", async () => {
    ws().upsertRootCauseAnalysis(analysis({ id: "rca_1" }));
    const r = await run<{ added: boolean; nodeId: string; count: number }>(
      "tool.root_cause.add_loop_node",
      { analysisId: "rca_1", text: "Support tickets" }
    );
    expect(r).toMatchObject({ added: true, count: 1 });
    expect(stored("rca_1")?.loop?.nodes).toEqual([{ id: r.nodeId, text: "Support tickets" }]);
    expect(stored("rca_1")?.updatedAt).not.toBe("2026-11-01T09:00:00.000Z");
    expect(
      await run("tool.root_cause.add_loop_node", { analysisId: "rca_1", text: "support TICKETS" })
    ).toEqual({ added: false, reason: "duplicate" });
    expect(
      await run("tool.root_cause.add_loop_node", { analysisId: "rca_gone", text: "X" })
    ).toEqual({ added: false, reason: "not_found" });
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_full",
        loop: {
          nodes: Array.from({ length: TOOL_LIST_MAX.loopNodes }, (_, i) => ({
            id: `n${i}`,
            text: `T${i}`,
          })),
          links: [],
        },
      })
    );
    expect(
      await run("tool.root_cause.add_loop_node", { analysisId: "rca_full", text: "One more" })
    ).toEqual({ added: false, reason: "loop_full" });
    const schema = registry.get("tool.root_cause.add_loop_node")!.paramsSchema;
    expect(schema.safeParse({ analysisId: "rca_1", text: "  " }).success).toBe(false);
    expect(schema.safeParse({ analysisId: "rca_1", text: "x".repeat(121) }).success).toBe(false);
  });

  it("add_loop_link draws an arrow and says which loops it closes", async () => {
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_1",
        loop: {
          nodes: [
            { id: "e", text: "Errors" },
            { id: "t", text: "Tickets" },
          ],
          links: [{ id: "l1", from: "e", to: "t", polarity: "same" }],
        },
      })
    );
    const r = await run<{
      added: boolean;
      linkId: string;
      loops: { label: string; kind: string; path: string[] }[];
    }>("tool.root_cause.add_loop_link", {
      analysisId: "rca_1",
      from: "t",
      to: "e",
      polarity: "opposite",
      delay: true,
    });
    expect(r).toMatchObject({
      added: true,
      loops: [{ label: "B1", kind: "balancing", path: ["Errors", "Tickets"] }],
    });
    expect(stored("rca_1")?.loop?.links[1]).toEqual({
      id: r.linkId,
      from: "t",
      to: "e",
      polarity: "opposite",
      delay: true,
    });
    const refuse = (from: string, to: string) =>
      run("tool.root_cause.add_loop_link", { analysisId: "rca_1", from, to, polarity: "same" });
    expect(await refuse("e", "e")).toEqual({ added: false, reason: "self_link" });
    expect(await refuse("e", "t")).toEqual({ added: false, reason: "duplicate" });
    expect(await refuse("e", "gone")).toEqual({ added: false, reason: "unknown_node" });
    expect(
      await run("tool.root_cause.add_loop_link", {
        analysisId: "rca_gone",
        from: "e",
        to: "t",
        polarity: "same",
      })
    ).toEqual({ added: false, reason: "not_found" });
    const schema = registry.get("tool.root_cause.add_loop_link")!.paramsSchema;
    expect(
      schema.safeParse({ analysisId: "rca_1", from: "e", to: "t", polarity: "up" }).success
    ).toBe(false);
  });

  it("add_loop_link's confirm card names both things by their words, never their ids", async () => {
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_1",
        loop: {
          nodes: [
            { id: "V1StGXR8", text: "More pressure" },
            { id: "Uakgb_J5", text: "Fewer tests" },
          ],
          links: [],
        },
      })
    );
    const detail = (params: Record<string, unknown>) =>
      registry.get("tool.root_cause.add_loop_link")!.confirmDetail!(params as never);
    const arrow = { analysisId: "rca_1", from: "V1StGXR8", to: "Uakgb_J5" };
    expect(await detail({ ...arrow, polarity: "same", delay: true })).toBe(
      "“More pressure” → “Fewer tests” · Same way (+) · Takes time"
    );
    expect(await detail({ ...arrow, polarity: "opposite" })).toBe(
      "“More pressure” → “Fewer tests” · Opposite ways (−)"
    );
    // The add would refuse: the card falls back to its own reading.
    expect(await detail({ ...arrow, to: "gone1234", polarity: "same" })).toBeNull();
    expect(await detail({ ...arrow, analysisId: "rca_gone", polarity: "same" })).toBeNull();
  });

  it("add_loop_link's confirm card falls back where the add's own check refuses the arrow", async () => {
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_1",
        loop: {
          nodes: [
            { id: "V1StGXR8", text: "More pressure" },
            { id: "Uakgb_J5", text: "Fewer tests" },
          ],
          links: [{ id: "l1", from: "V1StGXR8", to: "Uakgb_J5", polarity: "same" }],
        },
      })
    );
    const detail = (params: Record<string, unknown>) =>
      registry.get("tool.root_cause.add_loop_link")!.confirmDetail!(params as never);
    const add = (params: Record<string, unknown>) => run("tool.root_cause.add_loop_link", params);
    const self = { analysisId: "rca_1", from: "V1StGXR8", to: "V1StGXR8", polarity: "same" };
    expect(await detail(self)).toBeNull();
    expect(await add(self)).toEqual({ added: false, reason: "self_link" });
    // The arrow is drawn already, whichever way it moves.
    const again = { analysisId: "rca_1", from: "V1StGXR8", to: "Uakgb_J5", polarity: "opposite" };
    expect(await detail(again)).toBeNull();
    expect(await add(again)).toEqual({ added: false, reason: "duplicate" });
    // The other way round is a new arrow.
    expect(await detail({ ...again, from: "Uakgb_J5", to: "V1StGXR8" })).toBe(
      "“Fewer tests” → “More pressure” · Opposite ways (−)"
    );
  });

  it("refuses an arrow past the cap", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${i}`);
    const pairs = ids.flatMap((a) => ids.filter((b) => b !== a).map((b) => [a, b]));
    ws().upsertRootCauseAnalysis(
      analysis({
        id: "rca_full",
        loop: {
          nodes: ids.map((id) => ({ id, text: id.toUpperCase() })),
          links: pairs.slice(0, TOOL_LIST_MAX.loopLinks).map(([from, to], i) => ({
            id: `l${i}`,
            from,
            to,
            polarity: "same" as const,
          })),
        },
      })
    );
    const [from, to] = pairs[TOOL_LIST_MAX.loopLinks];
    expect(
      await run("tool.root_cause.add_loop_link", {
        analysisId: "rca_full",
        from,
        to,
        polarity: "same",
      })
    ).toEqual({ added: false, reason: "links_full" });
  });

  it("writes the loop to the user's rows over MCP, read safely first", async () => {
    const row = analysis({
      id: "rca_srv",
      // A synced row can hold anything: the self-link is dropped on read.
      loop: {
        nodes: [{ id: "a", text: "Alerts" }],
        links: [{ id: "bad", from: "a", to: "a", polarity: "same" }],
      },
    });
    vi.mocked(serverStore.serverGetEntity).mockResolvedValue(row as never);
    const r = await runMcp<{ added: boolean; count: number }>("tool.root_cause.add_loop_node", {
      analysisId: "rca_srv",
      text: "Errors",
    });
    expect(r).toMatchObject({ added: true, count: 2 });
    const [, kind, saved] = vi.mocked(serverStore.serverUpsertEntity).mock.calls[0] as unknown as [
      string,
      string,
      RootCauseAnalysis,
    ];
    expect(kind).toBe(ROOT_CAUSE_ANALYSIS_KIND);
    expect(saved.loop?.nodes.map((n) => n.text)).toEqual(["Alerts", "Errors"]);
    expect(saved.loop?.links).toEqual([]);
    expect(ws().rootCauseAnalyses).toEqual([]);
  });
});
