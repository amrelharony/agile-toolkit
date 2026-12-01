/**
 * The Hiring Kit's AI tasks, the defs (the prompts are in
 * `hiring-kit.server.ts`; pages import `hiring-kit.lite.ts`, which holds the
 * fallbacks):
 *
 *   hiring-kit.draft_questions   the role, its template and summary, one
 *                                competency with its why and anchors, the
 *                                kinds wanted (optional) and the plan's
 *                                question texts → up to 6 questions, each
 *                                with 1–4 things to listen for and up to 2
 *                                follow-ups. Without AI: the bank.
 *   hiring-kit.review_questions  the role and the plan's questions → only
 *                                the ones with an issue (closed, leading,
 *                                two in one, vague, not about the work), at
 *                                most 20, each with an optional rewrite.
 *                                Without AI: the question checks.
 *
 * AI drafts and reviews questions only: no input holds a candidate, an
 * interviewer, a note or a score, so neither task is the owner's only.
 * Nothing here writes: the page shows the suggestions, and the person adds
 * the ones they want, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { HIRING_QUESTION_KINDS, HIRING_ROLE_TEMPLATES } from "@/lib/stores/workspace-types";
import { HIRING_QUESTION_FLAGS } from "@/lib/hiring/flags";
import { HIRING_AI_CAPS, fallbackDraftQuestions, fallbackReviewQuestions } from "./hiring-kit.lite";

export { HIRING_AI_CAPS, fallbackDraftQuestions, fallbackReviewQuestions } from "./hiring-kit.lite";

const C = HIRING_AI_CAPS;

const draftInput = z.object({
  role: z.string().trim().min(1).max(C.role),
  template: z.enum(HIRING_ROLE_TEMPLATES),
  summary: z.string().trim().max(C.summary),
  competency: z.object({
    name: z.string().trim().min(1).max(C.name),
    why: z.string().trim().max(C.why),
    low: z.string().trim().max(C.line),
    high: z.string().trim().max(C.line),
  }),
  /** The kinds of question wanted; all kinds when absent. */
  kinds: z.array(z.enum(HIRING_QUESTION_KINDS)).max(C.kinds).optional(),
  /** Every question text in the plan, so the answer doesn't repeat them. */
  existing: z.array(z.string().max(C.text)).max(C.existing),
});

const draftOutput = z.object({
  questions: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(C.text),
        kind: z.enum(HIRING_QUESTION_KINDS),
        lookFor: z.array(z.string().trim().min(1).max(C.line)).min(1).max(C.lookFor),
        followUps: z.array(z.string().trim().min(1).max(C.line)).max(C.followUps).optional(),
      })
    )
    .max(C.drafted),
});

export type HiringDraftQuestionsInput = z.infer<typeof draftInput>;
export type HiringDraftQuestionsOutput = z.infer<typeof draftOutput>;

export const hiringDraftQuestionsTask = defineAiTask({
  id: "hiring-kit.draft_questions",
  toolId: "hiring-kit",
  tier: "full",
  effort: "low",
  maxTokens: 6144,
  input: draftInput,
  output: draftOutput,
  fallback: fallbackDraftQuestions,
  sample: {
    role: "Scrum Master, payments team",
    template: "scrum-master",
    summary: "A Scrum Master for a team of six that ships payment features every two weeks.",
    competency: {
      name: "Facilitation",
      why: "The team's events need someone who helps the room reach a result.",
      low: "Keeps to the agenda even when the room has stopped working.",
      high: "Notices when a meeting stalls and changes the format so people can decide.",
    },
    existing: [],
  },
});

const reviewInput = z.object({
  role: z.string().trim().min(1).max(C.role),
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(C.id),
        text: z.string().trim().min(1).max(C.text),
      })
    )
    .min(1)
    .max(C.existing),
});

const reviewOutput = z.object({
  reviews: z
    .array(
      z.object({
        id: z.string().min(1).max(C.id),
        issues: z.array(z.enum(HIRING_QUESTION_FLAGS)).min(1).max(C.issues),
        rewrite: z.string().trim().min(1).max(C.text).optional(),
      })
    )
    .max(C.reviews),
});

export type HiringReviewQuestionsInput = z.infer<typeof reviewInput>;
export type HiringReviewQuestionsOutput = z.infer<typeof reviewOutput>;

export const hiringReviewQuestionsTask = defineAiTask({
  id: "hiring-kit.review_questions",
  toolId: "hiring-kit",
  tier: "flash",
  effort: "low",
  maxTokens: 8192,
  input: reviewInput,
  output: reviewOutput,
  fallback: fallbackReviewQuestions,
  sample: {
    role: "Product Owner",
    questions: [
      { id: "q1", text: "Do you like working with stakeholders?" },
      { id: "q2", text: "Tell me about a time you said no to an important stakeholder." },
      { id: "q3", text: "How do you order the backlog and how do you write items?" },
    ],
  },
});
