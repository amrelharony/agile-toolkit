/**
 * tool.devex_survey.* coverage (singleton doc, S7).
 *
 *   1. registration — list_state read; record_response write + mcpHandler.
 *   2. record_response + list_state — per-metric averages.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

import "@/lib/actions/tools/devex-survey";

function ctx() {
  return { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
}

describe("tool.devex_survey — registration", () => {
  it("read/write categories + write hardening", () => {
    expect(registry.get("tool.devex_survey.list_state")?.category).toBe("read");
    expect(registry.get("tool.devex_survey.record_response")?.category).toBe("write");
    expect(registry.get("tool.devex_survey.record_response")?.mcpHandler).toBeTypeOf("function");
    expect(registry.get("tool.devex_survey.record_response")?.requiresConfirmation).toBe(false);
  });
});

describe("tool.devex_survey.record_response + list_state", () => {
  beforeEach(() => useWorkspaceStore.setState({ devexSurveys: [] }));

  it("averages the 3 metrics", async () => {
    await registry
      .get("tool.devex_survey.record_response")!
      .handler({ flowState: 4, feedbackLoops: 2, cognitiveLoad: 3 }, ctx());
    await registry
      .get("tool.devex_survey.record_response")!
      .handler({ flowState: 2, feedbackLoops: 4, cognitiveLoad: 1 }, ctx());

    const r = (await registry.get("tool.devex_survey.list_state")!.handler({}, ctx())) as {
      total: number;
      averages: { flowState: number; feedbackLoops: number; cognitiveLoad: number };
    };
    expect(r.total).toBe(2);
    expect(r.averages.flowState).toBe(3); // (4+2)/2
    expect(r.averages.feedbackLoops).toBe(3); // (2+4)/2
    expect(r.averages.cognitiveLoad).toBe(2); // (3+1)/2
  });

  it("refuses a day in the future, which would become the latest round", async () => {
    const action = registry.get("tool.devex_survey.record_response")!;
    const answers = { flowState: 4, feedbackLoops: 2, cognitiveLoad: 3 };
    expect(await action.handler({ ...answers, date: "2999-01-01" }, ctx())).toEqual({
      added: false,
      reason: "future_date",
    });
    expect(useWorkspaceStore.getState().devexSurveys).toEqual([]);
    const fits = (date: string) => action.paramsSchema.safeParse({ ...answers, date }).success;
    expect([fits("2026-09-01"), fits("2026-02-30"), fits("next week")]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("reports the latest round and what changed since the one before", async () => {
    const add = (date: string, flowState: number) =>
      registry
        .get("tool.devex_survey.record_response")!
        .handler({ date, flowState, feedbackLoops: 3, cognitiveLoad: 3 }, ctx());
    for (const v of [1, 2, 2, 1, 2]) await add("2026-06-01", v);
    for (const v of [4, 4, 5, 4, 3]) await add("2026-09-01", v);
    const r = await registry.get("tool.devex_survey.list_state")!.handler({}, ctx());
    expect(r).toMatchObject({
      averages: { flowState: 2.8 },
      rounds: 2,
      latestRound: { from: "2026-09-01", answers: 5, averages: { flowState: 4 } },
      previousRound: { averages: { flowState: 1.6 } },
      changes: { flowState: { reading: "better" }, cognitiveLoad: { by: 0, reading: "unclear" } },
    });
  });
});
