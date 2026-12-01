/**
 * The Management Kit's AI prompt (server half). The runner adds the
 * agile-only scope rule, the guardrail and the JSON-shape line, and wraps
 * `user()` in `<user_content>`: the board's note and its areas are the
 * team's own words, so they are data. The board's title, its leader and
 * team labels and any round's counts are never in the input, and the
 * answer never carries a level: the team votes on that.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { MANAGEMENT_KIT_AREAS_CAPS, managementKitAreasTask } from "./management-kit";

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
