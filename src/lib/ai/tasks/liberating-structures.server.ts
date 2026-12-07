/**
 * Liberating Structures & Workshops' AI task, the server half: the
 * instructions and the user message. The structure's name, purpose and step
 * labels come from the catalog here, so the browser sends only its id and
 * never a prompt. The runner adds the scope rule, the guardrail and the JSON
 * shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { lsStructure } from "@/lib/liberating-structures/catalog";
import {
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_INVITE_TIP_MAX,
  lsInviteTask,
} from "./liberating-structures";

/** The structure from the catalog: its name, what it's for and its steps (never people). */
function structureBlock(structureId: string): string[] {
  const s = lsStructure(structureId);
  if (!s) return [`Structure: ${structureId}`];
  return [
    `Structure: ${s.name}`,
    `Its purpose: ${s.purpose}`,
    `How it runs: ${s.steps ? s.steps.map((st) => st.label).join(" · ") : "one open session at the group's pace"}`,
    `The card's own question: ${s.invite}`,
  ];
}

export const lsInvitePrompt = defineAiPrompt(lsInviteTask, {
  system: [
    "You help a facilitator word the one question that opens a workshop format, such as a Liberating Structure, for what their group is meeting about.",
    `Suggest up to ${LS_INVITE_ITEMS_MAX} different ways to ask it in invitations, each a single open question, never one that can be answered yes or no.`,
    `Keep each under 25 words and at most ${LS_INVITE_LINE_MAX} characters, in plain everyday words, and make it fit how the structure runs.`,
    "Write each as the facilitator would say it to the room. No names of people, no brackets to fill in, no numbering, no quotation marks around it.",
    `You may add one short tip for asking it well, at most ${LS_INVITE_TIP_MAX} characters, in tip.`,
    "Never invent facts about the group beyond what the facilitator wrote.",
  ].join(" "),
  user: ({ structureId, goal, context, people }) =>
    [
      ...structureBlock(structureId),
      "",
      `What the group is meeting about: ${goal}`,
      `About the group: ${context || "(nothing written)"}`,
      `How many people: ${people ?? "(not given)"}`,
    ].join("\n"),
});
