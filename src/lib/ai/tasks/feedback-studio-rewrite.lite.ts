/**
 * Feedback Studio's rewrite task, the lite half the Write tab imports (no
 * zod; the def, with its schemas, is `feedback-studio-rewrite.ts` and loads
 * on first AI use): the caps, the input builder, the answer without AI
 * ("Tidy without AI") and the one ref. A trio of its own, so the Write tab
 * never loads the summary's (and through it the assessment engine).
 *
 * The input holds the note's filled parts only, by id, each with every For
 * word and team member's name swapped for "[name n]" first; never For,
 * the team member it is for, or any other note. The person picks Use or
 * Use all; nothing changes until then.
 */

import { lazyAiTask } from "../task-ref";
import { feedbackChecks, tidyPart } from "@/lib/feedback-studio/checks";
import {
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_ID_MAX,
  FEEDBACK_PART_MAX,
  FEEDBACK_PARTS_MAX,
  feedbackPart,
  isFeedbackKind,
  isFeedbackModel,
  isFeedbackTone,
  type FeedbackKind,
  type FeedbackModel,
  type FeedbackTone,
} from "@/lib/feedback-studio/models";
import { maskNames } from "@/lib/feedback-studio/names";
import { cutText } from "@/lib/utils/cut-text";
import type { FeedbackRewriteInput, FeedbackRewriteOutput } from "./feedback-studio-rewrite";

export type { FeedbackRewriteInput, FeedbackRewriteOutput } from "./feedback-studio-rewrite";

/**
 * The task's caps (the schema and the fallback both hold to them). A part
 * is FEEDBACK_PART_MAX characters on the page; with its names swapped for
 * "[name n]" it can grow, so the task takes twice that, and the page drops
 * a reworded part that is still over FEEDBACK_PART_MAX once the names are
 * back.
 */
export const FEEDBACK_REWRITE_MAX = {
  parts: FEEDBACK_PARTS_MAX,
  partId: FEEDBACK_PART_ID_MAX,
  text: FEEDBACK_PART_MAX * 2,
  notes: 4,
  note: 160,
} as const;

/** The fallback's note when no check fires. */
export const REWRITE_READS_CLEARLY = "It reads clearly: nothing to change.";

/** The note a rewrite starts from: what the page holds. */
export interface RewriteSource {
  model: FeedbackModel;
  kind: FeedbackKind;
  for?: string;
  parts: Readonly<Record<string, string | undefined>>;
}

/**
 * The rewrite's input for a note: its filled parts in the model's order,
 * each with names swapped out (`roster` is the team list's names without
 * examples, with the For member's), and the map that puts them back.
 */
export function feedbackRewriteInputFor(
  note: RewriteSource,
  tone: FeedbackTone,
  roster: readonly string[]
): { input: FeedbackRewriteInput; names: Record<string, string> } {
  const filled = FEEDBACK_MODEL_DEFS[note.model].parts
    .map((p) => ({ id: p.id, text: (note.parts[p.id] ?? "").trim() }))
    .filter((p) => p.text.length > 0)
    .map((p) => ({ id: p.id, text: cutText(p.text, FEEDBACK_PART_MAX) }));
  const masked = maskNames(filled, { forName: note.for, roster });
  const parts = masked.parts.map((p) => ({
    id: p.id,
    text: cutText(p.text, FEEDBACK_REWRITE_MAX.text),
  }));
  return {
    input: { model: note.model, kind: note.kind, tone, parts },
    names: masked.names,
  };
}

const within = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;

/** Why `i` is outside the input's caps, or null (the schema checks the same). */
export function rewriteInputProblem(i: unknown): string | null {
  if (!i || typeof i !== "object") return "There is no note to reword.";
  const x = i as Partial<FeedbackRewriteInput>;
  if (!isFeedbackModel(x.model)) return "Pick a model.";
  if (!isFeedbackKind(x.kind)) return "Pick something to keep or to change.";
  if (!isFeedbackTone(x.tone)) return "Pick a tone.";
  if (
    !Array.isArray(x.parts) ||
    x.parts.length < 1 ||
    x.parts.length > FEEDBACK_REWRITE_MAX.parts
  ) {
    return "Write something in a box first.";
  }
  for (const p of x.parts) {
    if (!p || typeof p !== "object") return "Write something in a box first.";
    if (!within(p.id, FEEDBACK_REWRITE_MAX.partId) || !within(p.text, FEEDBACK_REWRITE_MAX.text)) {
      return "Write something in a box first.";
    }
  }
  return null;
}

/**
 * The answer without AI: each part tidied (spaces, a capital, a closing
 * mark), and as notes the first four checks under the boxes, or "It reads
 * clearly". Throws on input the schema refuses.
 */
export function feedbackRewriteFallback(i: FeedbackRewriteInput): FeedbackRewriteOutput {
  const problem = rewriteInputProblem(i);
  if (problem) throw new Error(problem);
  const parts = i.parts.map((p) => ({
    id: p.id.trim(),
    text: cutText(
      tidyPart(p.text, { question: feedbackPart(i.model, p.id.trim())?.question }),
      FEEDBACK_REWRITE_MAX.text
    ),
  }));
  const byId: Record<string, string> = {};
  for (const p of i.parts) byId[p.id.trim()] = p.text;
  const tips = feedbackChecks(i.model, i.kind, byId)
    .map((c) => cutText(c.text, FEEDBACK_REWRITE_MAX.note))
    .slice(0, FEEDBACK_REWRITE_MAX.notes);
  return { parts, notes: tips.length > 0 ? tips : [REWRITE_READS_CLEARLY] };
}

export const feedbackRewriteTask = lazyAiTask<FeedbackRewriteInput, FeedbackRewriteOutput>(
  {
    id: "feedback-studio.rewrite",
    toolId: "feedback-studio",
    fallback: feedbackRewriteFallback,
  },
  () => import("./feedback-studio-rewrite").then((m) => m.feedbackRewriteTask)
);
