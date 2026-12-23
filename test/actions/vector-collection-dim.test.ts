/**
 * A vector collection's dimension is a whole number above 0 on every agent
 * surface, the rule the page's Add now keeps too (lib/vector-store/dim):
 * add_collection, and the generic workspace.vector_collection.create /
 * .update, which used to take 0, a negative or a fraction (audit T098;
 * "agent and MCP actions skip the UI's rules"). Both transports.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VectorCollection } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/workspace";
import "@/lib/actions/tools/vector-store-inventory";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const run = (id: string, params: Record<string, unknown>, path: Path) => {
  const action = registry.get(id)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<unknown>;
};

const stored = (path: Path): VectorCollection[] =>
  path === "handler"
    ? (useWorkspaceStore.getState().vectorCollections ?? [])
    : (Array.from(rows.values()) as VectorCollection[]);

const legacy: VectorCollection = {
  id: "old",
  name: "faq",
  embeddingModel: "text-embedding-3-small",
  dim: 0,
  docCount: 40,
};

beforeEach(() => {
  useWorkspaceStore.setState({ vectorCollections: [legacy] });
  rows.clear();
  rows.set("workspace:vectorCollection/old", legacy);
});

const entity = { name: "docs", embeddingModel: "text-embedding-3-small", docCount: 10 };

describe.each<Path>(["handler", "mcpHandler"])("vector collection dimension (%s)", (path) => {
  it("add_collection takes a whole number above 0 only", async () => {
    for (const dim of [0, -3, 1.5]) {
      expect(() =>
        run("tool.vector_store_inventory.add_collection", { ...entity, dim }, path)
      ).toThrow();
    }
    await run("tool.vector_store_inventory.add_collection", { ...entity, dim: 1536 }, path);
    expect(stored(path).map((c) => c.dim)).toEqual([0, 1536]);
  });

  it("the generic create refuses a dimension that isn't one", async () => {
    for (const dim of [0, -3, 1.5]) {
      await expect(
        run("workspace.vector_collection.create", { entity: { ...entity, dim } }, path)
      ).rejects.toThrow(/^invalid_dim: Dimension must be a whole number above 0/);
    }
    expect(stored(path)).toHaveLength(1);
    await run("workspace.vector_collection.create", { entity: { ...entity, dim: 768 } }, path);
    expect(stored(path).map((c) => c.dim)).toEqual([0, 768]);
  });

  it("the generic update refuses setting one, and still edits a legacy 0 row", async () => {
    await run("workspace.vector_collection.update", { id: "old", patch: { docCount: 41 } }, path);
    expect(stored(path)[0]).toMatchObject({ dim: 0, docCount: 41 });
    await expect(
      run("workspace.vector_collection.update", { id: "old", patch: { dim: -1 } }, path)
    ).rejects.toThrow(/^invalid_dim:/);
    await run("workspace.vector_collection.update", { id: "old", patch: { dim: 1536 } }, path);
    expect(stored(path)[0].dim).toBe(1536);
  });
});
