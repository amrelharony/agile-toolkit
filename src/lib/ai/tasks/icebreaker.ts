/**
 * The Ice Breaker's AI task, the def (the prompt is in `icebreaker.server.ts`;
 * pages import `icebreaker.lite.ts`, which holds the fallback):
 *
 *   icebreaker.prompts  a kind (Would You Rather pairs or Team Spectrum
 *                       line-ups), a theme of 2 to 60 characters and a count
 *                       of 1 to 12, with the list's own lines to avoid (at
 *                       most 60) → that many pairs, each side up to 80
 *                       characters. A line-up's ends must be 30 or shorter:
 *                       the page leaves out a longer one (`usablePairs`).
 *
 * It reads only the theme the person types and the list's own lines: never a
 * room's answers, a teller's statements or anyone's name. At its caps the
 * input is about 30.5 KB in 3-byte text, inside `TOOL_AI_BODY_BUDGET`, so it
 * needs no fitter. Nothing here writes: the person adds the pairs they want,
 * through the tool's own lists, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { PROMPT_KINDS, PROMPTS_MAX, fallbackPrompts } from "./icebreaker.lite";

export {
  PROMPT_KINDS,
  PROMPTS_MAX,
  fallbackPrompts,
  promptsInput,
  tagsOfTheme,
  usablePairs,
} from "./icebreaker.lite";
export type { PromptKind } from "./icebreaker.lite";

// ── icebreaker.prompts ─────────────────────────────────────────────────

const side = z.string().trim().min(1).max(PROMPTS_MAX.side);

const promptsInputSchema = z.object({
  kind: z.enum(PROMPT_KINDS),
  theme: z.string().trim().min(PROMPTS_MAX.themeMin).max(PROMPTS_MAX.theme),
  count: z.number().int().min(1).max(PROMPTS_MAX.count),
  /** The list's own lines, so the answer doesn't repeat them. */
  avoid: z
    .array(z.object({ a: z.string().max(PROMPTS_MAX.side), b: z.string().max(PROMPTS_MAX.side) }))
    .max(PROMPTS_MAX.avoid)
    .optional(),
});

const promptsOutputSchema = z.object({
  pairs: z
    .array(z.object({ a: side, b: side }))
    .min(1)
    .max(PROMPTS_MAX.count),
});

export type PromptsInput = z.infer<typeof promptsInputSchema>;
export type PromptsOutput = z.infer<typeof promptsOutputSchema>;

export const icebreakerPromptsTask = defineAiTask({
  id: "icebreaker.prompts",
  toolId: "icebreaker",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: promptsInputSchema,
  output: promptsOutputSchema,
  fallback: fallbackPrompts,
  sample: {
    kind: "rather",
    theme: "remote work",
    count: 5,
    avoid: [{ a: "work from a café every day", b: "work from a cabin in the woods" }],
  },
});
