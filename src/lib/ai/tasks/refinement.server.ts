/**
 * Refinement's AI prompt (the server half of tasks/refinement.ts). The
 * runner adds the scope rule, the guardrail and the JSON shape, and wraps
 * `user()` in <user_content> tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { SUGGEST_TEAMS_AI as CAP, refinementSuggestTeamsTask } from "./refinement";

export const refinementSuggestTeamsPrompt = defineAiPrompt(refinementSuggestTeamsTask, {
  system: [
    "You help several Scrum teams that refine one backlog together decide which team is most likely to take each story.",
    "For each story, name its likely team as \"team\", using one of the given team names exactly. Use each team's purpose and areas when they are given, and the story's title and tags.",
    `When a story clearly needs work from other teams too, list up to ${CAP.also} of them as "also"; leave it out otherwise.`,
    `Add a short reason as "why" (one sentence, at most ${CAP.why} characters).`,
    'Refer to each story by its ref ("s1", "s2" …) as "story". Leave out a story you can\'t place rather than guess.',
    "Plain words, sentence case, no emoji.",
  ].join(" "),
  user: ({ teams, stories }) =>
    [
      "Teams:",
      ...teams.map((t) =>
        [
          `- ${t.name}`,
          t.purpose ? `: ${t.purpose}` : "",
          t.areas && t.areas.length > 0 ? ` (areas: ${t.areas.join(", ")})` : "",
        ].join("")
      ),
      "",
      "Stories:",
      ...stories.map(
        (s) =>
          `- ${s.ref}: ${s.title}${s.tags && s.tags.length > 0 ? ` [tags: ${s.tags.join(", ")}]` : ""}`
      ),
    ].join("\n"),
});
