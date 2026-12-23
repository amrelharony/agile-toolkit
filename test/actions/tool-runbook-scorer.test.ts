/**
 * tool.runbook_scorer.* coverage (singleton doc, S8).
 *
 *   1. registration — list_state read; add/score/remove write + hardening.
 *   2. add_runbook + list_state — total + avgHygiene (mean of raw hygiene over
 *      fully scored runbooks); a runbook added without scores stays unscored,
 *      never 3 / 3 / untested (audit E20/T062).
 *   3. score_runbook — partial update; unknown id → {updated:false}; null
 *      clears an answer back to not scored.
 *   4. remove_runbook — removes; unknown id → {removed:false}.
 *
 * Hygiene = (freshness + completeness + (testedRecently ? 5 : 1)) / 3, matching
 * runbook-scorer-client.tsx so the agent's read mirrors the UI.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry, zodToJsonSchema } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/runbook-scorer";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.runbook_scorer — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.runbook_scorer.list_state")?.category).toBe("read");
    for (const verb of ["add_runbook", "score_runbook", "remove_runbook"]) {
      expect(registry.get(`tool.runbook_scorer.${verb}`)?.category).toBe("write");
      expect(registry.get(`tool.runbook_scorer.${verb}`)?.mcpHandler).toBeTypeOf("function");
      expect(registry.get(`tool.runbook_scorer.${verb}`)?.requiresConfirmation).toBe(false);
    }
  });
});

describe("tool.runbook_scorer — add/score/remove/list", () => {
  beforeEach(() => useWorkspaceStore.setState({ runbookScorers: [] }));

  it("has no average before any runbook is scored", async () => {
    const r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as {
      total: number;
      scoredCount: number;
      avgHygiene: number | null;
    };
    expect(r).toMatchObject({ total: 0, scoredCount: 0, avgHygiene: null });
  });

  it("adds runbooks, averages hygiene, scores by id, and removes", async () => {
    const a = (await registry
      .get("tool.runbook_scorer.add_runbook")!
      .handler(
        { name: "Deploy rollback", freshness: 4, completeness: 4, testedRecently: true },
        ctx()
      )) as { added: boolean; id: string };
    await registry
      .get("tool.runbook_scorer.add_runbook")!
      .handler(
        { name: "DB failover", freshness: 2, completeness: 2, testedRecently: false },
        ctx()
      );

    let r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as {
      exists: boolean;
      total: number;
      scoredCount: number;
      avgHygiene: number | null;
    };
    expect(r.exists).toBe(true);
    expect(r.total).toBe(2);
    // A=(4+4+5)/3=4.333…, B=(2+2+1)/3=1.666…, mean=3.0
    expect(r.avgHygiene).toBe(3);

    // No scores given: stored unscored (no 3 / 3 / untested), left out of the average.
    const d = (await registry
      .get("tool.runbook_scorer.add_runbook")!
      .handler({ name: "Cache purge" }, ctx())) as { id: string };
    r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as typeof r;
    expect(r.total).toBe(3);
    expect(r.scoredCount).toBe(2);
    expect(r.avgHygiene).toBe(3);
    const stored = useWorkspaceStore
      .getState()
      .runbookScorers?.[0].runbooks.find((x) => x.id === d.id);
    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty("freshness");
    expect(stored).not.toHaveProperty("completeness");
    expect(stored).not.toHaveProperty("testedRecently");

    // Partly scored is still unscored; all three answers make it count.
    await registry
      .get("tool.runbook_scorer.score_runbook")!
      .handler({ runbookId: d.id, freshness: 5, completeness: 3 }, ctx());
    r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as typeof r;
    expect(r.scoredCount).toBe(2);
    await registry
      .get("tool.runbook_scorer.score_runbook")!
      .handler({ runbookId: d.id, testedRecently: true }, ctx());
    r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as typeof r;
    expect(r.scoredCount).toBe(3);
    // (4.333 + 1.667 + 4.333) / 3 = 3.44
    expect(r.avgHygiene).toBe(3.44);

    // score A to a perfect runbook → hygiene 5
    const ok = (await registry
      .get("tool.runbook_scorer.score_runbook")!
      .handler(
        { runbookId: a.id, freshness: 5, completeness: 5, testedRecently: true },
        ctx()
      )) as { updated: boolean };
    expect(ok.updated).toBe(true);

    const bad = (await registry
      .get("tool.runbook_scorer.score_runbook")!
      .handler({ runbookId: "nope", freshness: 5 }, ctx())) as { updated: boolean };
    expect(bad.updated).toBe(false);

    // remove the runbook added without scores
    const rm = (await registry
      .get("tool.runbook_scorer.remove_runbook")!
      .handler({ runbookId: d.id }, ctx())) as { removed: boolean };
    expect(rm.removed).toBe(true);
    const rmBad = (await registry
      .get("tool.runbook_scorer.remove_runbook")!
      .handler({ runbookId: d.id }, ctx())) as { removed: boolean };
    expect(rmBad.removed).toBe(false);

    r = (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as typeof r;
    expect(r.total).toBe(2);
  });

  it("score_runbook takes null to clear an answer back to not scored", async () => {
    const score = registry.get("tool.runbook_scorer.score_runbook")!;
    // The schema agents get takes null for each answer.
    expect(
      score.paramsSchema.safeParse({
        runbookId: "x",
        freshness: null,
        completeness: null,
        testedRecently: null,
      }).success
    ).toBe(true);
    const props = zodToJsonSchema(score.paramsSchema).properties as Record<string, unknown>;
    for (const field of ["freshness", "completeness", "testedRecently"]) {
      expect(JSON.stringify(props[field])).toContain('"null"');
    }

    const { id } = (await registry
      .get("tool.runbook_scorer.add_runbook")!
      .handler(
        { name: "Deploy rollback", freshness: 4, completeness: 4, testedRecently: true },
        ctx()
      )) as { id: string };
    const stored = () => useWorkspaceStore.getState().runbookScorers?.[0].runbooks[0];
    const state = async () =>
      (await registry.get("tool.runbook_scorer.list_state")!.handler({}, ctx())) as {
        scoredCount: number;
        avgHygiene: number | null;
      };
    expect(await state()).toMatchObject({ scoredCount: 1 });

    const res = await score.handler({ runbookId: id, freshness: null }, ctx());
    expect(res).toEqual({ updated: true });
    expect(stored()).not.toHaveProperty("freshness");
    // A field left out keeps its answer.
    expect(stored()).toMatchObject({ completeness: 4, testedRecently: true });
    expect(await state()).toMatchObject({ scoredCount: 0, avgHygiene: null });

    await score.handler({ runbookId: id, completeness: null, testedRecently: null }, ctx());
    expect(stored()).not.toHaveProperty("completeness");
    expect(stored()).not.toHaveProperty("testedRecently");
  });
});
