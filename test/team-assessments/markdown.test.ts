// @vitest-environment node
/**
 * A Team Assessments round as Markdown (team-assessments/markdown): the
 * engine's export with the verdict after the date line (and the Culture
 * check's note), the round before as the change column, the kept summary,
 * where the round and its focus lines went (live routes only), the note,
 * and the file name.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { verdictLine } from "@/lib/team-assessments/verdict";
import { markdownFilename, teamAssessmentMarkdown } from "@/app/(tools)/team-assessments/markdown";
import { check, every, teamRound } from "./fixtures";

let five: AssessmentInstrument;
let westrum: AssessmentInstrument;
beforeAll(async () => {
  five = await check("five-layers");
  westrum = await check("westrum");
});

describe("teamAssessmentMarkdown", () => {
  it("puts the verdict after the date line, and keeps the engine's tables and credit", () => {
    const round = teamRound(five, { trust: 4, debate: 3, commit: 4, account: 3, results: 4 });
    const score = scoreRound(five, round);
    const md = teamAssessmentMarkdown(round, {
      inst: five,
      score,
      verdict: verdictLine(five, score),
    });
    const lines = md.split("\n");
    const date = lines.indexOf("Date: 2 November 2026");
    expect(lines[0]).toBe("# Q3 check");
    expect(lines[date + 1]).toBe(
      "Start with Open debate (3 of 5): it's the first layer from the base below 3.5."
    );
    expect(md).toContain("10 people answered; totals only, nothing per person.");
    expect(md).toContain("## Dimensions");
    expect(md).toContain("## Statements");
    expect(md).toContain("Inspired by Patrick Lencioni's The Five Dysfunctions of a Team.");
    expect(md).not.toContain("## Sent to");
    expect(md).not.toContain("## Notes");
  });

  it("adds the change, the summary, the live sends and the note", () => {
    const before = teamRound(five, every(five, 3), { id: "asmt_before", date: "2026-10-01" });
    const round = teamRound(five, every(five, 4), {
      note: "Taken after the release | in a hurry",
      summary: {
        text: "Every layer holds.",
        focus: [{ dimensionId: "trust", text: "Keep the check-ins." }],
        source: "fallback",
        at: "2026-11-02T10:00:00.000Z",
      },
    });
    const score = scoreRound(five, round);
    const md = teamAssessmentMarkdown(round, {
      inst: five,
      score,
      verdict: verdictLine(five, score),
      compare: scoreRound(five, before),
      sent: ["retro-topic"],
      focusSent: { trust: ["retro-action", "impediment"] },
    });
    expect(md).toContain("| Dimension | Score | Band | Change |");
    expect(md).toContain("up 1, a notable change");
    expect(md).toContain("## Summary");
    expect(md).toContain("- Trust: Keep the check-ins.");
    expect(md).toContain(
      "## Sent to\n\n- The round: Retro topic\n- Trust: Retro action\n- Trust: Impediment"
    );
    expect(md).toContain("## Notes\n\nTaken after the release \\| in a hurry");
  });

  it("carries the Culture check's bands note under its verdict", () => {
    const round = teamRound(westrum, every(westrum, 4.2));
    const score = scoreRound(westrum, round);
    const md = teamAssessmentMarkdown(round, {
      inst: westrum,
      score,
      verdict: verdictLine(westrum, score),
    });
    expect(md).toContain(
      "Leans rule-oriented, 4.2 of 7.\nThe bands are a rough guide of ours, not a published cut-off."
    );
  });

  it("names the file after the check and the day", () => {
    expect(markdownFilename({ instrumentId: "five-layers", date: "2026-11-02" })).toBe(
      "team-assessment-five-layers-2026-11-02"
    );
  });
});
