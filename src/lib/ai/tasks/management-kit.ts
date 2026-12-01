/**
 * The Management Kit's AI tasks, the defs (the prompts are in
 * `management-kit.server.ts`; pages import `management-kit.lite.ts`, which
 * holds the fallbacks):
 *
 *   management-kit.areas       a delegation board's note (what it is for;
 *                              may be empty) and its decision areas → up to
 *                              twelve more areas a team and its leader
 *                              commonly settle, each a short phrase with an
 *                              optional situation. Never a level: the team
 *                              votes on that. Without AI: our starter list,
 *                              the ones the note's words point to first.
 *   management-kit.behaviours  a team value set's agreed values (name and
 *                              meaning), its note and the lines it already
 *                              has → up to 21 lines of what each value looks
 *                              like at work, each "We …". Without AI: each
 *                              deck value's two lines, and a line to fill in
 *                              for a value of the team's own.
 *
 * The board's title and its leader and team labels are never sent (they
 * may hold names), nor any round's counts; a value set's title, its points
 * and counts and anyone's sort aren't either. Nothing here writes: the page
 * shows the suggestions, and the person adds the ones they want, with Undo.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import {
  MANAGEMENT_KIT_AREAS_CAPS,
  MANAGEMENT_KIT_BEHAVIOURS_CAPS,
  managementKitAreasFallback,
  managementKitBehavioursFallback,
} from "./management-kit.lite";

export {
  MANAGEMENT_KIT_AREAS_CAPS,
  MANAGEMENT_KIT_BEHAVIOURS_CAPS,
  behaviourLinesFor,
  managementKitAreasFallback,
  managementKitAreasInput,
  managementKitBehavioursFallback,
  managementKitBehavioursInput,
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

const B = MANAGEMENT_KIT_BEHAVIOURS_CAPS;

const behavioursInput = z.object({
  /** The set's agreed values: each one's name and meaning. */
  values: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(B.name),
        meaning: z.string().trim().max(B.meaning),
      })
    )
    .min(1)
    .max(B.values),
  /** The set's note: what the values are for. */
  note: z.string().trim().max(B.note),
  /** The lines the set already has, so the answer doesn't repeat them. */
  existing: z.array(z.string().trim().min(1).max(B.text)).max(B.existing),
});

const behavioursOutput = z.object({
  lines: z
    .array(
      z.object({
        /** The value's name, as the input gives it. */
        value: z.string().trim().min(1).max(B.name),
        text: z.string().trim().min(1).max(B.text),
      })
    )
    .max(B.lines),
});

export type ManagementKitBehavioursAiInput = z.infer<typeof behavioursInput>;
export type ManagementKitBehavioursAiOutput = z.infer<typeof behavioursOutput>;

export const managementKitBehavioursTask = defineAiTask({
  id: "management-kit.behaviours",
  toolId: "management-kit",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: behavioursInput,
  output: behavioursOutput,
  fallback: managementKitBehavioursFallback,
  sample: {
    values: [
      { name: "Openness", meaning: "We say what we think, and what we don't know." },
      { name: "Fun", meaning: "We enjoy the work and each other's company." },
    ],
    note: "The values we picked at our team day",
    existing: ["We share bad news the day we learn it."],
  },
});
