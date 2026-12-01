/**
 * Training Planner's AI tasks, the defs:
 *
 *   - training-planner.outline: up to 12 modules (a title, whole minutes 5
 *     to 240, the objectives each serves by index) for a plan, from its
 *     title, who it's for, its length, its objectives and the module titles
 *     it already has (to skip).
 *   - training-planner.draft_module: one suggestion per part of a module's
 *     4Cs (an activity, minutes, and maybe one of TRAINING_TOOL_IDS), from
 *     the plan's title and who it's for, the module's title, minutes and
 *     the objectives it serves, and what its parts say now.
 *
 * The person accepts one suggestion or all; accepted items go through the
 * plan's store with Undo, and nothing is written by the answer. Without AI
 * the fallbacks in `training-planner.lite.ts` (which pages import) answer.
 * The prompts live in `training-planner.server.ts`.
 *
 * At their caps the inputs are about 4,000 and 2,600 characters, about 12.0
 * and 7.8 KB in 3-byte text, well under TOOL_AI_BODY_BUDGET: no fitter.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { FOUR_CS } from "@/lib/stores/workspace-types";
import {
  DRAFT_ACTIVITY_MAX,
  DRAFT_EXISTING_MAX,
  DRAFT_MINUTES_MAX,
  DRAFT_MINUTES_MIN,
  DRAFT_MODULE_TASK_ID,
  DRAFT_TOOL_MAX,
  OUTLINE_MINUTES_MAX,
  OUTLINE_MINUTES_MIN,
  OUTLINE_MODULES_MAX,
  OUTLINE_TASK_ID,
  OUTLINE_TITLE_MAX,
  TRAINING_AI_EXISTING_MAX,
  TRAINING_AI_OBJECTIVES_MAX,
  TRAINING_AI_TEXT_MAX,
  draftModuleFallback,
  outlineFallback,
} from "./training-planner.lite";

export {
  DRAFT_ACTIVITY_MAX,
  DRAFT_EXISTING_MAX,
  DRAFT_MINUTES_MAX,
  DRAFT_MINUTES_MIN,
  DRAFT_MODULE_TASK_ID,
  DRAFT_TOOL_MAX,
  OUTLINE_MINUTES_MAX,
  OUTLINE_MINUTES_MIN,
  OUTLINE_MODULES_MAX,
  OUTLINE_TASK_ID,
  OUTLINE_TITLE_MAX,
  TRAINING_AI_EXISTING_MAX,
  TRAINING_AI_OBJECTIVES_MAX,
  TRAINING_AI_TEXT_MAX,
  draftModuleFallback,
  outlineFallback,
} from "./training-planner.lite";

const text = (max: number) => z.string().trim().max(max);
const filled = (max: number) => z.string().trim().min(1).max(max);

const outlineInput = z.object({
  title: filled(TRAINING_AI_TEXT_MAX),
  audience: text(TRAINING_AI_TEXT_MAX).optional(),
  minutes: z.number().int().min(OUTLINE_MINUTES_MIN).max(OUTLINE_MINUTES_MAX),
  objectives: z.array(filled(TRAINING_AI_TEXT_MAX)).max(TRAINING_AI_OBJECTIVES_MAX),
  existing: z.array(filled(TRAINING_AI_TEXT_MAX)).max(TRAINING_AI_EXISTING_MAX),
});

const outlineOutput = z.object({
  modules: z
    .array(
      z.object({
        title: filled(OUTLINE_TITLE_MAX),
        minutes: z.number().int().min(DRAFT_MINUTES_MIN).max(DRAFT_MINUTES_MAX),
        serves: z
          .array(
            z
              .number()
              .int()
              .min(0)
              .max(TRAINING_AI_OBJECTIVES_MAX - 1)
          )
          .max(TRAINING_AI_OBJECTIVES_MAX),
      })
    )
    .max(OUTLINE_MODULES_MAX),
});

const draftInput = z.object({
  title: text(TRAINING_AI_TEXT_MAX),
  audience: text(TRAINING_AI_TEXT_MAX).optional(),
  module: filled(TRAINING_AI_TEXT_MAX),
  objectives: z.array(filled(TRAINING_AI_TEXT_MAX)).max(TRAINING_AI_OBJECTIVES_MAX),
  minutes: z.number().int().min(DRAFT_MINUTES_MIN).max(DRAFT_MINUTES_MAX),
  existing: z
    .array(z.object({ c: z.enum(FOUR_CS), activity: text(DRAFT_EXISTING_MAX) }))
    .max(FOUR_CS.length),
});

const draftOutput = z.object({
  parts: z
    .array(
      z.object({
        c: z.enum(FOUR_CS),
        minutes: z.number().int().min(0).max(DRAFT_MINUTES_MAX),
        activity: filled(DRAFT_ACTIVITY_MAX),
        tool: z.string().trim().max(DRAFT_TOOL_MAX).optional(),
      })
    )
    .max(FOUR_CS.length),
});

export type OutlineInput = z.infer<typeof outlineInput>;
export type OutlineOutput = z.infer<typeof outlineOutput>;
export type OutlineSuggestion = OutlineOutput["modules"][number];
export type DraftModuleInput = z.infer<typeof draftInput>;
export type DraftModuleOutput = z.infer<typeof draftOutput>;

export const trainingOutlineTask = defineAiTask({
  id: OUTLINE_TASK_ID,
  toolId: "training-planner",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: outlineInput,
  output: outlineOutput,
  fallback: outlineFallback,
  sample: {
    title: "Scrum in a morning",
    audience: "A new product team",
    minutes: 180,
    objectives: [
      "Know why Scrum works in short loops",
      "Run each Scrum event with its purpose",
      "Write a first Sprint Goal",
    ],
    existing: [],
  },
});

export const trainingDraftModuleTask = defineAiTask({
  id: DRAFT_MODULE_TASK_ID,
  toolId: "training-planner",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: draftInput,
  output: draftOutput,
  fallback: draftModuleFallback,
  sample: {
    title: "Scrum in a morning",
    audience: "A new product team",
    module: "Your first Sprint Goal",
    objectives: ["Write a first Sprint Goal"],
    minutes: 45,
    existing: [{ c: "connections", activity: "Pair talk about a goal that helped you focus." }],
  },
});
