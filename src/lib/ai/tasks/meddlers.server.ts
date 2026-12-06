/**
 * The Team Structure Game's AI task, the server half: the instructions and
 * the game as data. Server-only, so the prompt never reaches the browser.
 * The runner adds the scope rule, the guardrail and the JSON-shape line, and
 * wraps `user()` in `<user_content>` tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { meddlersChallengesTask } from "./meddlers";

export const meddlersChallengesPrompt = defineAiPrompt(meddlersChallengesTask, {
  system: [
    "You help a team try out different ways to set up its teams before a reorganisation.",
    "Suggest up to 6 challenges to test the structures against: realistic things that happen to software teams, such as a key person leaving, an urgent customer fix, a new product, a cut budget or two teams blocking each other.",
    "Pick challenges that would show how the structures differ, given their teams.",
    "Each challenge is one sentence in plain words, at most 160 characters, describing what happens, not what to do about it.",
    "Never repeat a challenge already in the game, or one that means the same.",
    "Never invent names of people.",
  ].join(" "),
  user: (i) =>
    [
      `Game: ${i.title}`,
      i.context ? `Context: ${i.context}` : "",
      i.structures.length > 0
        ? `Structures:\n${i.structures
            .map(
              (s) =>
                `- ${s.name}: ${
                  s.teams.length > 0
                    ? s.teams
                        .map(
                          (t) =>
                            `${t.name}${t.type ? ` (${t.type})` : ""}, ${t.people} ${
                              t.people === 1 ? "person" : "people"
                            }`
                        )
                        .join("; ")
                    : "no teams yet"
                }`
            )
            .join("\n")}`
        : "No structures yet.",
      i.existing.length > 0
        ? `Challenges already in the game:\n${i.existing.map((c) => `- ${c}`).join("\n")}`
        : "No challenges yet.",
    ]
      .filter(Boolean)
      .join("\n"),
});
