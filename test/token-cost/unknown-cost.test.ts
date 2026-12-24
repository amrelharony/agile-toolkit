/**
 * Unknown isn't free: which runs have no known cost, how they are counted and
 * put into words, and what the agent and the AI prompt are told about them.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/token-cost-tracker";
import { addSpendNotes } from "@/lib/ai-prompts/token-cost-notes";
import { generateTokenCostPrompts } from "@/lib/ai-prompts/token-cost-tracker";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import {
  isCostUnknown,
  runCost,
  runsToCost,
  shareCost,
  unknownCosts,
  unknownCostText,
} from "@/lib/token-cost/spend";

let n = 0;
const row = (p: Partial<TokenSpend> = {}): TokenSpend => ({
  id: `r${n++}`,
  feature: "BYOK: LLM Eval Tracker",
  model: "my-model",
  date: "2026-12-20",
  inputTokens: 8_000,
  outputTokens: 1_000,
  costUsd: 0,
  ...p,
});
const many = (count: number, model: string) => Array.from({ length: count }, () => row({ model }));

describe("what a run saves", () => {
  const usage = { inputTokens: 8_000, outputTokens: 1_000 };

  it("is its cost, 0 on a free model, or a mark when there's no price", () => {
    expect(runCost("anthropic", "claude-opus-5-6", usage)).toEqual({ costUsd: 0.052 });
    expect(runCost("glm", "glm-4.5-flash", usage)).toEqual({ costUsd: 0 });
    expect(runCost("anthropic", "my-model", usage)).toEqual({ costUsd: 0, costUnknown: true });
    expect(runCost("glm", "glm-4.6", usage)).toEqual({ costUsd: 0, costUnknown: true });
  });

  it("is unknown when the provider didn't report the tokens, unless the model is free", () => {
    const none = { inputTokens: -1, outputTokens: -1 };
    expect(runCost("openai", "gpt-6-luna", none)).toEqual({ costUsd: 0, costUnknown: true });
    expect(runCost("openai", "gpt-6-luna", { inputTokens: 500, outputTokens: -1 })).toEqual({
      costUsd: 0,
      costUnknown: true,
    });
    expect(runCost("glm", "glm-4.5-flash", none)).toEqual({ costUsd: 0 });
  });
});

describe("which rows have no known cost", () => {
  it("the marked ones, until somebody gives them a cost", () => {
    expect(isCostUnknown(row({ costUnknown: true }))).toBe(true);
    expect(isCostUnknown(row({ costUnknown: true, costUsd: 0.05 }))).toBe(false);
    // Given 0: those runs were free after all.
    expect(isCostUnknown(row({ costUnknown: false }))).toBe(false);
  });

  it("and runs saved at 0 before the mark existed, on a model that isn't free", () => {
    expect(isCostUnknown(row())).toBe(true);
    expect(isCostUnknown(row({ model: "claude-opus-5-6" }))).toBe(true);
    expect(isCostUnknown(row({ model: "glm-4.5-flash" }))).toBe(false);
    expect(isCostUnknown(row({ inputTokens: 0, outputTokens: 0 }))).toBe(false);
  });

  it("but not a 0 somebody typed, a refund, or a broken row", () => {
    expect(isCostUnknown(row({ feature: "Support bot" }))).toBe(false);
    expect(isCostUnknown(row({ costUsd: -2 }))).toBe(false);
    expect(isCostUnknown(row({ costUsd: NaN }))).toBe(false);
  });
});

describe("the runs one typed cost is for", () => {
  it("are those the table can cost by now, with what it makes of them", () => {
    const opus = many(1_200, "claude-opus-5-6");
    const next = runsToCost([...many(40, "my-model"), ...opus, row({ costUsd: 3 })])!;
    expect(next.runs).toEqual(opus);
    expect(next.tableUsd).toBeCloseTo(62.4, 9);
  });

  it("are all of them when it can cost none, and there are none when all are known", () => {
    const rows = [...many(3, "my-model"), ...many(2, "glm-4.6")];
    expect(runsToCost(rows)).toEqual({ runs: rows, tableUsd: null });
    expect(runsToCost([])).toBeNull();
    expect(runsToCost([row({ costUsd: 1 }), row({ costUnknown: false })])).toBeNull();
  });

  it("are not worked out from tokens the provider didn't report", () => {
    const opus = { model: "claude-opus-5-6", costUnknown: true };
    const none = row({ ...opus, inputTokens: 0, outputTokens: 0 });
    const half = row({ ...opus, outputTokens: 0 });
    expect(runsToCost([none, half])).toEqual({ runs: [none, half], tableUsd: null });
    const whole = row(opus);
    expect(runsToCost([none, half, whole])).toEqual({ runs: [whole], tableUsd: 0.052 });
  });

  it("cost what the model did on the day of the run", () => {
    const million = { model: "gemini-3.8-flash", inputTokens: 1_000_000, outputTokens: 1_000_000 };
    const rows = ["2026-12-31", "2027-01-01"].map((date) => row({ ...million, date }));
    expect(runsToCost(rows)?.tableUsd).toBeCloseTo(4.5 + 9, 9);
  });
});

describe("a typed cost, shared out over its runs", () => {
  const shares = (rows: TokenSpend[], usd: number) =>
    Array.from(shareCost(runsToCost(rows)!, usd).values());

  it("gives each run its own cost when it is the table's amount, and scales it otherwise", () => {
    const rows = [
      row({ model: "claude-opus-5-6" }),
      row({ model: "claude-opus-5-6", inputTokens: 16_000, outputTokens: 2_000 }),
      // The same tokens, on a model that costs a fraction of it.
      row({ model: "gpt-6-luna" }),
    ];
    const own = shares(rows, runsToCost(rows)!.tableUsd!);
    expect(own.slice(0, 2)).toEqual([0.052, 0.104]);
    expect(own[2]).toBeLessThan(0.01);
    expect(shares(rows, runsToCost(rows)!.tableUsd! / 2)[1]).toBeCloseTo(0.052, 9);
  });

  it("goes by the number of tokens without a price", () => {
    const rows = [row(), row({ inputTokens: 20_000, outputTokens: 7_000 })];
    expect(shares(rows, 10)).toEqual([2.5, 7.5]);
    expect(shares(rows, 0)).toEqual([0, 0]);
  });

  it("goes by the run when no tokens were reported", () => {
    const none = { costUnknown: true, inputTokens: 0, outputTokens: 0 };
    expect(shares([row(none), row(none)], 3)).toEqual([1.5, 1.5]);
    expect(shares([row(none), row()], 3)).toEqual([0, 3]);
  });

  it("adds up to the amount", () => {
    const rows = Array.from({ length: 1_200 }, (_, i) => row({ inputTokens: 1_000 + 7 * i }));
    expect(shares(rows, 62.4).reduce((a, b) => a + b, 0)).toBeCloseTo(62.4, 9);
  });
});

describe("the sentence", () => {
  const text = (rows: TokenSpend[]) => unknownCostText(unknownCosts(rows)!);

  it("names the model", () => {
    expect(unknownCosts([])).toBeNull();
    expect(unknownCosts([row({ costUsd: 1 })])).toBeNull();
    expect(text(many(1, "a"))).toBe("Cost unknown for 1 run on a.");
    expect(text(many(1_200, "claude-opus-5-6"))).toBe(
      "Cost unknown for 1,200 runs on claude-opus-5-6."
    );
  });

  it("splits several models and counts the small ones together", () => {
    const abc = [...many(3, "b"), ...many(10, "a"), ...many(2, "c")];
    expect(text(abc)).toBe("Cost unknown for 15 runs: 10 on a, 3 on b and 2 on c.");
    expect(text([...abc, ...many(1, "d")])).toBe(
      "Cost unknown for 16 runs: 10 on a, 3 on b and 3 on 2 other models."
    );
  });

  it("says when, right behind the runs", () => {
    const text = (rows: TokenSpend[]) =>
      unknownCostText(unknownCosts(rows)!, undefined, " in the last 30 days");
    expect(text(many(2, "a"))).toBe("Cost unknown for 2 runs on a in the last 30 days.");
    expect(text([...many(2, "a"), row({ model: "b" })])).toBe(
      "Cost unknown for 3 runs in the last 30 days: 2 on a and 1 on b."
    );
  });
});

describe("what the agent is told", () => {
  const listState = async () =>
    (await registry
      .get("tool.token_cost_tracker.list_state")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      totalCostUsd: number;
      unknownCostEntries: number;
      byModel: { name: string; costUsd: number; entries: number; unknownCostEntries: number }[];
    };
  beforeEach(() => useWorkspaceStore.setState({ tokenSpend: [] }));

  it("counts the runs without a cost, in all and per model", async () => {
    useWorkspaceStore.setState({
      tokenSpend: [...many(3, "my-model"), row({ model: "gpt-6-luna", costUsd: 0.5 })],
    });
    const s = await listState();
    expect(s).toMatchObject({ totalCostUsd: 0.5, unknownCostEntries: 3 });
    expect(s.byModel).toMatchObject([
      { name: "gpt-6-luna", costUsd: 0.5, unknownCostEntries: 0 },
      { name: "my-model", costUsd: 0, entries: 3, unknownCostEntries: 3 },
    ]);
  });

  it("says none when there are none", async () => {
    expect(await listState()).toMatchObject({ unknownCostEntries: 0 });
  });
});

describe("what the AI prompt is told", () => {
  const prompts = (items: TokenSpend[]) =>
    addSpendNotes(generateTokenCostPrompts({ items, monthlyBudgetUsd: 50 }), items, 50);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("puts the runs without a cost above the questions", () => {
    const [p] = prompts(many(1_200, "my-model"));
    expect(p.prompt).toContain("Cost unknown for 1,200 runs on my-model in the last 30 days.");
    expect(p.prompt).toContain("they weren't free");
    expect(p.prompt.indexOf("Cost unknown")).toBeLessThan(p.prompt.indexOf("## Questions"));
  });

  it("says which of them are older, because its totals cover all time", () => {
    const may = Array.from({ length: 6 }, () => row({ date: "2026-05-04" }));
    expect(prompts(may)[0].prompt).toContain(
      "Cost unknown for 6 runs on my-model, not in the last 30 days."
    );
    expect(prompts([...may, ...many(2, "my-model")])[0].prompt).toContain(
      "Cost unknown for 8 runs on my-model, 2 of them in the last 30 days."
    );
  });

  it("says nothing about them when every cost is known, and is empty when nothing is logged", () => {
    expect(prompts([row({ costUsd: 1 })])[0].prompt).not.toContain("Known Cost");
    expect(prompts([])).toEqual([]);
  });
});
