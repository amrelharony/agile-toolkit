/**
 * tool.kanban.* for the Definition of Workflow and blocked spells: the
 * workflow verbs read and write the one definition (caps, null clears, a
 * checked target mix, versions with the board's WIP limits, the compare),
 * set_blocked writes the flag and the note on its spell, and the MCP
 * branches of add_card and move_card stamp blocked spells as the store's
 * own writes do: a card added blocked opens one, a move into Done closes it.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, e: { id: string }) => {
      rows.set(`${kind}/${e.id}`, e);
    }),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
  };
});

import { registry, zodToJsonSchema } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  KANBAN_BOARD_ID,
  WORKFLOW_DEFINITION_ID,
  WORKFLOW_DEFINITION_KIND,
  type KanbanBoard,
  type KanbanCard,
  type Story,
  type WorkflowDefinition,
} from "@/lib/stores/workspace-types";
import { targetSplitOf } from "@/lib/flow/work-types";
import "@/lib/actions/tools/kanban";

const KIND_BOARD = "workspace:kanbanBoard";
const LIMITS = { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 };

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const run = async <T>(id: string, params: Record<string, unknown> = {}) => {
  const a = registry.get(id)!;
  return (await a.handler(a.paramsSchema.parse(params), ctx())) as T;
};
const mcp = async <T>(id: string, params: Record<string, unknown> = {}) => {
  const a = registry.get(id)!;
  return (await a.mcpHandler!(a.paramsSchema.parse(params), ctx())) as T;
};

const card = (id: string, patch: Partial<KanbanCard> = {}): KanbanCard => ({
  id,
  title: id,
  column: "in_progress",
  class: "standard",
  createdAt: "2026-11-01",
  ...patch,
});
const doneCard = (id: string, start: string, end: string) =>
  card(id, {
    column: "done",
    startedAt: `${start}T09:00:00.000Z`,
    completedAt: `${end}T15:00:00.000Z`,
  });

const def = () =>
  (useWorkspaceStore.getState().workflowDefinitions ?? []).find(
    (d) => d.id === WORKFLOW_DEFINITION_ID
  );
const boardCard = (id: string) =>
  (useWorkspaceStore.getState().kanbanBoards ?? [])[0]?.cards.find((c) => c.id === id);
const serverBoard = () => rows.get(`${KIND_BOARD}/${KANBAN_BOARD_ID}`) as KanbanBoard;
const serverDef = () =>
  rows.get(`${WORKFLOW_DEFINITION_KIND}/${WORKFLOW_DEFINITION_ID}`) as WorkflowDefinition;

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({
    workflowDefinitions: [],
    stories: [],
    kanbanBoards: [{ id: KANBAN_BOARD_ID, cards: [], wipLimits: LIMITS }],
  });
});

describe("registration", () => {
  it("reads and writes, all on both transports, none a room verb", () => {
    const verbs: [string, "read" | "write"][] = [
      ["get_workflow", "read"],
      ["compare_workflow_version", "read"],
      ["update_workflow", "write"],
      ["save_workflow_version", "write"],
      ["set_blocked", "write"],
    ];
    for (const [name, category] of verbs) {
      const a = registry.get(`tool.kanban.${name}`);
      expect(a?.category, name).toBe(category);
      expect(a?.mcpHandler, name).toBeTypeOf("function");
      expect(a?.visitor, name).not.toBe(false);
      if (category === "write") expect(a?.requiresConfirmation, name).toBe(false);
      // Agents get a real schema, not the permissive {} a failed conversion leaves.
      expect(Object.keys(zodToJsonSchema(a!.paramsSchema)), name).toContain("type");
    }
    const update = zodToJsonSchema(registry.get("tool.kanban.update_workflow")!.paramsSchema);
    expect(Object.keys((update as { properties: object }).properties)).toEqual(
      expect.arrayContaining(["policies", "sle", "statik", "cadences", "targetSplit"])
    );
  });
});

describe("update_workflow and get_workflow", () => {
  it("creates the definition, then merges a change with null clearing", async () => {
    const first = await run<{ ok: boolean; updated: boolean }>("tool.kanban.update_workflow", {
      board: "flow",
      workItem: "A support request",
      pullPolicy: "Oldest first",
      policies: [
        { stage: "review", exit: "Checked by someone else" },
        { stage: "done", enter: "Shipped" },
      ],
      cadences: [{ name: "Replenishment", cadence: "weekly", minutes: 30 }],
    });
    expect(first).toMatchObject({ ok: true, updated: true });
    expect(def()).toMatchObject({
      board: "flow",
      workItem: "A support request",
      policies: [{ stage: "review", exit: "Checked by someone else" }],
    });
    expect(def()?.cadences?.[0]).toMatchObject({ name: "Replenishment", minutes: 30 });
    expect(def()?.cadences?.[0].id).toMatch(/^cadence-/);

    await run("tool.kanban.update_workflow", { pullPolicy: null, statik: { inside: "Too much" } });
    expect(def()?.pullPolicy).toBeUndefined();
    expect(def()?.workItem).toBe("A support request");
    await run("tool.kanban.update_workflow", { statik: { demand: "Twelve a week" } });
    expect(def()?.statik).toEqual({ inside: "Too much", demand: "Twelve a week" });

    const again = await run<{ updated: boolean }>("tool.kanban.update_workflow", {
      board: "flow",
    });
    expect(again.updated).toBe(false);
  });

  it("checks a target mix and keeps each type's meaning", async () => {
    await run("tool.kanban.update_workflow", { meanings: { debt: "Clean-up" } });
    const bad = await run<{ ok: boolean; error: string; hint: string }>(
      "tool.kanban.update_workflow",
      { targetSplit: { feature: 60, defect: 20, debt: 10, risk: 5 } }
    );
    expect(bad).toMatchObject({ ok: false, error: "bad_target_split" });
    expect(bad.hint).toMatch(/add up to 95/);
    await run("tool.kanban.update_workflow", {
      targetSplit: { feature: 60, defect: 20, debt: 15, risk: 5 },
    });
    expect(targetSplitOf(def())).toEqual({ feature: 60, defect: 20, debt: 15, risk: 5 });
    expect(def()?.workTypes?.find((w) => w.type === "debt")?.meaning).toBe("Clean-up");
    await run("tool.kanban.update_workflow", { targetSplit: null });
    expect(targetSplitOf(def())).toBeNull();
  });

  it("refuses a policy for a stage the board doesn't have, naming the board's stages", async () => {
    const out = await run<{ ok: boolean; error: string; hint: string }>(
      "tool.kanban.update_workflow",
      { board: "flow", policies: [{ stage: "In progress", exit: "Tests pass" }] }
    );
    expect(out).toMatchObject({ ok: false, error: "bad_stage" });
    expect(out.hint).toMatch(/"In progress".*Use one of: backlog, ready, in_progress, review\./);
    expect(def()).toBeUndefined();
    await run("tool.kanban.update_workflow", { board: "flow" });
    expect(
      await run("tool.kanban.update_workflow", { policies: [{ stage: "todo", enter: "Planned" }] })
    ).toMatchObject({ ok: false, error: "bad_stage" });
    // The same call can move it to the Sprint board, whose To do is "todo".
    expect(
      await run("tool.kanban.update_workflow", {
        board: "sprint",
        policies: [{ stage: "todo", enter: "Planned" }],
      })
    ).toMatchObject({ ok: true, updated: true });
    expect(def()?.policies).toEqual([{ stage: "todo", enter: "Planned" }]);
  });

  it("refuses text over the caps", () => {
    const params = registry.get("tool.kanban.update_workflow")!.paramsSchema;
    expect(params.safeParse({ workItem: "x".repeat(201) }).success).toBe(false);
    expect(params.safeParse({ sle: { days: 8, pct: 80 } }).success).toBe(false);
    expect(params.safeParse({ sle: { days: 400, pct: 85 } }).success).toBe(false);
    expect(params.safeParse({ statik: { inside: "x".repeat(1001) } }).success).toBe(false);
    expect(params.safeParse({ sle: { days: 8, pct: 85 } }).success).toBe(true);
  });

  it("reads the definition with the board's limits and an SLE from history", async () => {
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [1, 2, 3, 4, 8].map((d, i) =>
            doneCard(`c${i}`, "2026-10-01", `2026-10-${String(d).padStart(2, "0")}`)
          ),
        },
      ],
    });
    const none = await run<{ exists: boolean; board: null }>("tool.kanban.get_workflow");
    expect(none).toMatchObject({ exists: false, board: null, sleFromHistory: null });
    await run("tool.kanban.update_workflow", { board: "flow", sle: { days: 8, pct: 85 } });
    const out = await run<{
      board: string;
      wipLimits: unknown;
      sleFromHistory: unknown;
      definition: WorkflowDefinition;
    }>("tool.kanban.get_workflow");
    expect(out.board).toBe("flow");
    expect(out.wipLimits).toEqual(LIMITS);
    expect(out.sleFromHistory).toEqual({ days: 8, pct: 85, sample: 5 });
    expect(out.definition.sle).toEqual({ days: 8, pct: 85 });
  });
});

describe("update_workflow's confirm card", () => {
  const detail = (params: Record<string, unknown>) => {
    const a = registry.get("tool.kanban.update_workflow")!;
    return a.confirmDetail!(a.paramsSchema.parse(params) as never);
  };

  it("names each section it changes in the page's words, never a key", async () => {
    expect(
      await detail({
        board: "flow",
        workItem: "A support request",
        policies: [
          { stage: "review", exit: "Checked by someone else" },
          { stage: "in_progress", enter: "Someone owns it" },
          { stage: "done", enter: "Shipped" },
        ],
      })
    ).toBe(
      "It describes: Flow board · What one work item is: “A support request” · Policies per stage: Review, In progress"
    );
    expect(await detail({ sle: { days: 10, pct: 85 } })).toBe(
      "Service level expectation: 85% within 10 days"
    );
    expect(await detail({ targetSplit: { feature: 60, defect: 20, debt: 10, risk: 10 } })).toBe(
      "Target mix: Feature 60%, Defect 20%, Debt 10%, Risk 10%"
    );
    expect(
      await detail({
        pullPolicy: "Oldest first",
        classPolicies: [{ class: "expedite", policy: "Drop everything" }],
        meanings: { debt: "Clean-up", risk: null },
      })
    ).toBe(
      "Pull policy: “Oldest first” · Classes of service: Expedite · What it means here: Debt · 1 more"
    );
    expect(
      await detail({
        statik: { inside: "Too much at once", demand: "" },
        cadences: [
          { name: "Replenishment", cadence: "weekly" },
          { name: "Delivery planning", cadence: "fortnightly" },
          { name: "Risk review", cadence: "monthly" },
        ],
      })
    ).toBe(
      "STATIK notes: Inside the team · Clears STATIK notes: Kinds of requests · Kanban cadences: “Replenishment”, “Delivery planning” and 1 more"
    );
  });

  it("says what a null clears", async () => {
    expect(await detail({ cadences: null })).toBe("Clears the cadences");
    expect(await detail({ targetSplit: null })).toBe("Clears the target mix");
    expect(
      await detail({ targetSplit: { feature: null, defect: null, debt: null, risk: null } })
    ).toBe("Clears the target mix");
    expect(await detail({ sle: null, pullPolicy: null, board: null })).toBe(
      "Clears the board it describes · Clears the pull policy · Clears the service level expectation"
    );
    expect(await detail({ policies: [], startPoint: "" })).toBe(
      "Clears when work starts · Clears the policies per stage"
    );
  });

  it("falls back to the arguments when update_workflow would refuse", async () => {
    expect(
      await detail({ targetSplit: { feature: 60, defect: 20, debt: 10, risk: 5 } })
    ).toBeNull();
    expect(
      await detail({ board: "flow", policies: [{ stage: "In progress", exit: "Tests pass" }] })
    ).toBeNull();
    await run("tool.kanban.update_workflow", { board: "flow" });
    expect(await detail({ policies: [{ stage: "todo", enter: "Planned" }] })).toBeNull();
    // The Sprint board names its stages in its own words.
    expect(await detail({ board: "sprint", policies: [{ stage: "todo", enter: "Planned" }] })).toBe(
      "It describes: Sprint board · Policies per stage: To do"
    );
    // The card reads; it writes nothing.
    expect(def()?.board).toBe("flow");
  });
});

describe("versions", () => {
  it("refuses a version before there is a definition", async () => {
    expect(await run("tool.kanban.save_workflow_version", {})).toMatchObject({
      ok: false,
      error: "no_workflow",
    });
    expect(await run("tool.kanban.compare_workflow_version", {})).toMatchObject({
      ok: false,
      error: "no_version",
    });
  });

  it("saves a numbered version with the board's WIP limits and compares it", async () => {
    await run("tool.kanban.update_workflow", { board: "flow" });
    const saved = await run<{ ok: boolean; version: number }>("tool.kanban.save_workflow_version", {
      note: "Review WIP 2",
      expect: "Shorter cycle time",
    });
    expect(saved).toMatchObject({ ok: true, version: 1 });
    expect(def()?.versions?.[0]).toMatchObject({
      version: 1,
      note: "Review WIP 2",
      expect: "Shorter cycle time",
      snapshot: { board: "flow", wipLimits: LIMITS },
    });
    const compare = await run<{ ok: boolean; weeks: number; cutShort: boolean }>(
      "tool.kanban.compare_workflow_version",
      { weeks: 2 }
    );
    expect(compare).toMatchObject({
      ok: true,
      board: "flow",
      version: 1,
      weeks: 2,
      cutShort: true,
    });
    expect(await run("tool.kanban.compare_workflow_version", { version: 9 })).toMatchObject({
      ok: false,
      error: "no_version",
    });
  });

  it("says to set a board, not to save a version, when versions exist but no board is named", async () => {
    await mcp("tool.kanban.update_workflow", { workItem: "A support request" });
    expect(await mcp("tool.kanban.save_workflow_version", {})).toMatchObject({ ok: true });
    const out = await mcp<{ ok: boolean; error: string; hint: string }>(
      "tool.kanban.compare_workflow_version"
    );
    expect(out).toMatchObject({ ok: false, error: "no_board" });
    expect(out.hint).toMatch(/update_workflow \{board/);
    await mcp("tool.kanban.update_workflow", { board: "flow" });
    expect(await mcp("tool.kanban.compare_workflow_version")).toMatchObject({
      ok: true,
      board: "flow",
      version: 1,
    });
  });

  it("compares on the board the version described, after the definition moved boards", async () => {
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [card("w", { startedAt: "2026-10-01T09:00:00.000Z" })],
        },
      ],
    });
    await run("tool.kanban.update_workflow", { board: "flow" });
    await run("tool.kanban.save_workflow_version", {});
    await run("tool.kanban.update_workflow", { board: "sprint" });
    const out = await run<{ ok: boolean; board: string; after: { avgWip: number | null } }>(
      "tool.kanban.compare_workflow_version"
    );
    expect(out).toMatchObject({ ok: true, board: "flow" });
    expect(out.after.avgWip).toBeGreaterThan(0);
  });
});

describe("set_blocked", () => {
  beforeEach(() =>
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [card("a"), card("d", { column: "done" }), card("example-x")],
        },
      ],
    })
  );

  it("opens a spell with the cause, the cluster and its side", async () => {
    const out = await run<{ ok: boolean; blocked: boolean; spell: Record<string, unknown> }>(
      "tool.kanban.set_blocked",
      { cardId: "a", blocked: true, cause: "Waiting on sandbox keys", cluster: "Another team" }
    );
    expect(out).toMatchObject({ ok: true, blocked: true });
    expect(out.spell).toMatchObject({
      cause: "Waiting on sandbox keys",
      cluster: "Another team",
      side: "external",
    });
    const log = boardCard("a")?.blockLog;
    expect(log).toHaveLength(1);
    expect(log?.[0].to).toBeUndefined();
    expect(boardCard("a")?.blocked).toBe(true);

    const off = await run<{ spell: { to?: string; cause?: string } }>("tool.kanban.set_blocked", {
      cardId: "a",
      blocked: false,
      cause: "Keys came on Friday",
    });
    expect(off.spell.to).toBeTruthy();
    expect(off.spell.cause).toBe("Keys came on Friday");
    expect(boardCard("a")?.blocked).toBeUndefined();
  });

  it("refuses example cards, cards in Done and unknown cards", async () => {
    expect(
      await run("tool.kanban.set_blocked", { cardId: "example-x", blocked: true })
    ).toMatchObject({ ok: false, error: "example" });
    expect(await run("tool.kanban.set_blocked", { cardId: "d", blocked: true })).toMatchObject({
      ok: false,
      error: "done",
    });
    expect(await run("tool.kanban.set_blocked", { cardId: "zz", blocked: true })).toMatchObject({
      ok: false,
      error: "not_found",
    });
  });

  it("the confirm card names the card by its title and says which way the flag goes", async () => {
    const a = registry.get("tool.kanban.set_blocked")!;
    const label = (params: Record<string, unknown>) =>
      (a.confirmLabel as (p: unknown) => string)(a.paramsSchema.parse(params));
    const detail = (params: Record<string, unknown>) =>
      a.confirmDetail!(a.paramsSchema.parse(params));
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [
            card("3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b", { title: "Fix login" }),
            card("d", { column: "done" }),
          ],
        },
      ],
    });
    const id = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";
    expect(label({ cardId: id, blocked: true })).toBe("Block this card");
    expect(label({ cardId: id, blocked: false })).toBe("Clear the block");
    expect(
      await detail({
        cardId: id,
        blocked: true,
        cause: "Waiting on the payments team",
        cluster: "Another team",
      })
    ).toBe(
      "Card: “Fix login” · What blocks it: “Waiting on the payments team” · Blocker cluster: “Another team”"
    );
    // The team's own cluster says its side; a default one sets its own.
    expect(
      await detail({ cardId: id, blocked: true, cluster: "Flaky pipeline", side: "internal" })
    ).toBe("Card: “Fix login” · Blocker cluster: “Flaky pipeline”, inside the team");
    expect(await detail({ cardId: id, blocked: false })).toBe("Card: “Fix login”");
    // set_blocked would refuse: the card falls back to its own reading.
    expect(await detail({ cardId: "zz", blocked: true })).toBeNull();
    expect(await detail({ cardId: "d", blocked: true })).toBeNull();
    expect(await detail({ cardId: "example-x", blocked: true })).toBeNull();
  });

  it("the confirm card names a note only where set_blocked keeps it", async () => {
    const a = registry.get("tool.kanban.set_blocked")!;
    const detail = (params: Record<string, unknown>) =>
      a.confirmDetail!(a.paramsSchema.parse(params));
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [
            // Blocked since before tracking: no spell to close.
            card("old", { title: "Old block", blocked: true }),
            card("b", {
              title: "Fix login",
              blocked: true,
              blockLog: [{ from: "2026-11-02T09:00:00.000Z", cause: "Waiting on keys" }],
            }),
          ],
        },
      ],
    });
    const clearOld = { cardId: "old", blocked: false, cause: "Payments answered" };
    expect(await detail(clearOld)).toBe("Card: “Old block”");
    const out = await run<{ ok: boolean; spell: unknown }>("tool.kanban.set_blocked", clearOld);
    expect(out).toMatchObject({ ok: true, spell: null });
    // A note goes on the spell it closes, and only the note sent is named.
    expect(await detail({ cardId: "b", blocked: false, cluster: "Another team" })).toBe(
      "Card: “Fix login” · Blocker cluster: “Another team”"
    );
    expect(await detail({ cardId: "b", blocked: false, cause: "Keys came" })).toBe(
      "Card: “Fix login” · What blocks it: “Keys came”"
    );
  });

  it("the confirm card reads a block's note from the spell set_blocked writes it on", async () => {
    const a = registry.get("tool.kanban.set_blocked")!;
    const detail = (params: Record<string, unknown>) =>
      a.confirmDetail!(a.paramsSchema.parse(params));
    // An open spell before a closed one, as a sync or a backfill can leave
    // it: a block notes the open spell, not the last.
    useWorkspaceStore.setState({
      kanbanBoards: [
        {
          id: KANBAN_BOARD_ID,
          wipLimits: LIMITS,
          cards: [
            card("b", {
              title: "Fix login",
              blocked: true,
              blockLog: [
                { from: "2026-11-25T09:00:00.000Z" },
                {
                  from: "2026-11-23T09:00:00.000Z",
                  to: "2026-11-24T09:00:00.000Z",
                  cause: "Old note",
                },
              ],
            }),
          ],
        },
      ],
    });
    const params = { cardId: "b", blocked: true, cause: "New note" };
    expect(await detail(params)).toBe("Card: “Fix login” · What blocks it: “New note”");
    await run("tool.kanban.set_blocked", params);
    const saved = useWorkspaceStore.getState().kanbanBoards?.[0].cards[0].blockLog;
    expect(saved?.[0]).toMatchObject({ cause: "New note" });
  });

  it("writes the spell over MCP too", async () => {
    rows.set(`${KIND_BOARD}/${KANBAN_BOARD_ID}`, {
      id: KANBAN_BOARD_ID,
      wipLimits: LIMITS,
      cards: [card("a")],
    });
    const out = await mcp<{ ok: boolean }>("tool.kanban.set_blocked", {
      cardId: "a",
      blocked: true,
      cluster: "Waiting for a review",
    });
    expect(out.ok).toBe(true);
    const spell = serverBoard().cards[0].blockLog?.[0];
    expect(spell).toMatchObject({ cluster: "Waiting for a review", side: "internal" });
  });

  it("never leaves a default cluster's side on the team's own cluster", async () => {
    rows.set(`${KIND_BOARD}/${KANBAN_BOARD_ID}`, {
      id: KANBAN_BOARD_ID,
      wipLimits: LIMITS,
      cards: [
        card("a", {
          blocked: true,
          blockLog: [
            { from: "2026-11-20T09:00:00.000Z", cluster: "Another team", side: "external" },
          ],
        }),
      ],
    });
    await mcp("tool.kanban.set_blocked", { cardId: "a", blocked: true, cluster: "Flaky pipeline" });
    let spell = serverBoard().cards[0].blockLog?.[0];
    expect(spell).toMatchObject({ cluster: "Flaky pipeline" });
    expect(spell?.side).toBeUndefined();
    // The team's own cluster can say its side.
    await mcp("tool.kanban.set_blocked", {
      cardId: "a",
      blocked: true,
      cluster: "Flaky pipeline",
      side: "internal",
    });
    spell = serverBoard().cards[0].blockLog?.[0];
    expect(spell).toMatchObject({ cluster: "Flaky pipeline", side: "internal" });
    expect(serverBoard().cards[0].blockLog).toHaveLength(1);
  });
});

describe("MCP stamps on add_card and move_card", () => {
  it("opens a spell for a card added blocked, and a move into Done closes it", async () => {
    const added = await mcp<{ id: string }>("tool.kanban.add_card", {
      title: "Wallet payments",
      column: "in_progress",
      blocked: true,
    });
    let stored = serverBoard().cards.find((c) => c.id === added.id)!;
    expect(stored.blocked).toBe(true);
    expect(stored.blockLog).toHaveLength(1);
    expect(stored.blockLog?.[0].to).toBeUndefined();

    await mcp("tool.kanban.move_card", { cardId: added.id, column: "done" });
    stored = serverBoard().cards.find((c) => c.id === added.id)!;
    expect(stored.blocked).toBeUndefined();
    expect(stored.blockLog?.[0].to).toBeTruthy();
  });

  it("leaves a card added unblocked without a log", async () => {
    const added = await mcp<{ id: string }>("tool.kanban.add_card", { title: "Receipts" });
    expect(serverBoard().cards.find((c) => c.id === added.id)?.blockLog).toBeUndefined();
  });
});

describe("the workflow verbs over MCP", () => {
  it("write the definition and read the stories for a Sprint-board definition", async () => {
    const stories: Story[] = [1, 2, 3, 4, 5].map((n) => ({
      id: `s${n}`,
      title: `S${n}`,
      status: "done",
      startedAt: "2026-10-01T09:00:00.000Z",
      doneAt: `2026-10-0${n + 1}T15:00:00.000Z`,
    }));
    for (const s of stories) rows.set(`workspace:story/${s.id}`, s);
    await mcp("tool.kanban.update_workflow", { board: "sprint", workItem: "A story" });
    expect(serverDef()).toMatchObject({ board: "sprint", workItem: "A story" });
    const out = await mcp<{ board: string; sleFromHistory: { days: number; sample: number } }>(
      "tool.kanban.get_workflow"
    );
    expect(out.board).toBe("sprint");
    expect(out.sleFromHistory).toMatchObject({ days: 6, sample: 5 });
    const saved = await mcp<{ version: number }>("tool.kanban.save_workflow_version", {});
    expect(saved.version).toBe(1);
    expect(serverDef().versions?.[0].snapshot.wipLimits).toEqual(LIMITS);
  });
});
