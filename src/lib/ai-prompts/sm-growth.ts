/**
 * Copyable prompts for Scrum Master Growth (the tools plan's P3.5), from a
 * saved self-check: each area's label, score and band, and the change since
 * the check before when there is one. Never the check's name or note, the
 * audit, the growth plan's steps or their evidence: only area labels and
 * scores reach the prompt.
 */

import type { RoundScore } from "../assessments/score";
import { buildPreamble, formatTable, sanitizePromptCell } from "./prompt-utils";
import type { PromptDefinition } from "./types";

/** What the prompts read: the latest check's score, and the one before it. */
export interface SmGrowthPromptInput {
  score: RoundScore;
  previous?: RoundScore | null;
}

const two = (n: number) => String(Math.round(n * 100) / 100);

/** A change in words: "+0.5", "-0.25", "no change". */
function changeCell(now: number | null, before: number | null | undefined): string {
  if (now === null || before === null || before === undefined) return "—";
  const d = Math.round((now - before) * 100) / 100;
  if (d === 0) return "no change";
  return d > 0 ? `+${two(d)}` : two(d);
}

/** The prompts for a scored check; none while nothing in it scores. */
export function generateSmGrowthPrompts(input: SmGrowthPromptInput): PromptDefinition[] {
  const { score, previous } = input;
  const scored = score.dimensions.filter((d) => d.score !== null);
  if (!score.shown || scored.length === 0) return [];
  const max = two(score.range.max);
  const before = (id: string) => previous?.dimensions.find((d) => d.id === id)?.score;
  const headers = previous
    ? ["Area", `Score (of ${max})`, "Band", "Since the last check"]
    : ["Area", `Score (of ${max})`, "Band"];
  const table = formatTable(
    headers,
    score.dimensions.map((d) => {
      const cells = [
        sanitizePromptCell(d.label, 60),
        d.score === null ? "not answered" : two(d.score),
        d.band && d.score !== null ? sanitizePromptCell(d.band.label, 40) : "—",
      ];
      if (previous) cells.push(changeCell(d.score, before(d.id)));
      return cells;
    })
  );
  const context = `A Scrum Master rated their own practice in eight areas, from ${two(score.range.min)} ("Not yet") to ${max} ("I help others do it"). This is one person's view of themselves, not a validated test.`;

  return [
    {
      id: "sm-growth-reflect",
      title: "Reflect on my check",
      description: "Talk through what your areas say and where to grow next.",
      prompt:
        buildPreamble("Scrum Master Growth", context) +
        `## My areas\n\n${table}\n\n## Questions\n\n1. Which two areas would make the biggest difference to my team if I grew in them, and why?\n2. What might I be doing well in my strongest area that I could use in a weaker one?\n3. Suggest three questions I could ask my team to check whether my ratings match what they see.\n4. What would "one step better" look like in my lowest area within a sprint or two?`,
    },
    {
      id: "sm-growth-plan",
      title: "Plan small steps",
      description: "Turn your lowest areas into small steps for the next month.",
      prompt:
        buildPreamble("Scrum Master Growth", context) +
        `## My areas\n\n${table}\n\n## Questions\n\n1. For each of my two lowest areas, suggest one small step I could try in the next sprint.\n2. How would I know each step helped, without another self-check?\n3. What evidence could I note along the way (what I tried and what changed)?\n4. When would it be worth taking the check again?`,
    },
  ];
}
