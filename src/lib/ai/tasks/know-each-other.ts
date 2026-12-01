/**
 * Know Each Other's AI task, the def (the prompt is in
 * `know-each-other.server.ts`; pages import `know-each-other.lite.ts`, which
 * holds the fallback):
 *
 *   know-each-other.prompts  a part (user manual prompts, personal map
 *                            branches or the game's fact prompts), a theme
 *                            (empty means general), a count, and the
 *                            prompts already in that list → that many new
 *                            prompts, each a short label and a question.
 *                            Without AI: the part's own bank, the lines
 *                            the theme names first.
 *
 * Only prompt wording goes in: never anyone's answers, facts or names.
 * Nothing here writes: the page shows the suggestions, and the person adds
 * the ones they want to the list, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { KNOW_PROMPT_PARTS } from "@/lib/know-each-other/prompts";
import { KNOW_PROMPTS_CAPS, fallbackKnowPrompts } from "./know-each-other.lite";

export { KNOW_PROMPTS_ASK, KNOW_PROMPTS_CAPS, fallbackKnowPrompts } from "./know-each-other.lite";

const input = z.object({
  part: z.enum(KNOW_PROMPT_PARTS),
  /** What the prompts are about ("remote team"); empty means general. */
  theme: z.string().trim().max(KNOW_PROMPTS_CAPS.theme),
  count: z.number().int().min(1).max(KNOW_PROMPTS_CAPS.count),
  /** The list's current prompts (the facilitator's wording), so the answer doesn't repeat them. */
  existing: z
    .array(
      z.object({
        label: z.string().trim().max(KNOW_PROMPTS_CAPS.label),
        text: z.string().trim().max(KNOW_PROMPTS_CAPS.text),
      })
    )
    .max(KNOW_PROMPTS_CAPS.existing),
});

const output = z.object({
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(KNOW_PROMPTS_CAPS.label),
        text: z.string().trim().min(1).max(KNOW_PROMPTS_CAPS.text),
      })
    )
    .min(1)
    .max(KNOW_PROMPTS_CAPS.count),
});

export type KnowPromptsAiInput = z.infer<typeof input>;
export type KnowPromptsAiOutput = z.infer<typeof output>;

export const knowPromptsTask = defineAiTask({
  id: "know-each-other.prompts",
  toolId: "know-each-other",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: fallbackKnowPrompts,
  sample: { part: "manual", theme: "Remote team", count: 6, existing: [] },
});
