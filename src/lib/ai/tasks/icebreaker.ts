/**
 * The Ice Breaker's AI tasks, the defs (the prompts are in
 * `icebreaker.server.ts`; pages import `icebreaker.lite.ts`, which holds the
 * fallbacks):
 *
 *   icebreaker.prompts  a kind (Would You Rather pairs or Team Spectrum
 *                       line-ups), a theme of 2 to 60 characters and a count
 *                       of 1 to 12, with the list's own lines to avoid (at
 *                       most 60) → that many pairs, each side up to 80
 *                       characters. A line-up's ends must be 30 or shorter:
 *                       the page leaves out a longer one (`usablePairs`).
 *   icebreaker.words    a purpose (bingo words or words to draw), a theme of
 *                       2 to 60 characters and a count of 1 to 40, with the
 *                       list's own words to avoid (at most 100, each up to
 *                       32) → that many words, each up to 32 characters.
 *
 * They read only the theme the person types and the list's own lines: never
 * a room's answers, a teller's statements, a game's players or anyone's
 * name. At their caps the inputs are about 30.5 KB and 10.2 KB in 3-byte
 * text, inside `TOOL_AI_BODY_BUDGET`, so neither needs a fitter. Nothing here
 * writes: the person adds what they want, through the tool's own lists, with
 * Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import {
  PROMPT_KINDS,
  PROMPTS_MAX,
  WORD_PURPOSES,
  WORDS_MAX,
  fallbackPrompts,
  fallbackWords,
} from "./icebreaker.lite";

export {
  PROMPT_KINDS,
  PROMPTS_MAX,
  WORD_PURPOSES,
  WORDS_DEFAULT_COUNT,
  WORDS_MAX,
  fallbackPrompts,
  fallbackWords,
  promptsInput,
  tagsOfTheme,
  usablePairs,
  usableWords,
  wordsInput,
} from "./icebreaker.lite";
export type { PromptKind, WordPurpose } from "./icebreaker.lite";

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

// ── icebreaker.words ───────────────────────────────────────────────────

const wordsInputSchema = z.object({
  purpose: z.enum(WORD_PURPOSES),
  theme: z.string().trim().min(WORDS_MAX.themeMin).max(WORDS_MAX.theme),
  count: z.number().int().min(1).max(WORDS_MAX.count),
  /** The list's own words, so the answer doesn't repeat them. */
  avoid: z.array(z.string().max(WORDS_MAX.word)).max(WORDS_MAX.avoid).optional(),
});

const wordsOutputSchema = z.object({
  words: z.array(z.string().trim().min(1).max(WORDS_MAX.word)).min(1).max(WORDS_MAX.count),
});

export type WordsInput = z.infer<typeof wordsInputSchema>;
export type WordsOutput = z.infer<typeof wordsOutputSchema>;

export const icebreakerWordsTask = defineAiTask({
  id: "icebreaker.words",
  toolId: "icebreaker",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: wordsInputSchema,
  output: wordsOutputSchema,
  fallback: fallbackWords,
  sample: {
    purpose: "bingo",
    theme: "sprint review",
    count: 12,
    avoid: ["Velocity", "Demo"],
  },
});
