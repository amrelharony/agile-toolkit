/**
 * The Management Kit's AI task, the def (the prompt is in
 * `management-kit.server.ts`; pages import `management-kit.lite.ts`, which
 * holds the fallback):
 *
 *   management-kit.areas  a delegation board's note (what it is for; may be
 *                         empty) and its decision areas → up to twelve more
 *                         areas a team and its leader commonly settle, each
 *                         a short phrase with an optional situation. Never a
 *                         level: the team votes on that. Without AI: our
 *                         starter list, the ones the note's words point to
 *                         first.
 *
 * The board's title and its leader and team labels are never sent (they
 * may hold names), nor any round's counts. Nothing here writes: the page
 * shows the suggestions, and the person adds the ones they want, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { MANAGEMENT_KIT_AREAS_CAPS, managementKitAreasFallback } from "./management-kit.lite";

export {
  MANAGEMENT_KIT_AREAS_CAPS,
  managementKitAreasFallback,
  managementKitAreasInput,
} from "./management-kit.lite";

const areasInput = z.object({
  /** The board's note: what it is for. */
  context: z.string().trim().max(MANAGEMENT_KIT_AREAS_CAPS.context),
  /** The decision areas already on the board, so the answer doesn't repeat them. */
  existing: z
    .array(z.string().trim().min(1).max(MANAGEMENT_KIT_AREAS_CAPS.text))
    .max(MANAGEMENT_KIT_AREAS_CAPS.existing),
});

const areasOutput = z.object({
  areas: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(MANAGEMENT_KIT_AREAS_CAPS.text),
        situation: z.string().trim().max(MANAGEMENT_KIT_AREAS_CAPS.situation).optional(),
      })
    )
    .max(MANAGEMENT_KIT_AREAS_CAPS.areas),
});

export type ManagementKitAreasAiInput = z.infer<typeof areasInput>;
export type ManagementKitAreasAiOutput = z.infer<typeof areasOutput>;

export const managementKitAreasTask = defineAiTask({
  id: "management-kit.areas",
  toolId: "management-kit",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: areasInput,
  output: areasOutput,
  fallback: managementKitAreasFallback,
  sample: {
    context: "Who decides what, now the squad owns checkout end to end",
    existing: ["Choosing the tools we use", "The release date"],
  },
});
