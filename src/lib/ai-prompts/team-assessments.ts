/**
 * Copyable prompts for Team Assessments (the tools plan's P3.1), from one
 * saved team round's totals: the check's name and what it looks at, each
 * dimension's label, score and band (and the statements that keep it out of
 * a band its score reaches), and how many answered. Never the round's name,
 * note, date, sprint or summary, and nothing per person: a round holds only
 * totals, and only those reach the prompt.
 */

import type { RoundScore } from "../assessments/score";
import type { AssessmentInstrument } from "../assessments/types";
import { buildPreamble, formatTable, sanitizePromptCell } from "./prompt-utils";
import type { PromptDefinition } from "./types";

/** What the prompts read: the check and the round's score on it. */
export interface TeamAssessmentPromptInput {
  instrument: Pick<AssessmentInstrument, "name" | "about" | "items">;
  score: RoundScore;
}

const two = (n: number) => String(Math.round(n * 100) / 100);

/** The prompts for a scored round; none while nothing in it scores. */
export function generateTeamAssessmentPrompts(
  input: TeamAssessmentPromptInput
): PromptDefinition[] {
  const { instrument, score } = input;
  const scored = score.dimensions.filter((d) => d.score !== null);
  if (!score.shown || scored.length === 0) return [];
  const max = two(score.range.max);
  const name = sanitizePromptCell(instrument.name, 80);
  const textOf = (id: string) => instrument.items.find((i) => i.id === id)?.text ?? id;
  const held = scored.flatMap((d) =>
    d.heldBy ? [`- ${d.label}: ${d.heldBy.map((id) => `"${textOf(id)}"`).join(" and ")}`] : []
  );
  const heldList =
    held.length > 0
      ? `\n\nA band here needs every statement of a dimension, not only a high average. Held back by its weakest:\n\n${held.join("\n")}`
      : "";
  const scores = formatTable(
    ["Dimension", `Score (of ${max})`, "Band"],
    score.dimensions.map((d) => [
      sanitizePromptCell(d.label, 60),
      d.score === null ? "too few answers" : two(d.score),
      d.band && d.score !== null ? sanitizePromptCell(d.band.label, 40) : "—",
    ])
  );
  const table = `${scores}${heldList}`;
  const overall = score.overall ? ` Overall: ${two(score.overall.score)} of ${max}.` : "";
  const context = `Check: "${name}" (${sanitizePromptCell(instrument.about, 300)}). ${score.minimumResponses ? "At least " : ""}${score.responses} people answered; only the totals per statement are kept, never anyone's own answers. Scores run from ${two(score.range.min)} to ${max}.${overall} These are conversation starters, not validated test scores: never rank teams or people with them.`;

  return [
    {
      id: "team-assessments-talk",
      title: "Talk it through",
      description: "Plan a short team conversation about this round's results.",
      prompt:
        buildPreamble("Team Assessments", context) +
        `## Scores by dimension\n\n${table}\n\n## Questions\n\n1. Which two dimensions deserve the team's time first, and why?\n2. Suggest three open questions that help the team talk about the lowest dimension without blaming anyone.\n3. What might the team be doing well that keeps the highest dimension strong?\n4. Plan a 30-minute conversation: an opening, the discussion and how to close with one agreed change.`,
    },
    {
      id: "team-assessments-experiments",
      title: "Small experiments",
      description: "Turn the weakest dimensions into small experiments for the next sprint.",
      prompt:
        buildPreamble("Team Assessments", context) +
        `## Scores by dimension\n\n${table}\n\n## Questions\n\n1. For each of the two lowest dimensions, suggest one small experiment the team could try in one sprint.\n2. How would the team know, without another survey, whether each experiment helped?\n3. What could go wrong with each experiment, and how would the team notice early?\n4. When would it be worth running this check again?`,
    },
  ];
}
