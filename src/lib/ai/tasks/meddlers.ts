/**
 * The Team Structure Game's AI task, the def: challenges to try the game's
 * team structures against (a key person leaves, a customer needs a fix by
 * morning). The person accepts one, all or none; accepted challenges go
 * into the game through the page's store, with Undo. Nothing is written by
 * the AI itself.
 *
 * The input holds the game's title and context, each structure's name, its
 * teams' names, types and sizes, and the challenges so far: never anyone's
 * name or label. Without AI three cards are drawn from the deck
 * (`meddlers.lite.ts`, which pages import). The prompt is in
 * `meddlers.server.ts`.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { MEDDLERS_MAX, ORG_TEAM_TYPES } from "@/lib/stores/workspace-types";
import { MEDDLERS_CHALLENGES_MAX, meddlersChallengesFallback } from "./meddlers.lite";

export {
  MEDDLERS_CHALLENGES_MAX,
  MEDDLERS_FALLBACK_DRAWS,
  meddlersChallengesFallback,
  meddlersChallengesInputFor,
} from "./meddlers.lite";

const NAME_MAX = 60;

const input = z.object({
  title: z.string().trim().min(1).max(MEDDLERS_MAX.title),
  context: z.string().trim().max(MEDDLERS_MAX.context).optional(),
  structures: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(NAME_MAX),
        teams: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(NAME_MAX),
              type: z.enum(ORG_TEAM_TYPES).optional(),
              people: z.number().int().min(0).max(MEDDLERS_MAX.people),
            })
          )
          .max(MEDDLERS_MAX.teams),
      })
    )
    .max(MEDDLERS_MAX.structures),
  existing: z
    .array(z.string().trim().min(1).max(MEDDLERS_MAX.challenge))
    .max(MEDDLERS_MAX.challenges),
});

const output = z.object({
  challenges: z
    .array(z.object({ text: z.string().trim().min(1).max(MEDDLERS_MAX.challenge) }))
    .max(MEDDLERS_CHALLENGES_MAX),
});

export type MeddlersChallengesInput = z.infer<typeof input>;
export type MeddlersChallengesOutput = z.infer<typeof output>;

export const meddlersChallengesTask = defineAiTask({
  id: "meddlers.challenges",
  toolId: "meddlers",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: meddlersChallengesFallback,
  sample: {
    title: "Next year's teams",
    context: "Two more products launch next year, and the backend team is already the bottleneck.",
    structures: [
      {
        name: "Today",
        teams: [
          { name: "Frontend", people: 4 },
          { name: "Backend", people: 5 },
          { name: "Testing", people: 3 },
        ],
      },
      {
        name: "By customer journey",
        teams: [
          { name: "Browse", type: "stream-aligned", people: 4 },
          { name: "Buy", type: "stream-aligned", people: 4 },
          { name: "After the sale", type: "stream-aligned", people: 4 },
        ],
      },
    ],
    existing: ["A key specialist leaves the company."],
  },
});
