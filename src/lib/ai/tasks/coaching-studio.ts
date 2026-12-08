/**
 * Coaching Studio's talk tasks, the defs (prompts in
 * coaching-studio.server.ts; pages import `coaching-studio.lite.ts`, which
 * holds the fallbacks):
 *
 *   coaching-studio.next_question  a session about your own situation (the
 *                                  model, what's going on, the step, the
 *                                  talk so far) → one open question
 *   coaching-studio.sum_up         the same talk → the person's own points
 *                                  as lines under the guide's steps, and
 *                                  up to 3 tools that might help
 *
 * Only a session about your own situation reaches them: no field holds a
 * coachee's words. The page swaps team-list names for "Teammate A" and
 * takes out the emails and phone numbers it can spot before it sends.
 * The talk's turns show without an accept step (they are the conversation,
 * never stored in a record); summed-up lines are added only when the
 * person accepts them, with Undo.
 *
 * The practice tasks (coaching-studio.reply and .debrief) are the
 * `coaching-practice` trio.
 */

import { z } from "zod";
import { defineAiTask, type SchemaOf } from "../define-task";
import { ALL_STEP_IDS, COACH_FORMATS } from "@/lib/coaching/models";
import { SITUATIONS } from "@/lib/coaching/situations";
import { COACH_MODELS } from "@/lib/stores/workspace-types";
import { COACH_TALK_MAX, nextQuestionFallback, sumUpFallback } from "./coaching-studio.lite";

export {
  COACH_TALK_MAX,
  TAKE_AWAY_QUESTION,
  cleanFocus,
  cutAtSentence,
  firstStep,
  isModelStep,
  nextQuestionFallback,
  stepQuotas,
  sumUpFallback,
} from "./coaching-studio.lite";

const M = COACH_TALK_MAX;

const Text = (min: number, max: number) => z.string().trim().min(min).max(max);

const StepId = z.enum(ALL_STEP_IDS as [string, ...string[]]);
const SituationId = z.enum(SITUATIONS.map((s) => s.id) as [string, ...string[]]);

const TalkTurn = z.object({
  role: z.enum(["coach", "me"]),
  text: Text(1, M.turn),
  step: StepId.optional(),
});

const talkFields = {
  model: z.enum(COACH_MODELS),
  kind: SituationId.optional(),
  about: Text(1, M.about),
  turns: z.array(TalkTurn).max(M.turns),
};

const nextQuestionInput = z
  .object({ ...talkFields, step: StepId, focus: z.string().trim().max(M.focus).optional() })
  .refine((i) => COACH_FORMATS[i.model].sections.some((s) => s.id === i.step), {
    message: "The step isn't one of the model's.",
    path: ["step"],
  });

const nextQuestionOutput = z.object({
  question: Text(1, M.question),
  step: z.string().trim().max(M.step),
  why: z.string().trim().max(M.why).optional(),
  finish: z.boolean().optional(),
  concern: z.boolean().optional(),
});

export type NextQuestionInput = SchemaOf<typeof nextQuestionInput>;
export type NextQuestionOutput = SchemaOf<typeof nextQuestionOutput>;

export const coachNextQuestionTask = defineAiTask({
  id: "coaching-studio.next_question",
  toolId: "coaching-studio",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: nextQuestionInput,
  output: nextQuestionOutput,
  fallback: nextQuestionFallback,
  sample: {
    model: "grow",
    kind: "status-daily",
    about:
      "Our Daily Scrum has turned into a status report to me. It runs about 25 minutes and the developers hardly talk to each other.",
    step: "goal",
    turns: [
      {
        role: "coach",
        text: "What do you want to be different when this is sorted?",
        step: "goal",
      },
      {
        role: "me",
        text: "A Daily Scrum the developers run for themselves, in 15 minutes, about the Sprint Goal.",
        step: "goal",
      },
    ],
  },
});

const sumUpInput = z.object(talkFields).refine((i) => i.turns.some((t) => t.role === "me"), {
  message: "Answer at least one question first.",
  path: ["turns"],
});

const sumUpOutput = z.object({
  lines: z
    .array(z.object({ step: z.string().trim().max(M.step), text: Text(1, M.line) }))
    .max(M.lines),
  tools: z.array(z.string().trim().max(M.toolId)).max(M.tools).default([]),
});

export type SumUpInput = SchemaOf<typeof sumUpInput>;
export type SumUpOutput = SchemaOf<typeof sumUpOutput>;

export const coachSumUpTask = defineAiTask({
  id: "coaching-studio.sum_up",
  toolId: "coaching-studio",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: sumUpInput,
  output: sumUpOutput,
  fallback: sumUpFallback,
  sample: {
    model: "grow",
    kind: "status-daily",
    about:
      "Our Daily Scrum has turned into a status report to me. It runs about 25 minutes and the developers hardly talk to each other.",
    turns: [
      {
        role: "coach",
        text: "What do you want to be different when this is sorted?",
        step: "goal",
      },
      {
        role: "me",
        text: "A Daily Scrum the developers run for themselves, in 15 minutes, about the Sprint Goal.",
        step: "goal",
      },
      { role: "coach", text: "What's happening now, in a sentence or two?", step: "reality" },
      {
        role: "me",
        text: "Each developer reports to me in turn. I think I started it when the team was new.",
        step: "reality",
      },
      {
        role: "coach",
        text: "What could you do? Name three ideas, even odd ones.",
        step: "options",
      },
      {
        role: "me",
        text: "Stand at the back of the room. Ask the team to walk the board. Skip one Daily Scrum on purpose.",
        step: "options",
      },
    ],
  },
});
