/**
 * Feedback Studio's rewrite task, the def (the prompt is in
 * `feedback-studio-rewrite.server.ts`; the Write tab imports
 * `feedback-studio-rewrite.lite.ts`, which holds the fallback):
 *
 *   feedback-studio.rewrite  a note's filled parts (by id, names swapped for
 *                            "[name n]"), its model, whether it is something
 *                            to keep or to change, and a tone → each part
 *                            reworded, and up to four short notes on what
 *                            changed. Without AI: each part tidied, and the
 *                            checks under the boxes as notes.
 *
 * Nothing here writes: the page shows each changed part, and the person
 * picks Use or Use all, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { FEEDBACK_KINDS, FEEDBACK_MODELS, FEEDBACK_TONES } from "@/lib/feedback-studio/models";
import { FEEDBACK_REWRITE_MAX, feedbackRewriteFallback } from "./feedback-studio-rewrite.lite";

export { FEEDBACK_REWRITE_MAX, feedbackRewriteFallback } from "./feedback-studio-rewrite.lite";

const part = z.object({
  id: z.string().trim().min(1).max(FEEDBACK_REWRITE_MAX.partId),
  text: z.string().trim().min(1).max(FEEDBACK_REWRITE_MAX.text),
});

const input = z.object({
  model: z.enum(FEEDBACK_MODELS),
  kind: z.enum(FEEDBACK_KINDS),
  tone: z.enum(FEEDBACK_TONES),
  parts: z.array(part).min(1).max(FEEDBACK_REWRITE_MAX.parts),
});

const output = z.object({
  parts: z.array(part).max(FEEDBACK_REWRITE_MAX.parts),
  notes: z
    .array(z.string().trim().min(1).max(FEEDBACK_REWRITE_MAX.note))
    .max(FEEDBACK_REWRITE_MAX.notes),
});

export type FeedbackRewriteInput = z.infer<typeof input>;
export type FeedbackRewriteOutput = z.infer<typeof output>;

export const feedbackRewriteTask = defineAiTask({
  id: "feedback-studio.rewrite",
  toolId: "feedback-studio",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: feedbackRewriteFallback,
  sample: {
    model: "sbi",
    kind: "change",
    tone: "plain",
    parts: [
      { id: "situation", text: "in yesterday's standup" },
      { id: "behaviour", text: "you always talk over [name 1], its rude" },
      { id: "impact", text: "she stopped giving her update and we missed her blocker" },
    ],
  },
});
