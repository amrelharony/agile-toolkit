/**
 * Know Each Other's AI prompt (server half). The runner adds the agile-only
 * scope rule, the guardrail and the JSON-shape line, and wraps `user()` in
 * `<user_content>`: the theme and the list's prompts are the team's own
 * wording, so they are data. Nobody's answers, facts or names are ever in
 * the input.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { KNOW_PROMPTS_CAPS, knowPromptsTask } from "./know-each-other";

const PART_NAMES = {
  manual: "user manual prompts",
  map: "personal map branches",
  facts: "fact prompts for a guessing game",
} as const;

export const knowPromptsPrompt = defineAiPrompt(knowPromptsTask, {
  system: [
    "You write optional, kind questions that help teammates get to know each other at work.",
    "You get the kind of list, a theme and a number, and the items already in the list. Write that many new items, each with a short label and one question.",
    "For user manual prompts, the label is the prompt's short name (for example 'How I like feedback') and the question asks how the person likes to work.",
    "For personal map branches, the label names the branch (for example 'What I do for fun') and the question invites a few short things about the person's interests beyond the daily work.",
    "For fact prompts for a guessing game, the label is a tag of 2 to 4 words and the question invites a surprising but harmless fact that teammates could try to guess.",
    `A label is at most ${KNOW_PROMPTS_CAPS.label} characters and a question at most ${KNOW_PROMPTS_CAPS.text}.`,
    "One question per item. Plain words, sentence case, no numbering, no emoji, no names of real people or companies.",
    "Never ask about health, money, family, relationships, religion, politics, where someone is from, or other private details.",
    "Do not repeat or reword the items already in the list. A theme of 'general' means a team in general.",
  ].join(" "),
  user: ({ part, theme, count, existing }) =>
    [
      `List: ${PART_NAMES[part]}`,
      `Theme: ${theme.trim() || "general"}`,
      `Number of items: ${count}`,
      ...(existing.length > 0
        ? [
            "Already in the list (label: question):",
            ...existing.map((e) => `- ${e.label}: ${e.text}`),
          ]
        : []),
    ].join("\n"),
});
