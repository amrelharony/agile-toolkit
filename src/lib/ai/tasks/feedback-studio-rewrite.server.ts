/**
 * Feedback Studio's rewrite prompt (server half). The browser sends part
 * ids and text only; each part's label and prompt come from the models
 * here. The runner adds the agile-only scope rule, the guardrail and the
 * JSON shape, and wraps `user()` in `<user_content>`: the note is the
 * person's own words, so it is data.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import {
  FEEDBACK_KIND_LABELS,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_TONE_LABELS,
  feedbackPart,
} from "@/lib/feedback-studio/models";
import { FEEDBACK_REWRITE_MAX, feedbackRewriteTask } from "./feedback-studio-rewrite";

const TONE_RULE: Record<keyof typeof FEEDBACK_TONE_LABELS, string> = {
  plain: "Plainer: short sentences and everyday words.",
  warm: "Warmer: kind and appreciative, without softening the facts away.",
  direct: "More direct: say the point first, clearly and respectfully.",
};

export const feedbackRewritePrompt = defineAiPrompt(feedbackRewriteTask, {
  system: [
    "You help someone reword feedback they will give a colleague, part by part, in the model they chose.",
    "Keep every fact. Never add events, dates, numbers, names or anything the person didn't write.",
    "Describe actions, not character: no labels for the person.",
    "Put feelings in the first person (I felt…).",
    "Keep every placeholder like [name 1] exactly as written; never guess who it is.",
    "Give back one part for each part id you were given, with the same id, and no new ids.",
    `Each part at most ${FEEDBACK_REWRITE_MAX.text} characters, in plain words, sentence case, no lists or emoji.`,
    `Add up to ${FEEDBACK_REWRITE_MAX.notes} notes, each a few words on what you changed and why.`,
  ].join(" "),
  user: ({ model, kind, tone, parts }) =>
    [
      `Model: ${FEEDBACK_MODEL_DEFS[model].name}`,
      `About: ${FEEDBACK_KIND_LABELS[kind]}`,
      `Tone: ${TONE_RULE[tone]}`,
      "Parts (id, what goes in it, then the text):",
      ...parts.map((p) => {
        const def = feedbackPart(model, p.id);
        return `- ${p.id} (${def ? `${def.label}: ${def.prompt}` : "a part"}): ${p.text}`;
      }),
    ].join("\n"),
});
