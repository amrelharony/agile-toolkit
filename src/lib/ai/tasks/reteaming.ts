/**
 * Reteaming's AI task, the def: checklist lines for a planned change to who
 * is in which team, each with when it's done (before, on the day, after).
 * The person accepts one, all or none; accepted lines go onto the change's
 * checklist through the page's store, with Undo. Nothing is written by the
 * AI itself.
 *
 * The input holds the change's title, pattern and reason, the teams' names
 * and sizes, how many people move and the checklist so far: never the
 * people's labels, roles, the owners or the notes. Without AI the pattern's
 * starter lines and the common lines answer (`reteaming.lite.ts`, which
 * pages import). The prompt is in `reteaming.server.ts`.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { RETEAMING_MAX, RETEAMING_PATTERNS, RETEAMING_WHEN } from "@/lib/stores/workspace-types";
import {
  RETEAMING_CHECKLIST_MAX_ITEMS,
  RETEAMING_SIZE_MAX,
  reteamingChecklistFallback,
} from "./reteaming.lite";

export {
  RETEAMING_CHECKLIST_MAX_ITEMS,
  RETEAMING_SIZE_MAX,
  reteamingChecklistFallback,
  reteamingChecklistInputFor,
} from "./reteaming.lite";

const input = z.object({
  title: z.string().trim().min(1).max(RETEAMING_MAX.title),
  pattern: z.enum(RETEAMING_PATTERNS),
  why: z.string().trim().max(RETEAMING_MAX.why).optional(),
  teams: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(RETEAMING_MAX.team),
        before: z.number().int().min(0).max(RETEAMING_SIZE_MAX),
        after: z.number().int().min(0).max(RETEAMING_SIZE_MAX),
      })
    )
    .max(RETEAMING_MAX.teams),
  moves: z.number().int().min(0).max(RETEAMING_MAX.people),
  existing: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(RETEAMING_MAX.item),
        when: z.enum(RETEAMING_WHEN),
      })
    )
    .max(RETEAMING_MAX.checklist),
});

const output = z.object({
  items: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(RETEAMING_MAX.item),
        when: z.enum(RETEAMING_WHEN),
      })
    )
    .max(RETEAMING_CHECKLIST_MAX_ITEMS),
});

export type ReteamingChecklistInput = z.infer<typeof input>;
export type ReteamingChecklistOutput = z.infer<typeof output>;

export const reteamingChecklistTask = defineAiTask({
  id: "reteaming.checklist",
  toolId: "reteaming",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: reteamingChecklistFallback,
  sample: {
    title: "Payments splits into Cards and Refunds",
    pattern: "grow-and-split",
    why: "Eleven people is too many for one stand-up, and the two kinds of work rarely meet.",
    teams: [
      { name: "Payments", before: 11, after: 0 },
      { name: "Cards", before: 0, after: 6 },
      { name: "Refunds", before: 0, after: 5 },
    ],
    moves: 11,
    existing: [
      { text: "Agree what each new team will own", when: "before" },
      { text: "Split the board and the backlog between the two teams", when: "day" },
    ],
  },
});
