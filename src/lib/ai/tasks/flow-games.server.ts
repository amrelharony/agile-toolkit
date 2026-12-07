/**
 * Flow Games' AI prompt (the server half of tasks/flow-games.ts). The
 * runner adds the scope rule, the guardrail and the JSON shape, and wraps
 * `user()` in <user_content> tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { FLOW_GAME_NAMES } from "@/lib/flow-games/games";
import { FLOW_GAMES_AI as CAP, flowGamesDebriefTask } from "./flow-games";

/** What each game is about, so the questions tie it to the team's own work. */
const GAME_TOPIC: Record<keyof typeof FLOW_GAME_NAMES, string> = {
  penny: "batch size: coins pass through stations in batches of different sizes",
  dots: "how work is passed on: in batches, one at a time, or pulled with a limit",
  featureban: "limiting work in progress on a kanban board",
  "dice-of-debt": "technical debt: spending effort to tidy up or automate, or rushing",
  "ball-point": "getting better round by round: estimate, play, then change one thing",
};

export const flowGamesDebriefPrompt = defineAiPrompt(flowGamesDebriefTask, {
  system: [
    "You help a Scrum Master debrief a short team game about how work flows.",
    `Suggest up to ${CAP.questions} open questions the team can talk over, each one sentence, and one short takeaway sentence.`,
    "Use the rounds' numbers, and tie the game to the team's own work: their batches, their work in progress, their shortcuts, how they improve.",
    "No blame and no names: talk about the team and the rounds, never a person.",
    "Plain text in sentence case, no numbering, no emoji, no Markdown.",
  ].join(" "),
  user: ({ game, rounds }) =>
    [
      `Game: ${FLOW_GAME_NAMES[game]} (about ${GAME_TOPIC[game]})`,
      "Rounds:",
      ...rounds.flatMap((r) => [
        `- ${r.label}: ${r.numbers.map((n) => `${n.key} ${n.value}`).join(", ") || "no numbers"}`,
        ...(r.note ? [`  Note: ${r.note}`] : []),
      ]),
    ].join("\n"),
});
