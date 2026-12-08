/**
 * Liberating Structures & Workshops' AI tasks, the server half: the
 * instructions and the user messages. For the invite, the structure's name,
 * purpose and step labels come from the catalog here, so the browser sends
 * only its id and never a prompt; the reframe's message holds only the
 * problems' ids and words. The runner adds the scope rule, the guardrail and
 * the JSON shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { lsStructure } from "@/lib/liberating-structures/catalog";
import {
  LS_INVITE_ITEMS_MAX,
  LS_INVITE_LINE_MAX,
  LS_INVITE_TIP_MAX,
  LS_REFRAME_LINE_MAX,
  lsInviteTask,
  lsReframeTask,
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

export const lsReframePrompt = defineAiPrompt(lsReframeTask, {
  system: [
    "You help a facilitator run a Lightning Decision Jam: the group has voted on its problems, and the top ones are now turned into questions that start with “How might we”.",
    "For each problem, write one open question that starts with “How might we” and asks how to change things so the problem stops, without naming a solution.",
    `Keep each question under 25 words and at most ${LS_REFRAME_LINE_MAX} characters, in plain everyday words. Give each the id of the problem it reframes, at most one question per problem.`,
    "No names of people, no blame, no numbering, no quotation marks around it. Never invent facts beyond what the problem says.",
  ].join(" "),
  user: ({ problems }) =>
    [
      "The problems, most votes first (id: problem):",
      ...problems.map((p) => `${p.id}: ${p.text}`),
    ].join("\n"),
});
