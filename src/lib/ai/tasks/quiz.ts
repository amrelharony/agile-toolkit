/**
 * Quiz's AI task, the def: draft practice questions on a topic for one of
 * the person's quizzes (the shape P3.0 §2.1 fixes: a topic, a level, the
 * kinds, how many and the quiz's prompts already in it). Every drafted
 * question is checked against the engine's own rules (`questionProblems`),
 * and only the well-formed ones are kept. On the page each arrives
 * unchecked, so nothing an AI wrote is played until the person marks it as
 * checked. The fallback and the caps live in `quiz.lite.ts`, which the
 * draft panel imports. The prompt lives in `quiz.server.ts`.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { questionProblems } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import {
  QUIZ_DRAFT_COUNT_MAX,
  QUIZ_DRAFT_EXISTING_MAX,
  QUIZ_DRAFT_KINDS,
  QUIZ_DRAFT_LEVELS,
  QUIZ_DRAFT_PROMPT_MAX,
  QUIZ_DRAFT_TOPIC_MAX,
  quizDraftFallback,
} from "./quiz.lite";

export {
  QUIZ_DRAFT_COUNT_MAX,
  QUIZ_DRAFT_EXISTING_MAX,
  QUIZ_DRAFT_KINDS,
  QUIZ_DRAFT_LEVELS,
  QUIZ_DRAFT_TOPIC_MAX,
  builtInMatches,
  quizDraftFallback,
  quizDraftInputFor,
} from "./quiz.lite";

const input = z.object({
  topic: z.string().trim().min(1).max(QUIZ_DRAFT_TOPIC_MAX),
  level: z.enum(QUIZ_DRAFT_LEVELS),
  kinds: z.array(z.enum(QUIZ_DRAFT_KINDS)).min(1).max(QUIZ_DRAFT_KINDS.length),
  count: z.number().int().min(1).max(QUIZ_DRAFT_COUNT_MAX),
  /** The prompts already in the quiz, so the drafts don't repeat them. */
  existing: z.array(z.string().max(QUIZ_DRAFT_PROMPT_MAX)).max(QUIZ_DRAFT_EXISTING_MAX),
});

const question = z
  .object({
    kind: z.enum(QUIZ_DRAFT_KINDS),
    prompt: z.string().trim().min(1).max(QUIZ_CAPS.prompt),
    options: z
      .array(z.string().trim().min(1).max(QUIZ_CAPS.option))
      .min(QUIZ_CAPS.minOptions)
      .max(QUIZ_CAPS.maxOptions),
    answer: z.array(z.number().int().min(0)).max(QUIZ_CAPS.maxOptions),
    explain: z.string().trim().max(QUIZ_CAPS.explain).optional(),
  })
  .refine((q) => questionProblems(q).length === 0, {
    message: "not a well-formed quiz question",
  });

const output = z.object({
  questions: z.array(question).min(1).max(QUIZ_DRAFT_COUNT_MAX),
});

export type QuizDraftInput = z.infer<typeof input>;
export type QuizDraftOutput = z.infer<typeof output>;

export const quizDraftTask = defineAiTask({
  id: "quiz.draft",
  toolId: "quiz",
  tier: "full",
  effort: "low",
  maxTokens: 6144,
  input,
  output,
  fallback: quizDraftFallback,
  sample: {
    topic: "The Sprint Review",
    level: "new",
    kinds: ["single", "multi", "truefalse", "order"],
    count: 4,
    existing: [],
  },
});
