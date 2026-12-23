import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Audit V3 E13/T088 (review follow-up): the page flags a p95 latency budget
 * of 0 ms or less and tool.ai_feature_spec.update_spec refuses it, but the
 * generic workspace.ai_feature_spec.create / .update still saved "-40". They
 * now refuse it too, by the same rule (lib/ai-feature-spec/latency), in the
 * browser and over MCP. An update that leaves the stored budget alone goes
 * through, so a spec saved with one before this rule can still be edited.
 */

const rows = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverGetEntity: vi.fn(async (_u: string, kind: string, id: string) =>
      rows.has(`${kind}/${id}`) ? rows.get(`${kind}/${id}`) : null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, entity: { id: string }) => {
      rows.set(`${kind}/${entity.id}`, entity);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AiFeatureSpec } from "@/lib/stores/workspace-types";
import "@/lib/actions/workspace/index";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const KIND = "workspace:aiFeatureSpec";
const spec = (latencyBudgetMs: string, id = "spec1"): AiFeatureSpec =>
  ({
    id,
    featureName: "Summaries",
    problem: "",
    modelChoice: "",
    evalCriteria: "",
    fallback: "",
    latencyBudgetMs,
    hallucinationTolerance: "",
    costBudget: "",
    humanLoop: "",
    rolloutPlan: "",
    successMetric: "",
  }) as AiFeatureSpec;

const create = registry.get("workspace.ai_feature_spec.create")!;
const update = registry.get("workspace.ai_feature_spec.update")!;
const stored = () => useWorkspaceStore.getState().aiFeatureSpecs ?? [];

beforeEach(() => {
  rows.clear();
  useWorkspaceStore.setState({ aiFeatureSpecs: [] });
});

describe("workspace.ai_feature_spec refuses a latency budget of 0 ms or less", () => {
  it("create refuses -40 and 0, in the browser and over MCP, and saves nothing", async () => {
    for (const budget of ["-40", "0", " −5 ms"]) {
      await expect(create.handler({ entity: spec(budget) }, ctx)).rejects.toThrow(
        /invalid_latency: Latency budget must be more than 0 ms/
      );
      await expect(create.mcpHandler!({ entity: spec(budget) }, ctx)).rejects.toThrow(
        /invalid_latency:/
      );
    }
    expect(stored()).toEqual([]);
    expect(rows.size).toBe(0);
  });

  it("update refuses a budget changed to -40, on both paths", async () => {
    useWorkspaceStore.getState().upsertAiFeatureSpec(spec("1500"));
    rows.set(`${KIND}/spec1`, spec("1500"));
    const params = { id: "spec1", patch: { latencyBudgetMs: "-40" } };
    await expect(update.handler(params, ctx)).rejects.toThrow(/invalid_latency:/);
    await expect(update.mcpHandler!(params, ctx)).rejects.toThrow(/invalid_latency:/);
    expect(stored()[0].latencyBudgetMs).toBe("1500");
    expect((rows.get(`${KIND}/spec1`) as AiFeatureSpec).latencyBudgetMs).toBe("1500");
  });

  it("(control) a positive or wordy budget saves, and an older -40 doesn't block other edits", async () => {
    await create.handler({ entity: spec("1500 ms") }, ctx);
    await create.handler({ entity: spec("under 2 s", "spec2") }, ctx);
    expect(stored().map((s) => s.latencyBudgetMs)).toEqual(["1500 ms", "under 2 s"]);

    useWorkspaceStore.getState().upsertAiFeatureSpec(spec("-40", "old"));
    await update.handler({ id: "old", patch: { featureName: "Renamed" } }, ctx);
    expect(stored().find((s) => s.id === "old")?.featureName).toBe("Renamed");
  });
});
