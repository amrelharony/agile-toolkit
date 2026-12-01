/**
 * The Management Kit's AI prompts (server half). The runner adds the
 * agile-only scope rule, the guardrail and the JSON-shape line, and wraps
 * `user()` in `<user_content>`: a board's note and areas, and a value set's
 * values, note and lines, are the team's own words, so they are data. The
 * board's title, its leader and team labels and any round's counts are
 * never in the input, and the areas answer never carries a level: the team
 * votes on that. A value set's title, points and counts aren't sent either.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import {
  MANAGEMENT_KIT_AREAS_CAPS,
  MANAGEMENT_KIT_BEHAVIOURS_CAPS,
  managementKitAreasTask,
  managementKitBehavioursTask,
} from "./management-kit";

export const managementKitAreasPrompt = defineAiPrompt(managementKitAreasTask, {
  system: [
    "You help a team and its leader list the decisions they need to settle about who decides what.",
    "You get what the board is for (it may be empty) and the decision areas already on it.",
    `Suggest up to ${MANAGEMENT_KIT_AREAS_CAPS.areas} more decision areas a team and its leader commonly need to settle, each a short noun phrase of a few words, such as 'Choosing the tools we use' or 'The release date'.`,
    `You may add one concrete situation to an area, a single sentence of at most ${MANAGEMENT_KIT_AREAS_CAPS.situation} characters, to play the round on. Leave it out when nothing concrete fits.`,
    "Never suggest a delegation level or who should decide; the team votes on that.",
    "None of your areas may repeat or reword an area already on the board.",
    "Say 'the leader' and 'the team'. Use plain words and sentence case, with no names of people or companies, no dates and no numbers you weren't given.",
    "Never name a management method, framework, game or its author.",
  ].join(" "),
  user: ({ context, existing }) =>
    [
      `What the board is for: ${context.trim() || "(not written yet)"}`,
      "",
      "Decision areas already on the board:",
      ...(existing.length > 0 ? existing.map((a) => `- ${a}`) : ["(none yet)"]),
    ].join("\n"),
});

export const managementKitBehavioursPrompt = defineAiPrompt(managementKitBehavioursTask, {
  system: [
    "You help a team say what its agreed values look like at work, so it can turn them into working agreements.",
    "You get the values the team agreed (each name and meaning), what the values are for (it may be empty) and the lines the team already has.",
    `For each value, suggest one to three things a team does when it lives that value: each one sentence of at most ${MANAGEMENT_KIT_BEHAVIOURS_CAPS.text} characters, starting with 'We', plain, specific and something you could see or check, such as 'We share bad news the day we learn it.'`,
    `Suggest ${MANAGEMENT_KIT_BEHAVIOURS_CAPS.lines} lines at most in all. Give each line's value exactly as its name is written in the input.`,
    "None of your lines may repeat or reword a line the team already has.",
    "Use plain words and sentence case, with no names of people or companies and no dates or numbers you weren't given.",
    "Never name a management method, framework, game or its author.",
  ].join(" "),
  user: ({ values, note, existing }) =>
    [
      `What the values are for: ${note.trim() || "(not written yet)"}`,
      "",
      "The values the team agreed:",
      ...values.map((v) => `- ${v.name}${v.meaning ? `: ${v.meaning}` : ""}`),
      "",
      "Lines the team already has:",
      ...(existing.length > 0 ? existing.map((l) => `- ${l}`) : ["(none yet)"]),
    ].join("\n"),
});
