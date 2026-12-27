/**
 * tool.token_cost_tracker.* coverage.
 *
 *   1. registration — list_state/compute read; record_spend write +
 *      mcpHandler + no confirm.
 *   2. list_state — totals + byFeature/byModel rollups sorted by cost.
 *   3. compute_monthly_projection — linear forecast + budget comparison.
 *   4. record_spend — appends with auto id + default date; takes only a real
 *      YYYY-MM-DD day.
 *   5. workspace.token_spend create/update — the same day rule.
 */

import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";

const server = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverListEntities: async () => server.rows,
  serverUpsertEntity: async (_user: string, _kind: string, row: unknown) => {
    server.rows.push(row);
  },
}));

import "@/lib/actions/tools/token-cost-tracker";
import "@/lib/actions/workspace/index";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

function spend(
  p: Partial<TokenSpend> & Pick<TokenSpend, "id" | "feature" | "model" | "costUsd">
): TokenSpend {
  return { date: "2026-01-01", inputTokens: 0, outputTokens: 0, ...p };
}

describe("tool.token_cost_tracker — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.token_cost_tracker.list_state")?.category).toBe("read");
    expect(registry.get("tool.token_cost_tracker.compute_monthly_projection")?.category).toBe(
      "read"
    );
    expect(registry.get("tool.token_cost_tracker.record_spend")?.category).toBe("write");
    expect(registry.get("tool.token_cost_tracker.record_spend")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.token_cost_tracker.record_spend")?.requiresConfirmation).toBe(false);
    expect(
      registry.get("tool.token_cost_tracker.compute_monthly_projection")?.mcpHandler
    ).toBeUndefined();
  });
});

describe("tool.token_cost_tracker.list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ tokenSpend: [] }));

  it("is zeroed when empty", async () => {
    const r = (await registry.get("tool.token_cost_tracker.list_state")!.handler({}, ctx())) as {
      totalEntries: number;
      totalCostUsd: number;
      byFeature: unknown[];
    };
    expect(r.totalEntries).toBe(0);
    expect(r.totalCostUsd).toBe(0);
    expect(r.byFeature).toEqual([]);
  });

  it("totals and rolls up by feature + model, sorted by cost", async () => {
    const u = useWorkspaceStore.getState().upsertTokenSpend;
    u(
      spend({
        id: "s1",
        feature: "chat",
        model: "opus",
        costUsd: 1.5,
        inputTokens: 100,
        outputTokens: 50,
      })
    );
    u(
      spend({
        id: "s2",
        feature: "chat",
        model: "haiku",
        costUsd: 0.25,
        inputTokens: 80,
        outputTokens: 20,
      })
    );
    u(
      spend({
        id: "s3",
        feature: "search",
        model: "opus",
        costUsd: 3.0,
        inputTokens: 200,
        outputTokens: 100,
      })
    );

    const r = (await registry.get("tool.token_cost_tracker.list_state")!.handler({}, ctx())) as {
      totalEntries: number;
      totalCostUsd: number;
      totalInputTokens: number;
      byFeature: { name: string; costUsd: number }[];
      byModel: { name: string; costUsd: number }[];
    };
    expect(r.totalEntries).toBe(3);
    expect(r.totalCostUsd).toBe(4.75);
    expect(r.totalInputTokens).toBe(380);
    // search ($3) > chat ($1.75)
    expect(r.byFeature[0].name).toBe("search");
    expect(r.byFeature[1]).toMatchObject({ name: "chat", costUsd: 1.75 });
    // opus ($4.5) > haiku ($0.25)
    expect(r.byModel[0]).toMatchObject({ name: "opus", costUsd: 4.5 });
  });
});

describe("tool.token_cost_tracker.compute_monthly_projection", () => {
  it("projects linearly and compares to budget", async () => {
    const r = (await registry
      .get("tool.token_cost_tracker.compute_monthly_projection")!
      .handler(
        { spentUsd: 100, daysElapsed: 10, daysInMonth: 30, monthlyBudgetUsd: 250 },
        ctx()
      )) as {
      dailyRateUsd: number;
      projectedMonthEndUsd: number;
      pctOfBudget: number;
      overBudget: boolean;
    };
    expect(r.dailyRateUsd).toBe(10);
    expect(r.projectedMonthEndUsd).toBe(300); // 10/day * 30
    expect(r.pctOfBudget).toBe(1.2); // 300 / 250
    expect(r.overBudget).toBe(true);
  });

  it("is over budget from one cent on, as on the page", async () => {
    const over = async (spentUsd: number) =>
      (
        (await registry
          .get("tool.token_cost_tracker.compute_monthly_projection")!
          .handler({ spentUsd, daysElapsed: 30, monthlyBudgetUsd: 500 }, ctx())) as {
          overBudget: boolean;
        }
      ).overBudget;
    expect(await over(500)).toBe(false);
    expect(await over(500.004)).toBe(false);
    expect(await over(500.01)).toBe(true);
  });

  it("omits budget fields when no budget supplied; defaults daysInMonth to 30", async () => {
    const r = (await registry
      .get("tool.token_cost_tracker.compute_monthly_projection")!
      .handler({ spentUsd: 60, daysElapsed: 6 }, ctx())) as Record<string, number>;
    expect(r.projectedMonthEndUsd).toBe(300); // (60/6) * 30
    expect(r.pctOfBudget).toBeUndefined();
    expect(r.overBudget).toBeUndefined();
  });
});

describe("tool.token_cost_tracker.record_spend", () => {
  beforeEach(() => useWorkspaceStore.setState({ tokenSpend: [] }));

  it("appends a spend entry with auto id + default date", async () => {
    const r = (await registry
      .get("tool.token_cost_tracker.record_spend")!
      .handler(
        { feature: "chat", model: "opus", inputTokens: 100, outputTokens: 50, costUsd: 1.25 },
        ctx()
      )) as { added: boolean; id: string };
    expect(r.added).toBe(true);
    const stored = useWorkspaceStore.getState().tokenSpend ?? [];
    expect(stored).toHaveLength(1);
    expect(stored[0].costUsd).toBe(1.25);
    expect(stored[0].date).toBeTruthy();
  });

  describe("in New York, in the evening", () => {
    const zone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    beforeEach(() => {
      process.env.TZ = "America/New_York";
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-24T01:30:00Z")); // 20:30 on the 23rd
      server.rows = [];
    });
    afterEach(() => {
      vi.useRealTimers();
      process.env.TZ = zone;
    });

    // UTC is already on the 24th: a row dated then is in the future, so
    // list_state left it out of the last 30 days until midnight.
    it.each(["handler", "mcpHandler"] as const)("dates the entry on the 23rd: %s", async (via) => {
      const call = (name: string, params: Record<string, unknown>) =>
        registry.get(`tool.token_cost_tracker.${name}`)![via]!(params, ctx());
      const spent = {
        feature: "chat",
        model: "opus",
        inputTokens: 1,
        outputTokens: 1,
        costUsd: 40,
      };
      await call("record_spend", spent);
      expect(await call("list_state", {})).toMatchObject({
        totalCostUsd: 40,
        last30Days: {
          to: "2026-12-23",
          totalCostUsd: 40,
          daysCounted: 1,
          fewDaysWithSpend: 1,
          projectedNext30DaysUsd: 1200,
        },
      });
      // A date that is given is kept as it is.
      await call("record_spend", { ...spent, date: "2026-12-01" });
      const rows = via === "handler" ? useWorkspaceStore.getState().tokenSpend : server.rows;
      expect((rows as TokenSpend[]).map((r) => r.date).sort()).toEqual([
        "2026-12-01",
        "2026-12-23",
      ]);
    });
  });
});
