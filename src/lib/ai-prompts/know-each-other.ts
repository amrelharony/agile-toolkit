import type { PromptDefinition } from "./types";
import { buildPreamble, wrapUserContent } from "./prompt-utils";
import type { KnowPromptLine } from "../know-each-other/prompts";
import { KNOW_PART_HEADINGS, KNOW_PART_NAMES, partInSentence } from "../know-each-other/credit";

/** One person's manual and map inside a sentence, from the one place their names live (D4). */
const MANUAL = partInSentence(KNOW_PART_HEADINGS.manual);
const MAP = partInSentence(KNOW_PART_HEADINGS.map);

/** What the copyable prompts may say: sizes and the prompt wording, never a name or an answer. */
export interface KnowPromptsContext {
  /** How many people are on the Team page (examples left out). */
  teamSize: number;
  /** How many people have entries here (examples left out). */
  people: number;
  manual: readonly KnowPromptLine[];
  map: readonly KnowPromptLine[];
}

const listOf = (lines: readonly KnowPromptLine[]) =>
  lines.length > 0 ? lines.map((l) => `- ${l.label}: ${l.text}`).join("\n") : "(none)";

/**
 * Copyable prompts over Know Each Other: how big the team is, how many
 * people have entries, and the facilitator's own prompt lists (user manual
 * prompts and personal map branches). Never a person's name, answer, map
 * item, fact or Johari word. The lists are typed by people, so they are
 * wrapped as untrusted content.
 */
export function generateKnowEachOtherPrompts(ctx: KnowPromptsContext): PromptDefinition[] {
  const data = wrapUserContent(
    [
      `Team size: ${ctx.teamSize}`,
      `People with entries so far: ${ctx.people}`,
      "",
      `${KNOW_PART_HEADINGS.manual} prompts (label: question):`,
      listOf(ctx.manual),
      "",
      `${KNOW_PART_HEADINGS.map} branches (label: question):`,
      listOf(ctx.map),
    ].join("\n")
  );
  const preamble = buildPreamble(
    "Know Each Other",
    `It holds a ${MANUAL} and a ${MAP} for each teammate, written by the people themselves; only the team's size and the prompt lists are shared here.`
  );
  return [
    {
      id: "know-each-other-session",
      title: "Plan a get-to-know session",
      description: "A short session where the team shares its manuals and maps.",
      prompt:
        preamble +
        `## The team and its prompts\n\n${data}\n\n## Questions\n\n1. Plan a 45-minute session for this team to share their ${partInSentence(KNOW_PART_NAMES.manual)} and ${partInSentence(KNOW_PART_NAMES.map)}, with timings.\n2. Which three prompts would you start with, and why?\n3. How can people take part without sharing more than they want to?`,
    },
    {
      id: "know-each-other-review-prompts",
      title: "Review the prompts",
      description: "Check the prompt lists are clear, kind and easy to skip.",
      prompt:
        preamble +
        `## The team and its prompts\n\n${data}\n\n## Questions\n\n1. Which prompts are unclear, or could feel too personal at work? Suggest better wording.\n2. What is missing for this team that a new teammate would want to know?\n3. Suggest two branches for the ${MAP} that would spark good conversations.`,
    },
  ];
}
