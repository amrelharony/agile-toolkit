/**
 * Training Planner's AI tasks, the server half: the instructions and the
 * plan as data. The runner adds the scope rule, the guardrail and the JSON
 * shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { FOUR_CS } from "@/lib/stores/workspace-types";
import {
  FOUR_C_LABEL,
  FOUR_C_MEANING,
  TRAINING_TOOL_IDS,
  TRAINING_TOOL_USES,
} from "@/lib/training/parts";
import {
  DRAFT_MINUTES_MAX,
  DRAFT_MINUTES_MIN,
  OUTLINE_MODULES_MAX,
  trainingDraftModuleTask,
  trainingOutlineTask,
} from "./training-planner";

const PARTS = FOUR_CS.map((c) => `- ${c} (${FOUR_C_LABEL[c]}): ${FOUR_C_MEANING[c]}`).join("\n");
const TOOLS = TRAINING_TOOL_IDS.map((id) => `- ${id}: ${TRAINING_TOOL_USES[id]}`).join("\n");

export const trainingOutlinePrompt = defineAiPrompt(trainingOutlineTask, {
  system: [
    "You help a coach plan a training session where people learn by doing.",
    `Suggest up to ${OUTLINE_MODULES_MAX} modules for the plan given: a short title for each, its length in whole minutes (${DRAFT_MINUTES_MIN} to ${DRAFT_MINUTES_MAX}), and which objectives it serves, by their number counting from 0.`,
    "Every objective should be served by at least one module. Together the modules should fit the time given, leaving room for breaks in a long session.",
    "Never suggest a module the plan already has.",
    "Write only how the session is organised: no facts about the subject. Never use people's names. Plain words, sentence case, no emoji, no Markdown.",
  ].join(" "),
  user: ({ title, audience, minutes, objectives, existing }) =>
    [
      `Plan: ${title}`,
      audience ? `Who it's for: ${audience}` : "",
      `Time: ${minutes} minutes`,
      objectives.length > 0
        ? `Objectives:\n${objectives.map((o, i) => `${i}. ${o}`).join("\n")}`
        : "Objectives: none given",
      existing.length > 0 ? `Modules it has:\n${existing.map((m) => `- ${m}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
});

export const trainingDraftModulePrompt = defineAiPrompt(trainingDraftModuleTask, {
  system: [
    "You help a coach plan one module of a training session in four parts, always in this order:",
    PARTS,
    "For each part, suggest one activity in one or two plain sentences, and its length in whole minutes. People do more than listen in every part.",
    "The parts' minutes add up to the module's minutes.",
    "Skip a part the module already has an activity for.",
    "Where a tool helps, name one by its id from this list, and no other:",
    TOOLS,
    "Write only how the session runs: no facts about the subject. Never use people's names. Plain words, sentence case, no emoji, no Markdown.",
  ].join("\n"),
  user: ({ title, audience, module, objectives, minutes, existing }) =>
    [
      title ? `Plan: ${title}` : "",
      audience ? `Who it's for: ${audience}` : "",
      `Module: ${module}`,
      `Minutes: ${minutes}`,
      objectives.length > 0 ? `It serves:\n${objectives.map((o) => `- ${o}`).join("\n")}` : "",
      existing.length > 0
        ? `What its parts say now:\n${existing.map((p) => `- ${p.c}: ${p.activity}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
});
