/**
 * workspace.prompt.create / .update keep one prompt version per
 * name@version, the rule the Prompt Registry's Save draft keeps
 * (lib/prompt-registry/versions), on both transports. They used to save a
 * second Billing@2.1.0 next to the first (audit E18/T087; "agent and MCP
 * actions skip the UI's rules").
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PromptVersion } from "@/lib/stores/workspace-types";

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

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const run = (verb: "create" | "update", params: Record<string, unknown>, path: Path) => {
  const action = registry.get(`workspace.prompt.${verb}`)!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<unknown>;
};

const v = (id: string, name: string, version: string): PromptVersion => ({
  id,
  name,
  version,
  body: "Answer billing questions.",
  status: "draft",
});

const stored = (path: Path): PromptVersion[] =>
  path === "handler"
    ? (useWorkspaceStore.getState().prompts ?? [])
    : (Array.from(rows.values()) as PromptVersion[]);

function seed(prompts: PromptVersion[]) {
  useWorkspaceStore.setState({ prompts });
  rows.clear();
  for (const p of prompts) rows.set(`workspace:prompt/${p.id}`, p);
}

beforeEach(() => seed([v("b1", "Billing", "2.1.0")]));

describe.each<Path>(["handler", "mcpHandler"])("workspace.prompt name@version (%s)", (path) => {
  it("refuses a second draft under a saved name@version, and saves another version", async () => {
    const entity = { name: "Billing", version: " 2.1.0 ", body: "Be precise.", status: "draft" };
    await expect(run("create", { entity }, path)).rejects.toThrow(
      /^duplicate_version: Billing@2\.1\.0 is already saved\. Give this draft another version\./
    );
    expect(stored(path).map((p) => p.id)).toEqual(["b1"]);

    await run("create", { entity: { ...entity, version: "2.2.0" } }, path);
    expect(stored(path).map((p) => `${p.name}@${p.version}`)).toEqual([
      "Billing@2.1.0",
      "Billing@2.2.0",
    ]);
  });

  it("refuses an update that moves a version onto a saved name@version", async () => {
    seed([v("b1", "Billing", "2.1.0"), v("b2", "Billing", "2.2.0")]);
    await expect(run("update", { id: "b2", patch: { version: "2.1.0" } }, path)).rejects.toThrow(
      /^duplicate_version:/
    );
    expect(stored(path).find((p) => p.id === "b2")?.version).toBe("2.2.0");
  });

  it("still edits a pair saved twice before the rule, when the label stays", async () => {
    seed([v("b1", "Billing", "2.1.0"), v("b2", "Billing", "2.1.0")]);
    await run("update", { id: "b2", patch: { status: "review" } }, path);
    expect(stored(path).find((p) => p.id === "b2")?.status).toBe("review");
  });
});
