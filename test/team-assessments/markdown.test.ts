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
import { check, conflictView, every, stakeholdersRound, teamRound } from "./fixtures";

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

describe("teamAssessmentMarkdown, P3.1b", () => {
  it("adds the team and stakeholders' views side by side, a notable gap reading the views differ", async () => {
    const zombie = await check("zombie-scrum");
    const outside = await check("zombie-scrum-outside");
    const team = teamRound(zombie, { needs: 3.5, release: 4, learning: 3, autonomy: 3.4 });
    const theirs = stakeholdersRound(outside, {
      needs: 3.3,
      release: 2.6,
      learning: 3,
      autonomy: null,
    });
    const score = scoreRound(zombie, team);
    const md = teamAssessmentMarkdown(team, {
      inst: zombie,
      score,
      verdict: verdictLine(zombie, score),
      paired: { team: score, stakeholders: scoreRound(outside, theirs) },
    });
    expect(md).toContain(
      [
        "## Team and stakeholders",
        "",
        "| Area | The team | Stakeholders | Gap |",
        "|---|---|---|---|",
        "| Meeting real needs | 3.5 of 5 | 3.3 of 5 | down 0.2 |",
        "| Getting work to users | 4 of 5 | 2.6 of 5 | down 1.4, the views differ |",
        "| Learning as we go | 3 of 5 | 3 of 5 | no change |",
        "| Running our own work | 3.4 of 5 | Too few answers |  |",
      ].join("\n")
    );
  });

  it("carries the Psych Safety line as a note, never as a score", async () => {
    const dynamics = await check("team-dynamics");
    const round = teamRound(dynamics, every(dynamics, 4));
    const score = scoreRound(dynamics, round);
    const md = teamAssessmentMarkdown(round, {
      inst: dynamics,
      score,
      verdict: verdictLine(dynamics, score),
      psychSafety: "Psychological safety, from Psych Safety: 3.8 of 5 (Q3 round, 3 Nov 2026)",
    });
    expect(md).toContain(
      "Note: Psychological safety, from Psych Safety: 3.8 of 5 (Q3 round, 3 Nov 2026) It isn't part of this check's scores."
    );
    expect(md).not.toContain("| Psychological safety");
  });

  it("says a coach's own view is one person's, with its trend and For you, and no Sent to", async () => {
    const conflict = await check("conflict-level");
    const view = conflictView(
      conflict,
      { l2: [1, 1, 1] },
      {
        note: "Talk to both leads first.",
        sentTo: [{ route: "retro-topic", targetId: "c1", at: "2026-11-02T10:00:00.000Z" }],
      }
    );
    const score = scoreRound(conflict, view);
    const md = teamAssessmentMarkdown(view, {
      inst: conflict,
      score,
      verdict: verdictLine(conflict, score),
      trend: "Calming: from level 3 to 2 since 19 Oct 2026.",
      forYou: ["People hold back.", "A question for you: What is each person afraid of losing?"],
      sent: ["retro-topic"],
    });
    const lines = md.split("\n");
    expect(lines[0]).toBe("# Release-date disagreement");
    expect(lines[2]).toBe("One person's view.");
    expect(md).not.toContain("person answered");
    expect(md).not.toContain("totals only");
    expect(md).toContain(
      "Date: 2 November 2026\nSignals reach level 2: Protecting ourselves.\nCalming: from level 3 to 2 since 19 Oct 2026."
    );
    expect(md).toContain(
      "## For you\n\n- People hold back.\n- A question for you: What is each person afraid of losing?"
    );
    expect(md).not.toContain("## Sent to");
    expect(md).toContain("## Notes\n\nTalk to both leads first.");
  });
});
