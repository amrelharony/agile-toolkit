/**
 * Liberating Structures & Workshops' AI task, the lite half pages import (no
 * zod; the def, with its schemas, is `liberating-structures.ts` and loads on
 * first AI use):
 *   - liberating-structures.invite: up to three ways to word a structure's
 *     question for what the group is meeting about, and an optional tip.
 *
 * The input is the structure's id (the server reads its name, purpose and
 * steps from the catalog), what it's for, what the person wrote about the
 * group and, when the People filter is set, how many will be there. At its
 * caps that is about 1,000 characters, about 3 KB in 3-byte text, far under
 * TOOL_AI_BODY_BUDGET (a golden test checks), so it needs no fitter.
 *
 * Without AI, `lsInviteFallback` answers: the card's own question with its
 * [bracket] filled by the goal (`inviteFrom`).
 */

import { lazyAiTask } from "../task-ref";
import { LS_INVITE_MAX, inviteFrom, lsStructure } from "@/lib/liberating-structures/catalog";
import type { LsInviteInput, LsInviteOutput } from "./liberating-structures";
export type { LsInviteInput, LsInviteOutput } from "./liberating-structures";

/** "What's it for?": the goal the question is about. */
export const LS_INVITE_GOAL_MAX = 300;
/** "About the group": optional, never stored. */
export const LS_INVITE_CONTEXT_MAX = 600;
export const LS_INVITE_PEOPLE_MIN = 2;
export const LS_INVITE_PEOPLE_MAX = 10_000;
/** What comes back: one to three questions, each a whole line a card can show. */
export const LS_INVITE_ITEMS_MAX = 3;
export const LS_INVITE_LINE_MIN = 10;
export const LS_INVITE_LINE_MAX = LS_INVITE_MAX;
export const LS_INVITE_TIP_MAX = 160;

/**
 * The question without AI: the structure's own, its [bracket] filled by the
 * goal. Throws for a structure the catalog doesn't have, so the button says
 * "Fill in the tool first" rather than answering with nothing.
 */
export const lsInviteFallback = ({ structureId, goal }: LsInviteInput): LsInviteOutput => {
  const structure = lsStructure(structureId);
  if (!structure) throw new Error(`Unknown structure: ${structureId}`);
  return { invitations: [inviteFrom(structure, goal)] };
};

export const lsInviteTask = lazyAiTask<LsInviteInput, LsInviteOutput>(
  {
    id: "liberating-structures.invite",
    toolId: "liberating-structures",
    fallback: lsInviteFallback,
  },
  () => import("./liberating-structures").then((m) => m.lsInviteTask)
);
