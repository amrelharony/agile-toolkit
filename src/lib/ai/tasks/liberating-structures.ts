/**
 * Liberating Structures & Workshops' AI task, the def: word a structure's
 * question to ask the room for what the group is meeting about. It answers
 * up to three open questions, each a whole line under the card's cap, and an
 * optional tip; the person picks one (or none), and nothing is stored. The
 * caps and the fallback live in `liberating-structures.lite.ts`, which pages
 * import. The prompt lives in `liberating-structures.server.ts`.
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
  lsInviteFallback,
} from "./liberating-structures.lite";

export {
  LS_INVITE_CONTEXT_MAX,
  LS_INVITE_GOAL_MAX,
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_INVITE_TIP_MAX,
  lsInviteFallback,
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
