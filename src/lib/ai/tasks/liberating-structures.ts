/**
 * Liberating Structures & Workshops' AI tasks, the defs:
 *   - invite: word a structure's question to ask the room for what the
 *     group is meeting about. It answers up to three open questions, each a
 *     whole line under the card's cap, and an optional tip; the person picks
 *     one (or none), and nothing is stored;
 *   - reframe: turn a Lightning Decision Jam's top problems into "How might
 *     we" questions, one for each problem, by its id; the person keeps the
 *     ones they want, each as a line answering its problem.
 * The caps and the fallbacks live in `liberating-structures.lite.ts`, which
 * pages import. The prompts live in `liberating-structures.server.ts`.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { LS_STRUCTURE_IDS } from "@/lib/liberating-structures/catalog";
import {
  LS_INVITE_CONTEXT_MAX,
  LS_INVITE_GOAL_MAX,
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_INVITE_LINE_MIN,
  LS_INVITE_PEOPLE_MAX,
  LS_INVITE_PEOPLE_MIN,
  LS_INVITE_TIP_MAX,
  LS_REFRAME_ID_MAX,
  LS_REFRAME_LINE_MAX,
  LS_REFRAME_LINE_MIN,
  LS_REFRAME_PROBLEMS_MAX,
  LS_REFRAME_PROBLEM_MAX,
  lsInviteFallback,
  lsReframeFallback,
} from "./liberating-structures.lite";

export {
  LS_INVITE_CONTEXT_MAX,
  LS_INVITE_GOAL_MAX,
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_INVITE_TIP_MAX,
  LS_REFRAME_LINE_MAX,
  LS_REFRAME_PROBLEMS_MAX,
  lsInviteFallback,
  lsReframeFallback,
} from "./liberating-structures.lite";

const input = z.object({
  /** The catalog's id: the server reads the structure's name, purpose and steps itself. */
  structureId: z.enum(LS_STRUCTURE_IDS),
  /** "What's it for?". */
  goal: z.string().trim().min(1).max(LS_INVITE_GOAL_MAX),
  /** "About the group"; may be empty. */
  context: z.string().trim().max(LS_INVITE_CONTEXT_MAX),
  /** From the People filter, when it is set. */
  people: z.number().int().min(LS_INVITE_PEOPLE_MIN).max(LS_INVITE_PEOPLE_MAX).optional(),
});

const output = z.object({
  invitations: z
    .array(z.string().trim().min(LS_INVITE_LINE_MIN).max(LS_INVITE_LINE_MAX))
    .min(1)
    .max(LS_INVITE_ITEMS_MAX),
  tip: z.string().trim().max(LS_INVITE_TIP_MAX).optional(),
});

export type LsInviteInput = z.infer<typeof input>;
export type LsInviteOutput = z.infer<typeof output>;

export const lsInviteTask = defineAiTask({
  id: "liberating-structures.invite",
  toolId: "liberating-structures",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: lsInviteFallback,
  sample: {
    structureId: "ls-1-2-4-all",
    goal: "Fewer late releases",
    context: "A team of eight, half of them remote; the last two releases slipped by a week.",
    people: 8,
  },
});

const reframeInput = z.object({
  /** The run's top problems by votes, each with its line id; never an owner. */
  problems: z
    .array(
      z.object({
        id: z.string().min(1).max(LS_REFRAME_ID_MAX),
        text: z.string().trim().min(1).max(LS_REFRAME_PROBLEM_MAX),
      })
    )
    .min(1)
    .max(LS_REFRAME_PROBLEMS_MAX),
});

const reframeOutput = z.object({
  reframes: z
    .array(
      z.object({
        id: z.string().min(1).max(LS_REFRAME_ID_MAX),
        text: z.string().trim().min(LS_REFRAME_LINE_MIN).max(LS_REFRAME_LINE_MAX),
      })
    )
    .max(LS_REFRAME_PROBLEMS_MAX),
});

export type LsReframeInput = z.infer<typeof reframeInput>;
export type LsReframeOutput = z.infer<typeof reframeOutput>;

export const lsReframeTask = defineAiTask({
  id: "liberating-structures.reframe",
  toolId: "liberating-structures",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: reframeInput,
  output: reframeOutput,
  fallback: lsReframeFallback,
  sample: {
    problems: [
      { id: "p1", text: "Releases wait days for a manual sign-off" },
      { id: "p2", text: "Nobody owns the flaky tests, so they stay flaky" },
    ],
  },
});
