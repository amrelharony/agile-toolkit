import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ rows: new Map<string, unknown>() }));
vi.mock("@/lib/actions/server-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/actions/server-store")>()),
  serverListEntities: async () => Array.from(server.rows.values()),
  serverGetEntity: async (_u: string, _kind: string, id: string) => server.rows.get(id) ?? null,
  serverUpsertEntity: async (_u: string, _kind: string, e: { id: string }) => {
    server.rows.set(e.id, e);
  },
}));

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { LLMEval } from "@/lib/stores/workspace-types";

import "@/lib/actions/tools/llm-eval-tracker";
import "@/lib/actions/workspace";

/** AI-7: a run on a few hand-graded answers counts for the share of the dataset it covers. */

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const call = <T>(name: string, params: unknown) =>
  registry.get(`tool.llm_eval_tracker.${name}`)!.handler(params as never, ctx()) as Promise<T>;

const run = (id: string, score: number, cases?: number, model = "gpt-4.1"): LLMEval => ({
  id,
  model,
  dataset: "refunds-v2",
  promptVersion: "refund@1.3.0",
  score,
  cases,
  recordedAt: new Date(Date.now() - (10 - Number(id)) * 86_400_000).toISOString(),
});

type Avg = { avgScore: number; count: number };

describe("LLM Eval Tracker agent: runs are weighed by their test cases (AI-7)", () => {
  beforeEach(() => {
    server.rows.clear();
    useWorkspaceStore.setState({ llmEvals: [] });
  });

  it("list_state: 82% on 200 cases and three good answers average 82.3% everywhere", async () => {
    useWorkspaceStore.setState({ llmEvals: [run("1", 0.82, 200), run("2", 1, 3)] });
    const r = await call<{
      byModel: Record<string, Avg>;
      byDataset: Record<string, Avg>;
      byPromptVersion: Record<string, Avg>;
    }>("list_state", {});
    for (const bucket of [
      r.byModel["gpt-4.1"],
      r.byDataset["refunds-v2"],
      r.byPromptVersion["refund@1.3.0"],
    ]) {
      expect(bucket.avgScore).toBeCloseTo((0.82 * 200 + 3) / 203, 10);
      expect(bucket.count).toBe(2);
    }
  });

  it("compare_models: one lucky answer doesn't put a model on top", async () => {
    useWorkspaceStore.setState({
      llmEvals: [run("1", 0.85, 200), run("2", 0.8, 200, "small"), run("3", 1, 2, "small")],
    });
    const { models } = await call<{ models: { model: string; avgScore: number }[] }>(
      "compare_models",
      { dataset: "refunds-v2" }
    );
    expect(models.map((m) => m.model)).toEqual(["gpt-4.1", "small"]);
    expect(models[1].avgScore).toBeCloseTo((0.8 * 200 + 2) / 202, 10);
  });

  it("latestScore is a full run's, not of three answers graded after it", async () => {
    type State = { byModel: Record<string, { latestScore: number }> };
    const latest = async () => [
      (await call<State>("list_state", {})).byModel["gpt-4.1"].latestScore,
      (
        await call<{ models: { latestScore: number }[] }>("compare_models", {
          dataset: "refunds-v2",
        })
      ).models[0].latestScore,
    ];
    const byHand = (id: string, score: number) => ({ ...run(id, score, 3), gradedByHand: true });
    useWorkspaceStore.setState({
      llmEvals: [run("1", 0.85, 200), run("2", 0.8, 200), byHand("3", 0)],
    });
    expect(await latest()).toEqual([0.8, 0.8]);
    // With nothing but graded answers, the last ones are the latest there is.
    useWorkspaceStore.setState({ llmEvals: [byHand("1", 1), byHand("2", 0.5)] });
    expect(await latest()).toEqual([0.5, 0.5]);
  });

  it("compute_trend: a few answers graded 0 aren't a model going down", async () => {
    const full = [1, 2, 3, 4].map((i) => run(String(i), 0.8, 200));
    const trend = async (evals: LLMEval[]) =>
      (
        await call<{ byModel: Record<string, { trend: string; sampleSize: number }> }>(
          "compute_trend",
          { evals }
        )
      ).byModel["gpt-4.1"];
    expect(await trend([...full, run("5", 0, 3)])).toMatchObject({ trend: "flat", sampleSize: 4 });
    // The same score on a full run is a real drop.
    expect(await trend([...full, run("5", 0, 200)])).toMatchObject({ trend: "down" });
  });

  it("compute_trend: one run on 1,000 cases doesn't hide a drop over ten runs of 200", async () => {
    // One a day, the older first; the large one is five days older still.
    const scores = [0.8, 0.81, 0.79, 0.8, 0.82, 0.8, 0.6, 0.61, 0.59, 0.6];
    const runs = scores.map((score, i) => run(String(i), score, 200));
    const large = run("-5", 0.8, 1000);
    const { byModel } = await call<{ byModel: Record<string, { trend: string }> }>(
      "compute_trend",
      { evals: [large, ...runs] }
    );
    expect(byModel["gpt-4.1"]).toMatchObject({ trend: "down", sampleSize: 11 });
  });

  it("compare_models: two graded answers don't lead, and each row says what it rests on", async () => {
    const two = { ...run("9", 1, 2, "gpt-5-mini"), gradedByHand: true };
    const evals = [...["1", "2", "3", "4", "5"].map((id) => run(id, 0.86, 200)), two];
    useWorkspaceStore.setState({ llmEvals: evals });
    const expected = {
      models: [
        {
          model: "gpt-4.1",
          avgScore: 0.86,
          cases: 200,
          fullRuns: 5,
          sampleSize: 5,
          latestScore: 0.86,
        },
        { model: "gpt-5-mini", avgScore: 1, cases: 2, fullRuns: 0, sampleSize: 1, latestScore: 1 },
      ],
    };
    const result = await call<typeof expected>("compare_models", { dataset: "refunds-v2" });
    expect({
      models: result.models.map((m) => ({ ...m, avgScore: Math.round(m.avgScore * 1e9) / 1e9 })),
    }).toEqual(expected);

    // The buckets of list_state say it too.
    const { byModel } = await call<{ byModel: Record<string, unknown> }>("list_state", {});
    expect(byModel["gpt-5-mini"]).toMatchObject({ avgScore: 1, cases: 2, fullRuns: 0 });
    expect(byModel["gpt-4.1"]).toMatchObject({ cases: 200, fullRuns: 5 });
  });

  it("compare_models: a team that grades by hand gets the average of its answers", async () => {
    // 30 old rows, one per answer, then ten sittings of 8 with 2 right each.
    const old = Array.from({ length: 30 }, (_, i) => run(String(i - 30), i % 10 === 0 ? 0 : 1));
    const sittings = Array.from({ length: 10 }, (_, i) => ({
      ...run(String(i), 0.25, 8),
      gradedByHand: true,
    }));
    useWorkspaceStore.setState({ llmEvals: [...old, ...sittings] });
    const { models } = await call<{ models: { avgScore: number }[] }>("compare_models", {
      dataset: "refunds-v2",
    });
    expect(models[0]).toMatchObject({ cases: 8, fullRuns: 0, sampleSize: 40 });
    expect(models[0].avgScore).toBeCloseTo((27 + 20) / 110, 10);
  });

  it("workspace.llm_eval.create keeps the number of cases and who graded", async () => {
    const entity = { ...run("7", 0.8, 5), gradedByHand: true };
    const create = registry.get("workspace.llm_eval.create")!;
    // What an agent sends goes through the schema, which drops fields it doesn't know.
    const params = create.paramsSchema.parse({ entity });
    await create.handler(params as never, ctx());
    expect(useWorkspaceStore.getState().llmEvals).toMatchObject([{ cases: 5, gradedByHand: true }]);
    await create.mcpHandler!(params as never, ctx());
    expect(Array.from(server.rows.values())).toMatchObject([{ cases: 5, gradedByHand: true }]);
    // And the leaderboard over MCP reads them.
    const compare = registry.get("tool.llm_eval_tracker.compare_models")!;
    expect(await compare.mcpHandler!({ dataset: "refunds-v2" } as never, ctx())).toMatchObject({
      models: [{ model: "gpt-4.1", cases: 5, fullRuns: 0 }],
    });
  });
});
