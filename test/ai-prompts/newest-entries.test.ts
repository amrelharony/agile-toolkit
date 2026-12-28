import { describe, expect, it } from "vitest";
import { generateAIRedTeamPrompts } from "@/lib/ai-prompts/ai-red-team";
import { generateHallucinationLogPrompts } from "@/lib/ai-prompts/hallucination-log";
import { generateHitlPrompts } from "@/lib/ai-prompts/hitl-quality";
import { generateOodaPrompts } from "@/lib/ai-prompts/ooda-loop";
import { generatePromptRegistryPrompts } from "@/lib/ai-prompts/prompt-registry";
import { latestNote } from "@/lib/ai-prompts/prompt-utils";
import { generateRlhfPrompts } from "@/lib/ai-prompts/rlhf-log";

/**
 * AI-19: new entries go to the end of a log, and these prompts took its first
 * rows under the name "recent". With 40 attacks logged, one a day, the last
 * 15 of which all worked, the red-team review got the first 25 and none of
 * the 15, and was asked whether successes were trending up or down.
 */

/** Entry `i` of 40, one a day; the newest (40) on 22 December 2026. */
const date = (i: number) =>
  new Date(Date.UTC(2026, 11, 22, 10) - (40 - i) * 86_400_000).toISOString();
const forty = <T>(make: (i: number) => T): T[] => Array.from({ length: 40 }, (_, i) => make(i + 1));
/** The numbers in "entry 12" (or cycle, attack…) as they come in the text. */
const numbers = (text: string, word: string) =>
  Array.from(text.matchAll(new RegExp(`\\b${word} (\\d+)\\b`, "g")), (m) => Number(m[1]));
const down = (from: number, to: number) =>
  Array.from({ length: from - to + 1 }, (_, i) => from - i);

const attacks = forty((i) => ({
  id: `f${i}`,
  attackVector: `attack ${i}`,
  successful: i > 25,
  severity: "high" as const,
  loggedAt: date(i),
}));

describe("the AI gets the newest entries of a log, newest first (AI-19)", () => {
  it("red team: the table holds all 15 attacks that worked", () => {
    const { prompt } = generateAIRedTeamPrompts({ items: attacks })[0];
    expect(prompt).toContain("## Findings\n\n| Date |");
    expect(prompt).toContain("\n(Showing the latest 25 of 40 findings)\n");
    expect(numbers(prompt, "attack")).toEqual(down(40, 16));
    expect(prompt.match(/\| Still works \|/g)).toHaveLength(15);
    // The totals are still the whole log's.
    expect(prompt).toContain("Attacks logged in all: 40. Still work (got through, not fixed): 15.");
  });

  it("wrong answers: from 22 December back to 23 November", () => {
    const items = forty((i) => ({
      id: `h${i}`,
      input: `question ${i}`,
      actual: "Wrong.",
      severity: "high" as const,
      loggedAt: date(i),
    }));
    for (const { prompt } of generateHallucinationLogPrompts({ items })) {
      expect(prompt).toContain("## Recent Log\n\n| Date |");
      expect(prompt).toContain("\n(Showing the latest 30 of 40 incidents)\n");
      expect(numbers(prompt, "question")).toEqual(down(40, 11));
      const dates = Array.from(prompt.matchAll(/^\| (2026-\d\d-\d\d) \|/gm), (m) => m[1]);
      expect([dates[0], dates[dates.length - 1]]).toEqual(["2026-12-22", "2026-11-23"]);
    }
    expect(generateHallucinationLogPrompts({ items })[0].prompt).toContain("## Open Incidents: 40");
  });

  it("reviews: the newest ten disagreements, whatever was agreed since", () => {
    const items = forty((i) => ({
      id: `r${i}`,
      feature: `review ${i}`,
      reason: "Off topic.",
      rating: 2 as const,
      agreedWithModel: i % 2 === 0,
      loggedAt: date(i),
    }));
    const { prompt } = generateHitlPrompts({ items, days: null })[0];
    const section = prompt.slice(prompt.indexOf("## Recent disagreements"));
    expect(section).toContain("\n(Showing the latest 10 of 20 disagreements)\n");
    expect(numbers(section, "review")).toEqual([39, 37, 35, 33, 31, 29, 27, 25, 23, 21]);
  });

  it("prompt versions have no date, so the last ones added", () => {
    const items = forty((i) => ({
      id: `p${i}`,
      name: "refund",
      version: `v ${i}`,
      body: "Be kind.",
      status: "draft" as const,
      // A date on some of them must not reorder the rest.
      ...(i === 3 ? { publishedAt: date(3) } : {}),
    }));
    const { prompt } = generatePromptRegistryPrompts({ items })[0];
    expect(prompt).toContain(
      "(Showing 20 of 40 versions: the ones in production, then the last added)"
    );
    expect(numbers(prompt, "v")).toEqual(down(40, 21));
  });

  it("OODA cycles and the reasons for a preference", () => {
    const cycles = forty((i) => ({ id: `c${i}`, topic: `cycle ${i}`, startedAt: date(i) }));
    const ooda = generateOodaPrompts({ items: cycles })[0].prompt;
    expect(ooda).toContain("\n(Showing the latest 5 of 40 cycles)\n");
    expect(numbers(ooda, "cycle")).toEqual(down(40, 36));

    const pairs = forty((i) => ({
      id: `x${i}`,
      prompt: "p",
      responseA: "a",
      responseB: "b",
      winner: i % 2 === 0 ? ("A" as const) : ("B" as const),
      reason: `reason ${i}`,
      loggedAt: date(i),
    }));
    const { prompt } = generateRlhfPrompts({ items: pairs })[0];
    expect(prompt.match(/\(Showing the latest 5 of 20 reasons\)/g)).toHaveLength(2);
    expect(numbers(prompt, "reason")).toEqual([40, 38, 36, 34, 32, 39, 37, 35, 33, 31]);
  });

  it("entries added out of order still come out by date", () => {
    const shuffled = [...attacks.slice(20), ...attacks.slice(0, 20)].reverse();
    expect(numbers(generateAIRedTeamPrompts({ items: shuffled })[0].prompt, "attack")).toEqual(
      down(40, 16)
    );
  });

  it("a log that fits sends every row, with no word about the latest", () => {
    const { prompt } = generateAIRedTeamPrompts({ items: attacks.slice(0, 25) })[0];
    expect(numbers(prompt, "attack")).toEqual(down(25, 1));
    expect(prompt).not.toContain("(Showing");
    expect(latestNote(2, 2, "findings")).toBe("");
    expect(latestNote(0, 0, "findings")).toBe("");
  });

  it("the caller's list isn't reordered", () => {
    const items = [...attacks];
    generateAIRedTeamPrompts({ items });
    expect(items).toEqual(attacks);
  });
});
