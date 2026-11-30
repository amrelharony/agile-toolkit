/**
 * Coaching Studio's practice tasks, the defs (prompts in
 * coaching-practice.server.ts; the Practise tab imports
 * `coaching-practice.lite.ts`, which holds the fallbacks). Their ids are
 * Coaching Studio's:
 *
 *   coaching-studio.reply    the practice's setup (the scene, who they
 *                            are, what it's about, what you want, what
 *                            you're worried about, how they may react and
 *                            how hard they push) and the talk so far, your
 *                            line last → what they say next, and their mood
 *   coaching-studio.debrief  the same setup and talk → what went well,
 *                            what to try next, a better opener and a
 *                            question to ask
 *
 * The page swaps team-list names for "Teammate A" and takes out the
 * emails and phone numbers it can spot before it sends. A reply shows in
 * the talk without an accept step (it is the conversation, never stored);
 * debrief points are kept only when the person adds them, with Undo.
 */

import { z } from "zod";
import { defineAiTask, type SchemaOf } from "../define-task";
import { SCENE_IDS } from "@/lib/coaching/scenes";
import { PRACTICE_PUSH, PRACTICE_STANCES } from "@/lib/stores/workspace-types";
import {
  PRACTICE_MOODS,
  PRACTICE_TALK_MAX,
  debriefFallback,
  replyFallback,
} from "./coaching-practice.lite";

export {
  PRACTICE_MOODS,
  PRACTICE_TALK_MAX,
  askFor,
  debriefFallback,
  openerFor,
  replyFallback,
  replyPhase,
} from "./coaching-practice.lite";

const M = PRACTICE_TALK_MAX;

const Text = (min: number, max: number) => z.string().trim().min(min).max(max);

const Scene = z.object({
  kind: z.enum(SCENE_IDS as [string, ...string[]]),
  who: Text(1, M.who),
  about: Text(1, M.about),
  want: Text(1, M.want),
  worry: z.string().trim().max(M.worry).optional(),
  stance: z.enum(PRACTICE_STANCES),
  push: z.enum(PRACTICE_PUSH),
});

const Turn = z.object({ role: z.enum(["me", "them"]), text: Text(1, M.turn) });

const replyInput = z
  .object({ scene: Scene, turns: z.array(Turn).min(1).max(M.replyTurns) })
  .refine((i) => i.turns[i.turns.length - 1]?.role === "me", {
    message: "Say your line first.",
    path: ["turns"],
  });

const replyOutput = z.object({
  line: Text(1, M.reply),
  // A mood the page doesn't know reads as guarded rather than losing the reply.
  mood: z.enum(PRACTICE_MOODS).catch("guarded"),
  ended: z.boolean().optional(),
  concern: z.boolean().optional(),
});

export type ReplyInput = SchemaOf<typeof replyInput>;
export type ReplyOutput = SchemaOf<typeof replyOutput>;

const SAMPLE_SCENE = {
  kind: "po-mid-sprint",
  who: "our Product Owner",
  about: "New work keeps arriving after Sprint Planning.",
  want: "Agree that new requests wait for the next Sprint Planning, unless they're urgent.",
  worry: "That I'll sound as if I'm blocking the business.",
  stance: "defensive" as const,
  push: "realistic" as const,
};

export const practiceReplyTask = defineAiTask({
  id: "coaching-studio.reply",
  toolId: "coaching-studio",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: replyInput,
  output: replyOutput,
  fallback: replyFallback,
  sample: {
    scene: SAMPLE_SCENE,
    turns: [
      {
        role: "me",
        text: "Have you got ten minutes to look at how this sprint's requests came in?",
      },
      { role: "them", text: "Is this about the requests from last week? Go on." },
      {
        role: "me",
        text: "Three new items arrived after planning, and the team switched twice. What makes a request feel too urgent to wait?",
      },
    ],
  },
});

const debriefInput = z
  .object({ scene: Scene, turns: z.array(Turn).min(2).max(M.turns) })
  .refine((i) => i.turns.some((t) => t.role === "me"), {
    message: "Say at least one line first.",
    path: ["turns"],
  });

const debriefOutput = z.object({
  wentWell: z.array(Text(1, M.point)).max(M.points).default([]),
  tryNext: z.array(Text(1, M.point)).max(M.points).default([]),
  opener: z.string().trim().max(M.opener).default(""),
  ask: z.string().trim().max(M.ask).default(""),
});

export type DebriefInput = SchemaOf<typeof debriefInput>;
export type DebriefOutput = SchemaOf<typeof debriefOutput>;

export const practiceDebriefTask = defineAiTask({
  id: "coaching-studio.debrief",
  toolId: "coaching-studio",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: debriefInput,
  output: debriefOutput,
  fallback: debriefFallback,
  sample: {
    scene: SAMPLE_SCENE,
    turns: [
      {
        role: "me",
        text: "Have you got ten minutes to look at how this sprint's requests came in?",
      },
      { role: "them", text: "Is this about the requests from last week? Go on." },
      { role: "me", text: "You always add work after planning, and you should stop." },
      {
        role: "them",
        text: "These requests come from the business. I can't just tell them to wait.",
      },
      {
        role: "me",
        text: "Fair. Could we agree what counts as urgent, and hold the rest until Sprint Planning?",
      },
      { role: "them", text: "OK. Let's try that this sprint." },
    ],
  },
});
