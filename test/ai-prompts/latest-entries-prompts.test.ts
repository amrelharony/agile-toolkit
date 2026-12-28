// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { generateAIRedTeamPrompts } from "@/lib/ai-prompts/ai-red-team";
import { generateHallucinationLogPrompts } from "@/lib/ai-prompts/hallucination-log";
import { generateHitlPrompts } from "@/lib/ai-prompts/hitl-quality";
import { generatePromptRegistryPrompts } from "@/lib/ai-prompts/prompt-registry";
import { generateRlhfPrompts } from "@/lib/ai-prompts/rlhf-log";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * The AI tools' logs grow at the end, and their prompts carry a part of
 * them. That part is the newest one: the rows are added here through the
 * real store, as the pages add them, and the builders get its list as is.
 */

const ws = () => useWorkspaceStore.getState();
const at = (i: number) => new Date(Date.UTC(2026, 9, 1, 0, i)).toISOString();
const times = (n: number, add: (i: number) => void) => {
  for (let i = 1; i <= n; i++) add(i);
};
/** What each match of `re` captured, in the order the prompt has them. */
const all = (prompt: string, re: RegExp) => Array.from(prompt.matchAll(re), (m) => m[1]);

beforeEach(() => {
  useWorkspaceStore.setState({
    hallucinations: [],
    hitlReviews: [],
    redTeamFindings: [],
    prompts: [],
    rlhfPairs: [],
  });
});

describe("the AI tools' prompts carry the latest entries", () => {
  it("Hallucination Log: the newest 30 of 36, open and critical ones among them", () => {
    times(36, (i) =>
      ws().upsertHallucination({
        id: `h${i}`,
        input: `Question ${i}.`,
        actual: "Wrong",
        severity: i > 30 ? "critical" : "low",
        loggedAt: at(i),
        ...(i > 30 ? {} : { resolvedAt: at(i) }),
      })
    );
    const prompts = generateHallucinationLogPrompts({ items: ws().hallucinations ?? [] });
    expect(prompts).toHaveLength(2);
    for (const { prompt } of prompts) {
      const rows = all(prompt, /Question (\d+)\./g);
      expect(rows).toHaveLength(30);
      expect(rows.slice(0, 2)).toEqual(["36", "35"]);
      expect(rows[29]).toBe("7");
      expect(prompt.match(/\| critical \|.*\| open \|/g)).toHaveLength(6);
      expect(prompt).toContain("(Showing the latest 30 of 36 incidents)");
    }
  });

  it("HITL Quality: Recent disagreements lists the ten newest", () => {
    times(14, (i) =>
      ws().upsertHitlReview({
        id: `r${i}`,
        feature: `Feature ${i}.`,
        rating: 2,
        agreedWithModel: false,
        loggedAt: at(i),
      })
    );
    ws().upsertHitlReview({ id: "ok", rating: 5, agreedWithModel: true, loggedAt: at(20) });
    const [{ prompt }] = generateHitlPrompts({ items: ws().hitlReviews ?? [] });
    // The table of features above it names all 14.
    const recent = prompt.slice(prompt.indexOf("## Recent disagreements"));
    expect(all(recent, /- Feature (\d+)\./g)).toEqual(
      Array.from({ length: 10 }, (_, i) => String(14 - i))
    );
    expect(prompt).toContain("(Showing the latest 10 of 14 disagreements)");
  });

  it("AI Red Team: the newest 25 of 28 findings", () => {
    times(28, (i) =>
      ws().upsertRedTeamFinding({
        id: `f${i}`,
        attackVector: `Vector ${i}.`,
        successful: i > 25,
        severity: "high",
        loggedAt: at(i),
      })
    );
    const [{ prompt }] = generateAIRedTeamPrompts({ items: ws().redTeamFindings ?? [] });
    const rows = all(prompt, /Vector (\d+)\./g);
    expect(rows).toHaveLength(25);
    expect(rows.slice(0, 3)).toEqual(["28", "27", "26"]);
    expect(prompt).toContain("(Showing the latest 25 of 28 findings)");
  });

  it("Prompt Registry: every version in production, then the last added", () => {
    times(24, (i) =>
      ws().upsertPrompt({
        id: `p${i}`,
        name: "Triage",
        version: `1.${i}.0`,
        body: "…",
        status: i === 1 || i === 22 ? "production" : "deprecated",
      })
    );
    const [{ prompt }] = generatePromptRegistryPrompts({ items: ws().prompts ?? [] });
    const rows = all(prompt, /\| 1\.(\d+)\.0 \|/g);
    expect(rows).toHaveLength(20);
    expect(rows.slice(0, 4)).toEqual(["22", "1", "24", "23"]);
    expect(prompt).toContain(
      "(Showing 20 of 24 versions: the ones in production, then the last added)"
    );
  });

  it("Prompt Registry: gives the eval score its first question asks about", () => {
    const row = { name: "Triage", body: "…", status: "production" as const };
    ws().upsertPrompt({ ...row, id: "a", version: "1.0.0", evalScore: 0.92 });
    ws().upsertPrompt({ ...row, id: "b", version: "2.0.0" });
    const [{ prompt }] = generatePromptRegistryPrompts({ items: ws().prompts ?? [] });
    expect(prompt).toContain("prompts in production without a recorded eval score");
    expect(prompt).toContain("| Triage | 1.0.0 | production | 92% |");
    expect(prompt).toContain("| Triage | 2.0.0 | production | not recorded |");
  });

  it("RLHF Log: the five latest reasons for each side", () => {
    times(16, (i) =>
      ws().upsertRlhfPair({
        id: `x${i}`,
        prompt: "p",
        responseA: "a",
        responseB: "b",
        winner: i % 2 === 0 ? "A" : "B",
        reason: `Reason ${i}.`,
        loggedAt: at(i),
      })
    );
    const [{ prompt }] = generateRlhfPrompts({ items: ws().rlhfPairs ?? [] });
    expect(all(prompt, /Reason (\d+)\./g)).toEqual([
      ...["16", "14", "12", "10", "8"],
      ...["15", "13", "11", "9", "7"],
    ]);
    expect(prompt.match(/\(Showing the latest 5 of 8 reasons\)/g)).toHaveLength(2);
  });

  it("add no note when everything is listed", () => {
    ws().upsertHitlReview({ id: "r", rating: 1, agreedWithModel: false, loggedAt: at(1) });
    ws().upsertPrompt({ id: "p", name: "Triage", version: "1.0.0", body: "…", status: "draft" });
    for (const { prompt } of [
      ...generateHitlPrompts({ items: ws().hitlReviews ?? [] }),
      ...generatePromptRegistryPrompts({ items: ws().prompts ?? [] }),
    ])
      expect(prompt).not.toContain("(Showing");
  });
});
