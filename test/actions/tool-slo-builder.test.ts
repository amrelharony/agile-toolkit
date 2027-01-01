/**
 * tool.slo_builder.* coverage (singleton doc, S7).
 *
 *   1. registration — list_state/compute read (compute is pure); add_slo/
 *      record_burn write + mcpHandler.
 *   2. compute_error_budget — (1-target)*windowDays*24*60.
 *   3. add_slo + record_burn + list_state — per-SLO budget/burn math.
 *   4. record_burn refuses an unknown sloId and a day still to come.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { todayLocalISO } from "@/lib/utils/formatters";

import "@/lib/actions/tools/slo-builder";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.slo_builder — registration", () => {
  it("read/write categories + compute is pure", () => {
    expect(registry.get("tool.slo_builder.list_state")?.category).toBe("read");
    expect(registry.get("tool.slo_builder.compute_error_budget")?.category).toBe("read");
    expect(registry.get("tool.slo_builder.compute_error_budget")?.mcpHandler).toBeUndefined();
    for (const verb of ["add_slo", "record_burn"]) {
      expect(registry.get(`tool.slo_builder.${verb}`)?.category).toBe("write");
      expect(registry.get(`tool.slo_builder.${verb}`)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(`tool.slo_builder.${verb}`)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.slo_builder.compute_error_budget", () => {
  it("computes allowed error minutes", async () => {
    const r = (await registry
      .get("tool.slo_builder.compute_error_budget")!
      .handler({ target: 0.99, windowDays: 30 }, ctx())) as { budgetMinutes: number };
    expect(r.budgetMinutes).toBe(432); // 0.01 * 30 * 24 * 60
  });
});

describe("tool.slo_builder.list_state: the largest incident", () => {
  // 99.9% over 30 days: a budget of 43.2 min.
  const biggest = async (errorMinutes: number) => {
    const slo = { id: "s1", name: "Pay", sliDescription: "2xx", target: 0.999, windowDays: 30 };
    const burns = [{ id: "b1", sloId: "s1", date: todayLocalISO(), errorMinutes }];
    useWorkspaceStore.setState({ sloBuilders: [{ id: "sloBuilder:current", slos: [slo], burns }] });
    const r = (await registry.get("tool.slo_builder.list_state")!.handler({}, ctx())) as {
      perSlo: { largestIncident: { budgetPct: number; review: boolean } }[];
    };
    return r.perSlo[0].largestIncident;
  };

  it("asks for a review exactly when the page does", async () => {
    // 19.9% rounded to 20 sent the agent to an incident the page doesn't name.
    expect(await biggest(8.6)).toMatchObject({ budgetPct: 19.9, review: false });
    expect(await biggest(8.7)).toMatchObject({ budgetPct: 20.1, review: true });
  });
});

describe("tool.slo_builder.add_slo + record_burn + list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ sloBuilders: [] }));

  it("tracks per-SLO budget and burn", async () => {
    const added = (await registry
      .get("tool.slo_builder.add_slo")!
      .handler(
        { name: "API uptime", sliDescription: "2xx ratio", target: 0.99, windowDays: 30 },
        ctx()
      )) as {
      added: boolean;
      id: string;
    };
    expect(added.added).toBe(true);

    await registry
      .get("tool.slo_builder.record_burn")!
      .handler({ sloId: added.id, errorMinutes: 100 }, ctx());

    const r = (await registry.get("tool.slo_builder.list_state")!.handler({}, ctx())) as {
      sloCount: number;
      burnCount: number;
      perSlo: {
        sloId: string;
        budgetMinutes: number;
        burnedMinutes: number;
        budgetRemainingMinutes: number;
        budgetBurnedPct: number;
      }[];
    };
    expect(r.sloCount).toBe(1);
    expect(r.burnCount).toBe(1);
    expect(r.perSlo[0].budgetMinutes).toBe(432);
    expect(r.perSlo[0].burnedMinutes).toBe(100);
    expect(r.perSlo[0].budgetRemainingMinutes).toBe(332);
    expect(r.perSlo[0].budgetBurnedPct).toBe(0.23); // 100/432
  });

  it("a zero budget (target 1) reads all burned once a minute is logged, as the page says", async () => {
    // It read 0, i.e. nothing burned, while the page read "Budget burned".
    const list = async () =>
      (
        (await registry.get("tool.slo_builder.list_state")!.handler({}, ctx())) as {
          perSlo: { budgetMinutes: number; burnedMinutes: number; budgetBurnedPct: number }[];
        }
      ).perSlo[0];
    const added = (await registry
      .get("tool.slo_builder.add_slo")!
      .handler({ name: "ledger", sliDescription: "2xx", target: 1, windowDays: 30 }, ctx())) as {
      id: string;
    };
    expect(await list()).toMatchObject({ budgetMinutes: 0, burnedMinutes: 0, budgetBurnedPct: 0 });

    await registry
      .get("tool.slo_builder.record_burn")!
      .handler({ sloId: added.id, errorMinutes: 0.5 }, ctx());
    expect(await list()).toMatchObject({
      budgetMinutes: 0,
      burnedMinutes: 0.5,
      budgetBurnedPct: 1,
    });
    expect(registry.get("tool.slo_builder.list_state")?.description).toMatch(
      /zero budget \(target 1\) it is 1 once any minute is burned/
    );
  });

  it("refuses a burn against an unknown SLO", async () => {
    await registry
      .get("tool.slo_builder.add_slo")!
      .handler({ name: "x", sliDescription: "y", target: 0.99, windowDays: 30 }, ctx());
    const r = (await registry
      .get("tool.slo_builder.record_burn")!
      .handler({ sloId: "ghost", errorMinutes: 10 }, ctx())) as { added: boolean };
    expect(r.added).toBe(false);
  });

  it("refuses a burn on a day still to come, as the page does", async () => {
    const { id } = (await registry
      .get("tool.slo_builder.add_slo")!
      .handler({ name: "x", sliDescription: "y", target: 0.99, windowDays: 30 }, ctx())) as {
      id: string;
    };
    const action = registry.get("tool.slo_builder.record_burn")!;
    expect(
      await action.handler({ sloId: id, errorMinutes: 10, date: "2999-01-01" }, ctx())
    ).toEqual({ added: false, reason: "future_date" });
    expect(useWorkspaceStore.getState().sloBuilders?.[0].burns).toEqual([]);
    expect(
      await action.handler({ sloId: id, errorMinutes: 10, date: "2026-09-01" }, ctx())
    ).toMatchObject({ added: true });
  });
});

describe("tool.slo_builder reads the rolling window, as the page does", () => {
  const run = (verb: string, params: Record<string, unknown>) =>
    registry.get(`tool.slo_builder.${verb}`)!.handler(params, ctx());

  it("refuses more than a day of effective minutes and gives short periods their own rate", async () => {
    useWorkspaceStore.setState({sloBuilders:[]});
    const { id } = (await run("add_slo", {
      name: "API",
      sliDescription: "2xx",
      target: 0.99,
      windowDays: 1,
    })) as { id: string };
    const burn = (errorMinutes: number) => run("record_burn", { sloId: id, errorMinutes });
    expect(await burn(1500)).toMatchObject({ added: false, reason: "daily_limit" });
    expect(await burn(1440)).toMatchObject({ added: true });
    expect(await burn(0.1)).toMatchObject({ added: false, reason: "daily_limit" });
    expect(await run("list_state", {})).toMatchObject({
      perSlo: [{ burnRate7d: null, recentDays: 1, recentBurnRate: 100 }],
    });
  });

  it("REGRESSION: burns older than the window no longer count", async () => {
    useWorkspaceStore.setState({
      sloBuilders: [
        {
          id: "sloBuilder:current",
          slos: [{ id: "s", name: "API", sliDescription: "2xx", target: 0.99, windowDays: 30 }],
          burns: [{ id: "old", sloId: "s", date: "2020-01-01", errorMinutes: 400 }],
        },
      ],
    });
    await run("record_burn", { sloId: "s", errorMinutes: 100 });
    const { perSlo } = (await run("list_state", {})) as { perSlo: Record<string, unknown>[] };
    expect(perSlo[0]).toMatchObject({
      burnedMinutes: 100,
      budgetRemainingMinutes: 332,
      burnedMinutesAllTime: 500,
      burnRate7d: 0.99, // 100 ÷ 7 days, against 14.4 a day
      burnRateWindow: 0.23,
      runsOutOn: null,
      recoversOn: null,
    });
  });

  it("refuses a date no window could ever count", () => {
    const schema = registry.get("tool.slo_builder.record_burn")!.paramsSchema;
    const at = (date: string) => schema.safeParse({ sloId: "s", errorMinutes: 1, date }).success;
    expect([at("2026-12-01"), at("yesterday"), at("2026-02-31")]).toEqual([true, false, false]);
  });
});
