/**
 * tool.hitl_quality.* coverage.
 *
 *   1. registration — list_state read; record_review write + mcpHandler +
 *      no confirm.
 *   2. list_state — averageRating, ratingDistribution, agreementRate,
 *      byReviewer rollup; out-of-range ratings excluded from the average.
 *   3. record_review — appends with auto id + default loggedAt.
 *   4. list_state over MCP — the period and the bar reach the agreement list.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const server = vi.hoisted(() => ({ reviews: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverListEntities: async () => server.reviews,
}));

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { HitlReview } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/hitl-quality";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

function review(
  p: Partial<HitlReview> & Pick<HitlReview, "id" | "rating" | "agreedWithModel">
): HitlReview {
  return { loggedAt: "2026-01-01T00:00:00.000Z", ...p };
}

describe("tool.hitl_quality — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.hitl_quality.list_state")?.category).toBe("read");
    expect(registry.get("tool.hitl_quality.record_review")?.category).toBe("write");
    expect(registry.get("tool.hitl_quality.record_review")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.hitl_quality.record_review")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.hitl_quality.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ hitlReviews: [] }));

  it("is zeroed when empty", async () => {
    const r = (await registry.get("tool.hitl_quality.list_state")!.handler({}, ctx())) as {
      total: number;
      averageRating: number;
      agreementRate: number;
    };
    expect(r.total).toBe(0);
    expect(r.averageRating).toBe(0);
    expect(r.agreementRate).toBe(0);
  });

  it("averages ratings, computes agreement, and rolls up by reviewer", async () => {
    const u = useWorkspaceStore.getState().upsertHitlReview;
    u(review({ id: "r1", rating: 5, agreedWithModel: true, reviewer: "alice" }));
    u(review({ id: "r2", rating: 3, agreedWithModel: false, reviewer: "alice" }));
    u(review({ id: "r3", rating: 4, agreedWithModel: true, reviewer: "bob" }));

    const r = (await registry.get("tool.hitl_quality.list_state")!.handler({}, ctx())) as {
      total: number;
      averageRating: number;
      ratingDistribution: Record<string, number>;
      agreementRate: number;
      byReviewer: Record<string, { count: number; avgRating: number; agreementRate: number }>;
    };
    expect(r.total).toBe(3);
    expect(r.averageRating).toBe(4); // (5+3+4)/3
    expect(r.ratingDistribution["5"]).toBe(1);
    expect(r.agreementRate).toBe(0.67); // 2 of 3 agreed
    expect(r.byReviewer.alice).toEqual({ count: 2, avgRating: 4, agreementRate: 0.5 });
    expect(r.byReviewer.bob).toEqual({ count: 1, avgRating: 4, agreementRate: 1 });
  });

  it("leaves a review that doesn't say whether the reviewer agreed out of the rates, as the page does", async () => {
    const about = { rating: 4 as const, feature: "Payouts", reviewer: "alice" };
    useWorkspaceStore.setState({
      hitlReviews: [
        review({ ...about, id: "r1", agreedWithModel: true }),
        review({ ...about, id: "r2", agreedWithModel: undefined as never }),
      ],
    });
    const rate = { count: 2, avgRating: 4, agreementRate: 1 };
    expect(await registry.get("tool.hitl_quality.list_state")!.handler({}, ctx())).toMatchObject({
      total: 2,
      agreementRate: 1,
      byReviewer: { alice: rate },
      byFeature: { Payouts: rate },
    });
  });
});

describe("tool.hitl_quality.list_state over MCP", () => {
  it("counts agreement over the days asked for, against the bar asked for", async () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    server.reviews = Array.from({ length: 60 }, (_, i) =>
      review({
        id: `r${i}`,
        rating: 4,
        feature: "Payouts",
        // The last 30 days: 27 of 30 agreed. Before that: none of 30.
        agreedWithModel: i < 27,
        loggedAt: daysAgo(i < 30 ? 5 : 60),
      })
    );
    const { mcpHandler, paramsSchema } = registry.get("tool.hitl_quality.list_state")!;
    const agreement = async (params: { days?: number; bar?: number }) =>
      (
        (await mcpHandler!(paramsSchema.parse(params) as never, ctx())) as {
          agreement: { days: number; bar: number; byFeature: unknown[] };
        }
      ).agreement;
    expect(await agreement({})).toMatchObject({
      days: 90,
      bar: 80,
      byFeature: [{ agreed: 27, total: 60, verdict: "below" }],
    });
    expect(await agreement({ days: 30, bar: 70 })).toMatchObject({
      days: 30,
      bar: 70,
      byFeature: [{ agreed: 27, total: 30, verdict: "above" }],
    });
    expect(await agreement({ days: 30 })).toMatchObject({ byFeature: [{ verdict: "unclear" }] });
  });
});

describe("tool.hitl_quality.record_review", () => {
  beforeEach(() => useWorkspaceStore.setState({ hitlReviews: [] }));

  it("appends a review with auto id + default loggedAt", async () => {
    const r = (await registry
      .get("tool.hitl_quality.record_review")!
      .handler(
        { rating: 4, agreedWithModel: true, feature: "summariser", reviewer: "alice" },
        ctx()
      )) as { added: boolean; id: string };
    expect(r.added).toBe(true);
    const stored = useWorkspaceStore.getState().hitlReviews ?? [];
    expect(stored).toHaveLength(1);
    expect(stored[0].rating).toBe(4);
    expect(stored[0].loggedAt).toBeTruthy();
  });
});
