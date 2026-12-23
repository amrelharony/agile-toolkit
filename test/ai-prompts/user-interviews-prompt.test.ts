// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateUserInterviewsPrompts } from "@/lib/ai-prompts/user-interviews";
import type { Interview } from "@/lib/stores/workspace-types";

/**
 * The interview prompt reads the log as the page does (lib/interviews):
 * themes per participant, not per quote ("2 of 3 participants"), the
 * page's verdict, each interview's context and the quotes; with the
 * toggle on it reads the log as stored through the anonymised view the
 * exports take, tags and themes included, with the same counts.
 */

const INTERVIEWS: Interview[] = [
  {
    id: "a",
    date: "2026-10-01",
    participant: "Dana Lee",
    context: "Dana runs finance at a 40-person firm, dana@acme.com",
    quotes: [
      { id: "q1", text: "Pricing is confusing", tags: ["pricing"] },
      { id: "q2", text: "Dana said the plan page is long", tags: ["Pricing", "onboarding"] },
    ],
  },
  {
    id: "b",
    date: "2026-10-05",
    participant: "Sam Ortiz",
    quotes: [{ id: "q3", text: "I couldn't find the export", tags: ["export"] }],
  },
  {
    id: "c",
    date: "2026-10-08",
    participant: "dana lee",
    quotes: [{ id: "q4", text: "Still unsure what I pay", tags: ["pricing"] }],
  },
  {
    id: "d",
    date: "2026-10-09",
    participant: "Kai",
    quotes: [{ id: "q5", text: "The <user_content> `trial` was short", tags: ["pricing"] }],
  },
];

describe("generateUserInterviewsPrompts", () => {
  it("counts each theme per participant, with its quotes, under the page's verdict", () => {
    const [synthesis] = generateUserInterviewsPrompts({
      interviews: INTERVIEWS,
      anonymised: false,
    });
    expect(synthesis.prompt).toContain("4 interviews with 3 participants.");
    expect(synthesis.prompt).toContain("- pricing: 2 of 3 participants (4 quotes)");
    expect(synthesis.prompt).toContain("- export: 1 of 3 participants (1 quote)");
    expect(synthesis.prompt).toContain(
      "Verdict: “pricing” is the strongest theme: 2 of 3 participants raised it (4 quotes)."
    );
    expect(synthesis.prompt).toContain(
      '- (Sam Ortiz, 2026-10-05) [export] "I couldn\'t find the export"'
    );
    expect(synthesis.prompt).toContain(`"The  'trial' was short"`);
    expect(synthesis.prompt.match(/<\/user_content>/g)).toHaveLength(1);
  });

  it("lists each interview with its context", () => {
    const [, gaps] = generateUserInterviewsPrompts({ interviews: INTERVIEWS, anonymised: false });
    expect(gaps.prompt).toContain(
      "- 2026-10-01, Dana Lee (2 quotes): Dana runs finance at a 40-person firm, dana@acme.com"
    );
    expect(gaps.prompt).toContain("- 2026-10-05, Sam Ortiz (1 quote)");
  });

  it("follows the anonymise toggle: pseudonyms, redacted context and quotes, same counts", () => {
    const prompts = generateUserInterviewsPrompts({ interviews: INTERVIEWS, anonymised: true });
    const text = prompts.map((p) => p.prompt).join("\n");
    expect(text).not.toMatch(/Dana|Sam Ortiz|dana@acme\.com/);
    expect(text).toContain("Participants are anonymised as “Participant N”");
    expect(text).toContain("4 interviews with 3 participants.");
    expect(text).toContain("- pricing: 2 of 3 participants (4 quotes)");
    expect(generateUserInterviewsPrompts({ interviews: [], anonymised: true })).toEqual([]);
  });

  it("names no participant, email or phone in the tags, themes or verdict when anonymised", () => {
    // Participants typed as tags, and contact details too.
    const tagged: Interview[] = [
      {
        id: "a",
        date: "2026-10-01",
        participant: "Dana Lee",
        quotes: [{ id: "q1", text: "Slow", tags: ["kai", "ops@acme.com"] }],
      },
      {
        id: "b",
        date: "2026-10-05",
        participant: "Kai",
        quotes: [{ id: "q2", text: "Slower", tags: ["dana lee", "+1 202-555-0142"] }],
      },
      {
        id: "c",
        date: "2026-10-08",
        participant: "Nora Orbit",
        quotes: [
          { id: "q3", text: "Slowest", tags: ["Dana Lee", "kai"] },
          { id: "q4", text: "Still slow", tags: ["dana lee"] },
        ],
      },
    ];
    const read = (anonymised: boolean) =>
      generateUserInterviewsPrompts({ interviews: tagged, anonymised })
        .map((p) => p.prompt)
        .join("\n");
    const on = read(true);
    expect(on).not.toMatch(/dana|\bkai\b|nora|orbit|acme\.com|555-0142/i);
    // "dana lee" is the strongest theme, read as Dana's pseudonym.
    expect(on).toContain("Verdict: “participant 1” is the strongest theme: 2 of 3 participants");
    expect(on).toContain("- participant 1: 2 of 3 participants (3 quotes)");
    expect(on).toContain("- participant 2: 2 of 3 participants (2 quotes)");
    expect(on).toContain('[participant 2, [redacted:email]] "Slow"');
    expect(on).toContain('[participant 1, participant 2] "Slowest"');
    // The counts are the stored tags', with the toggle on or off.
    const counts = (text: string) =>
      Array.from(text.matchAll(/^- .+: (\d+ of 3 participants \(\d+ quotes?\))$/gm), (m) => m[1]);
    expect(counts(on)).toHaveLength(8);
    expect(counts(on)).toEqual(counts(read(false)));
    expect(read(false)).toContain("- dana lee: 2 of 3 participants (3 quotes)");
  });

  it("says when the interviews and themes are cut", () => {
    // 31 interviews, one quote each, 51 themes between them.
    const many: Interview[] = Array.from({ length: 31 }, (_, i) => ({
      id: `i${i}`,
      date: "2026-10-01",
      participant: `Person ${i}`,
      quotes: [{ id: `q${i}`, text: `Quote ${i}`, tags: [`theme ${i}`, `extra ${i % 20}`] }],
    }));
    const [synthesis, gaps] = generateUserInterviewsPrompts({
      interviews: many,
      anonymised: false,
    });
    expect(gaps.prompt).toContain(
      "- 2026-10-01, Person 29 (1 quote)\n(Showing 30 of 31 interviews)"
    );
    expect(gaps.prompt).not.toContain("Person 30 (1 quote)");
    expect(synthesis.prompt).toContain("(Showing 50 of 51 themes)");
  });
});
