// @vitest-environment node
/**
 * Scrum Master Growth's copyable prompts (lib/ai-prompts/sm-growth): each
 * area's label, score and band, and the change since the check before.
 * Never the check's name or note, the audit, the steps or their evidence;
 * none while nothing in the check scores.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { generateSmGrowthPrompts } from "@/lib/ai-prompts/sm-growth";
import { loadInstrument } from "@/lib/assessments/catalog";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";

let inst: AssessmentInstrument;
beforeAll(async () => {
  inst = (await loadInstrument("sm-competency"))!;
});

/** A self-check's counts: every statement at `value`, those starting `low` at 1. */
function round(value: number, low?: string, skip?: string) {
  return {
    instrumentId: "sm-competency",
    version: 1,
    responses: 1,
    minN: 1,
    counts: Object.fromEntries(
      inst.items
        .filter((i) => !skip || !i.id.startsWith(skip))
        .map((i) => {
          const row = [0, 0, 0, 0, 0];
          row[(low && i.id.startsWith(low) ? 1 : value) - 1] = 1;
          return [i.id, row];
        })
    ),
  };
}

describe("generateSmGrowthPrompts", () => {
  it("gives each area's score and band", () => {
    const prompts = generateSmGrowthPrompts({ score: scoreRound(inst, round(4, "prod-")) });
    expect(prompts.map((p) => p.id)).toEqual(["sm-growth-reflect", "sm-growth-plan"]);
    const text = prompts[0].prompt;
    expect(text).toContain("| Events that work | 4 | Strong |");
    expect(text).toContain("| Helping the Product Owner | 1 | Starting out |");
    expect(text).toContain("one person's view of themselves, not a validated test");
    expect(text).not.toContain("Since the last check");
  });

  it("adds the change since the check before, and marks an unanswered area", () => {
    const prompts = generateSmGrowthPrompts({
      score: scoreRound(inst, round(4, undefined, "org-")),
      previous: scoreRound(inst, round(3)),
    });
    const text = prompts[1].prompt;
    expect(text).toContain("| Area | Score (of 5) | Band | Since the last check |");
    expect(text).toContain("| Events that work | 4 | Strong | +1 |");
    expect(text).toContain("| Scrum in the organisation | not answered | — | — |");
  });

  it("carries no statement text and nothing when nothing scores", () => {
    const all = generateSmGrowthPrompts({ score: scoreRound(inst, round(3)) })
      .map((p) => p.prompt)
      .join("\n");
    for (const item of inst.items) expect(all).not.toContain(item.text);
    const empty = { instrumentId: "sm-competency", version: 1, responses: 1, minN: 1, counts: {} };
    expect(generateSmGrowthPrompts({ score: scoreRound(inst, empty) })).toEqual([]);
  });
});
