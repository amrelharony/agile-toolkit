/**
 * tool.model_migration.* coverage (singleton doc).
 *
 *   1. registration — list_state read; set_details/add_step/toggle_step
 *      write + mcpHandler + no confirm.
 *   2. list_state — before any write, exists:false with the ten starter steps
 *      the page shows (they used to be client-only, and read as 0 steps).
 *   3. set_details — merges overview fields, and keeps the starter steps.
 *   4. add_step / toggle_step — append + flip, on the starter steps too;
 *      unknown step → {updated:false}.
 *   5. over MCP — the same start.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const server = vi.hoisted(() => ({ rows: new Map<string, { id: string }>() }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverGetEntity: vi.fn(
    async (_u: string, kind: string, id: string) => server.rows.get(`${kind}/${id}`) ?? null
  ),
  // list_state also reads the logged evals; none here.
  serverListEntities: vi.fn(async () => []),
  serverUpsertEntity: vi.fn(async (_u: string, kind: string, e: { id: string }) => {
    server.rows.set(`${kind}/${e.id}`, e);
  }),
}));

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelMigration } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/model-migration";

const MIGRATION_ID = "modelMigration:current";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.model_migration — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.model_migration.list_state")?.category).toBe("read");
    for (const verb of ["set_details", "add_step", "toggle_step"]) {
      expect(registry.get(`tool.model_migration.${verb}`)?.category).toBe("write");
      expect(registry.get(`tool.model_migration.${verb}`)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(`tool.model_migration.${verb}`)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.model_migration.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ modelMigrations: [] }));

  it("reads the starter checklist the page shows before any write, and saves nothing", async () => {
    const r = (await registry.get("tool.model_migration.list_state")!.handler({}, ctx())) as {
      exists: boolean;
      totalSteps: number;
      doneSteps: number;
      completeness: number;
      steps: { id: string }[];
    };
    expect(r.exists).toBe(false);
    expect(r.totalSteps).toBe(10);
    expect(r.doneSteps).toBe(0);
    expect(r.completeness).toBe(0);
    // Saved migrations hold these ids, so they never change.
    expect(r.steps.map((s) => s.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `default-step-${i}`)
    );
    expect(useWorkspaceStore.getState().modelMigrations).toEqual([]);
  });
});

describe("tool.model_migration.set_details + add_step", () => {
  beforeEach(() => useWorkspaceStore.setState({ modelMigrations: [] }));

  it("merges details and appends steps", async () => {
    await registry
      .get("tool.model_migration.set_details")!
      .handler({ fromModel: "gpt-4", toModel: "gpt-5", evalDeltaPct: "+2.1" }, ctx());
    const added = (await registry
      .get("tool.model_migration.add_step")!
      .handler({ text: "Run baseline evals" }, ctx())) as { added: boolean; id: string };
    expect(added.added).toBe(true);

    const migs = useWorkspaceStore.getState().modelMigrations ?? [];
    expect(migs).toHaveLength(1);
    expect(migs[0].id).toBe(MIGRATION_ID);

    const r = (await registry.get("tool.model_migration.list_state")!.handler({}, ctx())) as {
      exists: boolean;
      fromModel: string;
      toModel: string;
      evalDeltaPct: string;
      totalSteps: number;
    };
    expect(r.exists).toBe(true);
    expect(r.fromModel).toBe("gpt-4");
    expect(r.toModel).toBe("gpt-5");
    expect(r.evalDeltaPct).toBe("+2.1");
    // The ten starter steps and the one added.
    expect(r.totalSteps).toBe(11);
    expect(migs[0].steps.at(-1)).toMatchObject({ id: added.id, text: "Run baseline evals" });
  });

  it("adds a step to the starter checklist when nothing is saved yet", async () => {
    await registry.get("tool.model_migration.add_step")!.handler({ text: "Tell support" }, ctx());
    const [saved] = useWorkspaceStore.getState().modelMigrations ?? [];
    expect(saved.steps).toHaveLength(11);
    expect(saved.steps[0].text).toBe("Run the eval suite on the current model, as the baseline");
    expect(saved.steps[10].text).toBe("Tell support");
  });

  it("keeps an emptied checklist empty", async () => {
    useWorkspaceStore.setState({
      modelMigrations: [
        {
          id: MIGRATION_ID,
          fromModel: "a",
          toModel: "b",
          evalDeltaPct: "",
          costDeltaPct: "",
          steps: [],
        },
      ],
    });
    await registry.get("tool.model_migration.set_details")!.handler({ toModel: "c" }, ctx());
    const [saved] = useWorkspaceStore.getState().modelMigrations ?? [];
    expect(saved).toMatchObject({ fromModel: "a", toModel: "c", steps: [] });
  });
});

describe("tool.model_migration.toggle_step", () => {
  beforeEach(() =>
    useWorkspaceStore.setState({
      modelMigrations: [
        {
          id: MIGRATION_ID,
          fromModel: "",
          toModel: "",
          evalDeltaPct: "",
          costDeltaPct: "",
          steps: [{ id: "s1", text: "baseline", done: false }],
        } as ModelMigration,
      ],
    })
  );

  it("flips done, sets it explicitly, and bumps completeness", async () => {
    const r = (await registry
      .get("tool.model_migration.toggle_step")!
      .handler({ stepId: "s1" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(true);
    expect((useWorkspaceStore.getState().modelMigrations ?? [])[0].steps[0].done).toBe(true);

    const state = (await registry.get("tool.model_migration.list_state")!.handler({}, ctx())) as {
      doneSteps: number;
      completeness: number;
    };
    expect(state.doneSteps).toBe(1);
    expect(state.completeness).toBe(1); // 1/1

    // Explicit set back to false.
    await registry
      .get("tool.model_migration.toggle_step")!
      .handler({ stepId: "s1", done: false }, ctx());
    expect((useWorkspaceStore.getState().modelMigrations ?? [])[0].steps[0].done).toBe(false);
  });

  it("ticks a starter step before anything is saved, and keeps the other nine", async () => {
    useWorkspaceStore.setState({ modelMigrations: [] });
    const r = (await registry
      .get("tool.model_migration.toggle_step")!
      .handler({ stepId: "default-step-0" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(true);
    const [saved] = useWorkspaceStore.getState().modelMigrations ?? [];
    expect(saved.steps.map((s) => s.done)).toEqual([true, ...Array(9).fill(false)]);
  });

  it("returns updated:false for an unknown step id", async () => {
    const r = (await registry
      .get("tool.model_migration.toggle_step")!
      .handler({ stepId: "nope" }, ctx())) as { updated: boolean };
    expect(r.updated).toBe(false);
  });
});

describe("tool.model_migration over MCP", () => {
  const mcp = (verb: string, params: Record<string, unknown>) =>
    registry.get(`tool.model_migration.${verb}`)!.mcpHandler!(params, {
      userId: "u",
      source: "mcp",
      squadProfileIds: [],
    });
  const saved = () =>
    server.rows.get(`workspace:modelMigration/${MIGRATION_ID}`) as ModelMigration | undefined;
  beforeEach(() => server.rows.clear());

  it("starts from the starter checklist, whichever verb comes first", async () => {
    expect(await mcp("list_state", {})).toMatchObject({ exists: false, totalSteps: 10 });
    expect(saved()).toBeUndefined();

    await mcp("set_details", { fromModel: "a", toModel: "b" });
    expect(saved()?.steps).toHaveLength(10);

    server.rows.clear();
    await mcp("add_step", { text: "Tell support" });
    expect(saved()?.steps).toHaveLength(11);

    server.rows.clear();
    expect(await mcp("toggle_step", { stepId: "default-step-3" })).toEqual({ updated: true });
    expect(
      saved()
        ?.steps.filter((s) => s.done)
        .map((s) => s.id)
    ).toEqual(["default-step-3"]);
    expect(await mcp("toggle_step", { stepId: "nope" })).toEqual({ updated: false });
  });
});
