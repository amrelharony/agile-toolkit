// @vitest-environment node
/**
 * Team Assessments' copyable prompts (lib/ai-prompts/team-assessments):
 * the check, each dimension's score and band, and how many answered, from
 * one saved round's totals. Never the round's name, note, date, sprint or
 * summary; none while nothing in the round scores.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { generateTeamAssessmentPrompts } from "@/lib/ai-prompts/team-assessments";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { check, every, teamRound } from "../team-assessments/fixtures";

let zombie: AssessmentInstrument;
beforeAll(async () => {
  zombie = await check("zombie-scrum");
});

describe("generateTeamAssessmentPrompts", () => {
  it("gives the check, its scores and bands, and how many answered", () => {
    const round = teamRound(zombie, { needs: 2, release: 4, learning: 3, autonomy: null });
    const prompts = generateTeamAssessmentPrompts({
      instrument: zombie,
      score: scoreRound(zombie, round),
    });
    expect(prompts.map((p) => p.id)).toEqual([
      "team-assessments-talk",
      "team-assessments-experiments",
    ]);
    const text = prompts[0].prompt;
    expect(text).toContain('Check: "Zombie Scrum check"');
    // A show of hands isn't anonymous: the prompt never claims it was.
    expect(text).toContain(
      "10 people answered; only the totals per statement are kept, never anyone's own answers."
    );
    expect(text).not.toMatch(/anonymous/i);
    expect(text).toContain("| Meeting real needs | 2 | Needs attention |");
    expect(text).toContain("| Getting work to users | 4 | Strong |");
    expect(text).toContain("| Running our own work | too few answers | — |");
    expect(text).toContain("never rank teams or people");
    expect(text).not.toContain("Held back");
  });

  it("names the statement that keeps a zone out of its band", async () => {
    const fluency = await check("fluency-zones");
    const round = teamRound(fluency, { ...every(fluency, 3), delivering: 4 });
    round.counts["delivering-3"] = [0, 5, 5, 0];
    const [talk] = generateTeamAssessmentPrompts({
      instrument: fluency,
      score: scoreRound(fluency, round),
    });
    expect(talk.prompt).toContain("| Delivering | 3.5 | Not yet fluent |");
    expect(talk.prompt).toContain(
      'A band here needs every statement of a dimension, not only a high average. Held back by its weakest:\n\n- Delivering: "Our code stays easy to change as it grows."\n'
    );
  });

  it("never carries the round's name, note, date, sprint or summary", () => {
    const round = teamRound(zombie, every(zombie, 3), {
      name: "Planted round name",
      note: "Planted note",
      date: "2026-01-23",
      sprintId: "spr_planted",
      summary: {
        text: "Planted summary",
        focus: [{ dimensionId: "needs", text: "Planted focus" }],
        source: "ai",
        at: "2026-01-23T10:00:00.000Z",
      },
    });
    const all = generateTeamAssessmentPrompts({
      instrument: zombie,
      score: scoreRound(zombie, round),
    })
      .map((p) => p.prompt)
      .join("\n");
    expect(all).not.toMatch(/Planted|spr_planted|2026-01-23/);
  });

  it("gives none while nothing scores", () => {
    const round = teamRound(zombie, every(zombie, null));
    expect(
      generateTeamAssessmentPrompts({ instrument: zombie, score: scoreRound(zombie, round) })
    ).toEqual([]);
  });
});
