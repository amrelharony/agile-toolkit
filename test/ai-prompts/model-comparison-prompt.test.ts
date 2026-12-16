// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateModelComparisonPrompts } from "@/lib/ai-prompts/model-comparison";
import type { ModelEntry } from "@/lib/stores/workspace-types";

/**
 * The Model Comparison prompt names the rows whose values break the tool's
 * rules (lib/metrics/model-entry; audit FLOW-07, E09), the ones the page
 * lists unranked, so a model asked to recommend one doesn't rank an eval of
 * 89 (8900%) or a negative price as real. Rows that keep the rules get no
 * note.
 */

const row = (over: Partial<ModelEntry> & Pick<ModelEntry, "id" | "name">): ModelEntry => ({
  vendor: "Acme",
  status: "evaluation",
  ...over,
});

const prompt = (items: ModelEntry[]) => generateModelComparisonPrompts({ items })[0].prompt;

describe("generateModelComparisonPrompts", () => {
  it("names a row stored with values outside the rules, and what is wrong", () => {
    const text = prompt([
      row({ id: "good", name: "Good", evalScore: 0.92, inputCostPer1k: 0.5 }),
      row({ id: "weak", name: "Weak", evalScore: 89 }),
      row({ id: "cheap", name: "Cheap", inputCostPer1k: -3, latencyP50Ms: 400, latencyP95Ms: 290 }),
    ]);
    expect(text).toContain("are not ranked on the page; don't rank them on those values: ");
    // A p95 below its p50 names both: either may be the wrong one.
    expect(text).toContain("Weak (eval score); Cheap (input cost, p50, p95).");
    expect(text).not.toContain("Good (");
  });

  it("adds no note when every row keeps the rules", () => {
    const text = prompt([
      row({
        id: "free",
        name: "Free",
        inputCostPer1k: 0,
        latencyP50Ms: 0,
        latencyP95Ms: 0,
        evalScore: 1,
      }),
    ]);
    expect(text).not.toContain("not ranked on the page");
  });
});
