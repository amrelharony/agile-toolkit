/**
 * tool.hitl_quality.record_review needs what the page's Log needs
 * (lib/hitl/review), on both transports: at least one of feature, reviewer
 * or reason, besides the rating and agreement its schema requires. It used
 * to store a review with none of them, a row the page would never save and
 * that can't be traced back (audit E16 note; "agent and MCP actions skip
 * the UI's rules").
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HitlReview } from "@/lib/stores/workspace-types";

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { REVIEW_CONTEXT_MESSAGE } from "@/lib/hitl/review";

import "@/lib/actions/tools/hitl-quality";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
type Path = "handler" | "mcpHandler";

const record = (params: Record<string, unknown>, path: Path) => {
  const action = registry.get("tool.hitl_quality.record_review")!;
  return action[path]!(action.paramsSchema.parse(params), ctx) as Promise<Record<string, unknown>>;
};

const stored = (path: Path): HitlReview[] =>
  path === "handler"
    ? (useWorkspaceStore.getState().hitlReviews ?? [])
    : (Array.from(rows.values()) as HitlReview[]);

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ hitlReviews: [] });
});

describe.each<Path>(["handler", "mcpHandler"])("tool.hitl_quality.record_review (%s)", (path) => {
  it("refuses a review that names no feature, reviewer or reason", async () => {
    for (const blank of [{}, { feature: "  ", reviewer: "", reason: " \n " }]) {
      expect(await record({ rating: 2, agreedWithModel: false, ...blank }, path)).toEqual({
        added: false,
        reason: "no_context",
        message: REVIEW_CONTEXT_MESSAGE,
      });
    }
    expect(stored(path)).toEqual([]);
  });

  it("saves one that names any of them, trimmed, blanks dropped", async () => {
    const r = await record(
      { rating: 4, agreedWithModel: true, feature: " ", reason: "  Off-topic answer  " },
      path
    );
    expect(r).toEqual({ added: true, id: r.id });
    expect(stored(path)).toMatchObject([
      { id: r.id, rating: 4, agreedWithModel: true, reason: "Off-topic answer" },
    ]);
    expect(stored(path)[0].feature).toBeUndefined();
  });

  it("still requires the rating and the agreement", () => {
    expect(() => record({ feature: "Summaries", agreedWithModel: true }, path)).toThrow();
    expect(() => record({ feature: "Summaries", rating: 3 }, path)).toThrow();
  });
});
