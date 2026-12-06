/**
 * The Team Structure Game's AI task, the lite half pages import (no zod;
 * the def, with its schemas, is `meddlers.ts` and loads on first AI use).
 *
 * `meddlers.challenges` suggests challenges to try the structures against.
 * Its input is the game's title and context note, each structure's name and
 * its teams' names, types and sizes, and the challenges so far
 * (MEDDLERS_AI_SENDS says so beside the button): never the people's names
 * or labels.
 */

import { lazyAiTask } from "../task-ref";
import { drawChallenges } from "@/lib/meddlers/deck";
import type { MeddlersGame } from "@/lib/stores/workspace-types";
import type { MeddlersChallengesInput, MeddlersChallengesOutput } from "./meddlers";
export type { MeddlersChallengesInput, MeddlersChallengesOutput } from "./meddlers";

/** At most this many challenges come back. */
export const MEDDLERS_CHALLENGES_MAX = 6;
/** How many cards the answer without AI draws. */
export const MEDDLERS_FALLBACK_DRAWS = 3;

/** The task's input for a game: no person's name or label, only how many are in each team. */
export function meddlersChallengesInputFor(game: MeddlersGame): MeddlersChallengesInput {
  return {
    title: game.title,
    ...(game.context?.trim() ? { context: game.context } : {}),
    structures: game.structures.map((s) => ({
      name: s.name,
      teams: s.teams.map((t) => ({
        name: t.name,
        ...(t.type ? { type: t.type } : {}),
        people: t.people.length,
      })),
    })),
    existing: game.challenges.map((c) => c.text),
  };
}

/**
 * The answer without AI: three cards from the deck that aren't in the game
 * yet, drawn from a seed (the title and how many challenges there are), so
 * the same game draws the same cards until it changes.
 */
export const meddlersChallengesFallback = (
  input: MeddlersChallengesInput
): MeddlersChallengesOutput => ({
  challenges: drawChallenges(
    { challenges: (input.existing ?? []).map((text) => ({ text })) },
    MEDDLERS_FALLBACK_DRAWS,
    `${input.title ?? ""}:${(input.existing ?? []).length}`
  ).map((card) => ({ text: card.text })),
});

export const meddlersChallengesTask = lazyAiTask<MeddlersChallengesInput, MeddlersChallengesOutput>(
  { id: "meddlers.challenges", toolId: "meddlers", fallback: meddlersChallengesFallback },
  () => import("./meddlers").then((m) => m.meddlersChallengesTask)
);
