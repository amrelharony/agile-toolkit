/**
 * Model Comparison's agent actions keep the page's measurement rules (audit
 * FLOW-07, T091; lib/metrics/model-entry), in the tab and over MCP:
 *
 *   - list_state never picks a value that breaks a rule (a negative price or
 *     p50, an eval score over 1, a p50 above its p95), nor a p50 whose p95
 *     breaks its own rule, and names those rows in `invalid`;
 *   - add_model refuses eval > 1 and a p95 below its p50, as it already
 *     refused negatives, with the page's messages;
 *   - workspace.model.create refuses any value that breaks a rule, and
 *     workspace.model.update one it sets, while an update that leaves a row
 *     stored before the rules alone still goes through.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverListEntities: vi.fn(),
    serverUpsertEntity: vi.fn(async () => {}),
    serverGetEntity: vi.fn(async () => null),
    serverVersionedUpdate: vi.fn(),
  };
});

import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import * as serverStore from "@/lib/actions/server-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelEntry } from "@/lib/stores/workspace-types";
import { EVAL_SCORE_MESSAGE, P50_ABOVE_P95, P95_BELOW_P50 } from "@/lib/metrics/model-entry";
import "@/lib/actions/tools/model-comparison";
import "@/lib/actions/workspace";

const list = vi.mocked(serverStore.serverListEntities);
const upsert = vi.mocked(serverStore.serverUpsertEntity);
const versioned = vi.mocked(serverStore.serverVersionedUpdate);

const tab = () => makeContext("u", "agent");
const mcp = () => makeContext("u", "mcp");

const slow: ModelEntry = {
  id: "slow",
  name: "Slow",
  vendor: "Violet",
  inputCostPer1k: 0.012,
  outputCostPer1k: 0.045,
  contextWindow: 32000,
  latencyP50Ms: 400,
  latencyP95Ms: 290,
  evalScore: 0.89,
  status: "evaluation",
};
const outlier: ModelEntry = {
  id: "outlier",
  name: "Outlier",
  vendor: "Violet",
  inputCostPer1k: -0.012,
  outputCostPer1k: -0.045,
  contextWindow: -32000,
  latencyP50Ms: -400,
  latencyP95Ms: -290,
  evalScore: 1.2,
  status: "evaluation",
};
const good: ModelEntry = {
  id: "good",
  name: "Good",
  vendor: "Acme",
  inputCostPer1k: 0.5,
  outputCostPer1k: 1.5,
  contextWindow: 200000,
  latencyP50Ms: 300,
  latencyP95Ms: 900,
  evalScore: 0.8,
  status: "production",
};

type Pick = { name: string; value: number } | null;
type Summary = {
  cheapestInput: Pick;
  fastestP50: Pick;
  highestEval: Pick;
  largestContext: Pick;
  invalid: { id: string; name: string; problems: Record<string, string> }[];
  items: ModelEntry[];
};

const listState = registry.get("tool.model_comparison.list_state")!;
const addModel = registry.get("tool.model_comparison.add_model")!;
const create = registry.resolve("workspace.model.create")!;
const update = registry.resolve("workspace.model.update")!;

beforeEach(() => {
  useWorkspaceStore.setState({ models: [] });
  list.mockReset();
  upsert.mockReset();
  versioned.mockReset();
  upsert.mockResolvedValue();
});

describe("tool.model_comparison.list_state — picks only values that keep their rule", () => {
  const check = (r: Summary) => {
    // Outlier's negative price and p50 and its eval 1.2 never win; Slow's
    // p50 has a p95 below it, so it can't be the fastest either.
    expect(r.cheapestInput).toEqual({ name: "Slow", value: 0.012 });
    expect(r.fastestP50).toEqual({ name: "Good", value: 300 });
    expect(r.highestEval).toEqual({ name: "Slow", value: 0.89 });
    expect(r.largestContext).toEqual({ name: "Good", value: 200000 });
    expect(r.invalid.map((x) => x.id)).toEqual(["slow", "outlier"]);
    // Out of order, either latency may be the wrong one: both are named.
    expect(r.invalid[0].problems).toStrictEqual({
      latencyP50Ms: P50_ABOVE_P95,
      latencyP95Ms: P95_BELOW_P50,
    });
    expect(r.invalid[1].problems.evalScore).toBe(EVAL_SCORE_MESSAGE);
    // The rows themselves are still listed as stored.
    expect(r.items.map((m) => m.id)).toEqual(["slow", "outlier", "good"]);
  };

  it("in the tab", async () => {
    useWorkspaceStore.setState({ models: [slow, outlier, good] });
    check((await listState.handler({}, tab())) as Summary);
  });

  it("over MCP", async () => {
    list.mockResolvedValue([slow, outlier, good]);
    check((await listState.mcpHandler!({}, mcp())) as Summary);
    expect(list).toHaveBeenCalledWith("u", "workspace:model");
  });

  it("never picks as fastest a p50 whose p95 breaks its own rule, in the tab and over MCP", async () => {
    // -5 is below 100 too: the p50 isn't picked, though only the p95 is named.
    const negP95: ModelEntry = {
      ...good,
      id: "neg",
      name: "NegP95",
      latencyP50Ms: 100,
      latencyP95Ms: -5,
    };
    const expectPicks = (r: Summary) => {
      expect(r.fastestP50).toEqual({ name: "Good", value: 300 });
      expect(r.invalid).toEqual([
        { id: "neg", name: "NegP95", problems: { latencyP95Ms: "Use 0 or more." } },
      ]);
    };
    useWorkspaceStore.setState({ models: [negP95, good] });
    expectPicks((await listState.handler({}, tab())) as Summary);
    list.mockResolvedValue([negP95, good]);
    expectPicks((await listState.mcpHandler!({}, mcp())) as Summary);
  });

  it("answers an empty invalid list when every row keeps the rules", async () => {
    useWorkspaceStore.setState({ models: [good] });
    expect(((await listState.handler({}, tab())) as Summary).invalid).toEqual([]);
  });
});

describe("tool.model_comparison.add_model — the page's rules", () => {
  /** The good model as add_model params (no id or status), with `patch` over it. */
  const params = (patch: Partial<ModelEntry>) => {
    const out: Partial<ModelEntry> = { ...good, ...patch };
    delete out.id;
    delete out.status;
    return out;
  };
  const issues = (p: unknown) => {
    const r = addModel.paramsSchema.safeParse(p);
    return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  };

  it("refuses a p95 below its p50, on the p95", () => {
    expect(issues(params({ latencyP50Ms: 400, latencyP95Ms: 290 }))).toEqual([
      `latencyP95Ms: ${P95_BELOW_P50}`,
    ]);
  });

  it("refuses an eval score over 1 with the page's message", () => {
    expect(issues(params({ evalScore: 1.2 }))).toEqual([`evalScore: ${EVAL_SCORE_MESSAGE}`]);
    expect(issues(params({ evalScore: 89 }))).toEqual([`evalScore: ${EVAL_SCORE_MESSAGE}`]);
  });

  it("refuses negatives and a context window that isn't a whole number above 0", () => {
    expect(issues(params({ inputCostPer1k: -0.012 }))).toEqual(["inputCostPer1k: Use 0 or more."]);
    expect(issues(params({ contextWindow: 0 }))[0]).toBe(
      "contextWindow: Use a whole number above 0."
    );
  });

  it("takes a free model with equal percentiles and eval 1", async () => {
    const free = params({
      inputCostPer1k: 0,
      outputCostPer1k: 0,
      latencyP50Ms: 0,
      latencyP95Ms: 0,
      evalScore: 1,
    });
    expect(issues(free)).toEqual([]);
    const r = (await addModel.handler(addModel.paramsSchema.parse(free), tab())) as {
      added: boolean;
    };
    expect(r.added).toBe(true);
  });
});

describe("workspace.model.create — refuses a value that breaks a rule", () => {
  const entity = { ...outlier, id: undefined };

  it("in the tab, saving nothing", async () => {
    await expect(create.handler({ entity }, tab())).rejects.toThrow(
      /^invalid_metric: inputCostPer1k: Use 0 or more\.;.*evalScore: Use a score from 0 to 1.*Nothing was saved\.$/
    );
    expect(useWorkspaceStore.getState().models).toEqual([]);
  });

  it("over MCP, saving nothing", async () => {
    await expect(create.mcpHandler!({ entity: { ...slow, id: undefined } }, mcp())).rejects.toThrow(
      `invalid_metric: latencyP95Ms: ${P95_BELOW_P50} Nothing was saved.`
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it("still creates a model that keeps the rules", async () => {
    const r = (await create.mcpHandler!({ entity: { ...good, id: undefined } }, mcp())) as {
      id: string;
    };
    expect(r.id).toMatch(/^model_/);
    expect(upsert).toHaveBeenCalledTimes(1);
  });
});

describe("workspace.model.update — refuses a bad value it sets, keeps old rows editable", () => {
  /** The CAS applies the handler's mutate to `stored`, as Supabase would. */
  const casOver = (stored: ModelEntry) => {
    const saved: ModelEntry[] = [];
    versioned.mockImplementation(async (_u, _k, _id, mutate) => {
      const next = (mutate as unknown as (c: ModelEntry) => ModelEntry)(stored);
      saved.push(next);
      return next as never;
    });
    return saved;
  };

  it("in the tab: eval typed as a percentage is refused", async () => {
    useWorkspaceStore.setState({ models: [good] });
    await expect(update.handler({ id: "good", patch: { evalScore: 89 } }, tab())).rejects.toThrow(
      `invalid_metric: evalScore: ${EVAL_SCORE_MESSAGE} Nothing was saved.`
    );
    expect(useWorkspaceStore.getState().models?.[0].evalScore).toBe(0.8);
  });

  it("over MCP: a negative price is refused", async () => {
    const saved = casOver(good);
    await expect(
      update.mcpHandler!({ id: "good", patch: { inputCostPer1k: -1 } }, mcp())
    ).rejects.toThrow(/^invalid_metric: inputCostPer1k: Use 0 or more\./);
    expect(saved).toEqual([]);
  });

  it("a status change on a row stored with bad values goes through, in the tab and over MCP", async () => {
    useWorkspaceStore.setState({ models: [outlier] });
    await expect(
      update.handler({ id: "outlier", patch: { status: "deprecated" } }, tab())
    ).resolves.toEqual({ updated: true });
    expect(useWorkspaceStore.getState().models?.[0].status).toBe("deprecated");

    const saved = casOver(outlier);
    await expect(
      update.mcpHandler!({ id: "outlier", patch: { status: "deprecated" } }, mcp())
    ).resolves.toEqual({ updated: true });
    expect(saved[0].status).toBe("deprecated");
  });

  it("a p50 raised above the stored p95 is refused on the p50, the field the patch sent", async () => {
    useWorkspaceStore.setState({ models: [good] });
    await expect(
      update.handler({ id: "good", patch: { latencyP50Ms: 1000 } }, tab())
    ).rejects.toThrow(`invalid_metric: latencyP50Ms: ${P50_ABOVE_P95} Nothing was saved.`);
    expect(useWorkspaceStore.getState().models?.[0].latencyP50Ms).toBe(300);

    const saved = casOver(good);
    await expect(
      update.mcpHandler!({ id: "good", patch: { latencyP50Ms: 1000 } }, mcp())
    ).rejects.toThrow(`invalid_metric: latencyP50Ms: ${P50_ABOVE_P95} Nothing was saved.`);
    await expect(
      update.mcpHandler!({ id: "good", patch: { latencyP95Ms: 200 } }, mcp())
    ).rejects.toThrow(`invalid_metric: latencyP95Ms: ${P95_BELOW_P50} Nothing was saved.`);
    expect(saved).toEqual([]);
  });

  it("a patch that fixes the out-of-order p95 goes through", async () => {
    const saved = casOver(slow);
    await expect(
      update.mcpHandler!({ id: "slow", patch: { latencyP95Ms: 450 } }, mcp())
    ).resolves.toEqual({ updated: true });
    expect(saved[0].latencyP95Ms).toBe(450);
  });
});

describe("docs/MCP-AGENTS.md says so", () => {
  const doc = readFileSync(join(process.cwd(), "docs", "MCP-AGENTS.md"), "utf8");
  const start = doc.indexOf("\n#### Model Comparison — `tool.model_comparison.*`\n");
  const text = doc.slice(start, doc.indexOf("\n#### ", start + 1));

  it("documents every verb and the rules", () => {
    expect(start).toBeGreaterThan(0);
    for (const verb of registry
      .list({ toolId: "tool.model_comparison" })
      .filter((a) => a.toolId === "tool.model_comparison")
      .map((a) => a.name)) {
      expect(text, verb).toContain(`**\`${verb}\`**`);
    }
    expect(text).toContain("`lib/metrics/model-entry`");
    expect(text).toContain("`invalid`");
    expect(text).toContain("`invalid_metric:`");
    // A p95 below its p50: both named in invalid, the changed one in an update.
    expect(text).toContain("under both `latencyP50Ms` and `latencyP95Ms`");
    expect(text).toContain("on the latency the patch changed");
    // A p95 that breaks its own rule keeps its p50 out of fastestP50 too.
    expect(text).toContain("a p50 is never the fastest while its p95 breaks a rule");
    expect(listState.description).toContain(
      "a p50 is never the fastest while its p95 breaks a rule"
    );
  });
});
