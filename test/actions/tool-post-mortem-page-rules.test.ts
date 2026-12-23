/**
 * tool.post_mortem.set_status answers what a published post-mortem still
 * lacks, from the rule the page notes it with (lib/post-mortem/readiness),
 * on both transports. It used to publish an empty post-mortem with no word
 * about it (audit T059; "agent and MCP actions skip the UI's rules").
 * Publishing stays allowed, as on the page.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PostMortem, PostMortemLog } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => rows.get(`${kind}/${id}`) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/post-mortem";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const setStatus = (postmortemId: string, status: string, path: Path) => {
  const action = registry.get("tool.post_mortem.set_status")!;
  return action[path]!(action.paramsSchema.parse({ postmortemId, status }), ctx) as Promise<{
    updated: boolean;
    gaps?: string[];
  }>;
};

const pm = (id: string, patch: Partial<PostMortem> = {}): PostMortem => ({
  id,
  title: id,
  incidentDate: "2026-12-01",
  status: "draft",
  contributingFactors: [],
  timeline: [],
  actions: [],
  ...patch,
});

function seed(postmortems: PostMortem[]) {
  const doc: PostMortemLog = { id: "postMortem:current", postmortems };
  useWorkspaceStore.setState({ postMortemLogs: [doc] });
  rows.clear();
  rows.set("workspace:postMortem/postMortem:current", doc);
}

const stored = (id: string, path: Path) =>
  (path === "handler"
    ? (useWorkspaceStore.getState().postMortemLogs ?? [])[0]
    : (rows.get("workspace:postMortem/postMortem:current") as PostMortemLog)
  ).postmortems.find((p) => p.id === id)!;

beforeEach(() =>
  seed([
    pm("empty"),
    pm("partial", { summary: "  ", contributingFactors: ["Retry storm"] }),
    pm("complete", {
      summary: "Checkout failed for 20 minutes.",
      contributingFactors: ["Retry storm"],
      actions: [{ id: "a1", text: "Add backoff", status: "open" }],
    }),
  ])
);

describe.each<Path>(["handler", "mcpHandler"])("tool.post_mortem.set_status (%s)", (path) => {
  it("publishes an empty post-mortem and says it lacks a summary, factors and actions", async () => {
    expect(await setStatus("empty", "published", path)).toEqual({
      updated: true,
      gaps: ["summary", "factors", "actions"],
    });
    expect(stored("empty", path).status).toBe("published");
    expect(stored("empty", path).publishedAt).toBeTruthy();
  });

  it("names only what is missing, and nothing for a complete one", async () => {
    expect(await setStatus("partial", "published", path)).toEqual({
      updated: true,
      gaps: ["summary", "actions"],
    });
    expect(await setStatus("complete", "published", path)).toEqual({ updated: true, gaps: [] });
  });

  it("answers no gaps for a move that isn't to published", async () => {
    expect(await setStatus("empty", "review", path)).toEqual({ updated: true });
    expect(await setStatus("nope", "published", path)).toEqual({ updated: false });
  });
});
