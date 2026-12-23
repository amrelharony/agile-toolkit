import { describe, it, expect } from "vitest";
import { generateTokenCostPrompts } from "@/lib/ai-prompts/token-cost-tracker";
import type { TokenSpend } from "@/lib/stores/workspace-types";

/**
 * Audit E07 / T090: the Token-Cost Tracker prompt rounded every cost to
 * cents, so a sub-cent spend reached the model as "Total Spend: $0.00".
 * It now uses the page's money format.
 */

const row = (id: string, costUsd: number): TokenSpend => ({
  id,
  feature: "Summarize",
  model: "custom",
  date: "2026-12-01",
  inputTokens: 300,
  outputTokens: 100,
  costUsd,
});

describe("token-cost-tracker prompt: sub-cent spend", () => {
  it("gives the model the real amounts, not $0.00", () => {
    const [p] = generateTokenCostPrompts({
      items: [row("a", 0.0007), row("b", 0.0011), row("c", 0.0006)],
      monthlyBudgetUsd: 5,
    });
    expect(p.prompt).toContain("## Total Spend: $0.0024 | Monthly Budget: $5.00");
    expect(p.prompt).toContain("- Summarize: $0.0024");
    expect(p.prompt).toContain("| $0.0011 |");
    expect(p.prompt).not.toMatch(/\$0\.00(?!\d)/);
  });
});

describe("token-cost-tracker prompt: a negative (refund) row", () => {
  it("keeps its sign instead of telling the model the spend is $0", () => {
    const [p] = generateTokenCostPrompts({
      items: [row("a", 1.5), row("b", -2)],
      monthlyBudgetUsd: 5,
    });
    expect(p.prompt).toContain("## Total Spend: -$0.500 | Monthly Budget: $5.00");
    expect(p.prompt).toContain("- Summarize: -$0.500");
    expect(p.prompt).toContain("| -$2.00 |");
    expect(p.prompt).not.toContain("Total Spend: $0 ");
  });
});
