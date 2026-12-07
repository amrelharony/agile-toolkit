/**
 * Flow Games' AI task, the def (prompt in flow-games.server.ts; pages
 * import `flow-games.lite.ts`, which holds the fallback):
 *
 *   flow-games.debrief  a game and its rounds as numbers (and any round
 *                       notes the person typed) → up to 5 debrief questions
 *                       and one takeaway
 *
 * Rows are labelled from numbers by the page ("Batches of 5", "Team 2"),
 * never with a player's or a team's name. The fallback needs no model: our
 * own question templates for each game with the numbers filled in. The
 * person keeps the lines that fit, with Undo; nothing is written on its own.
 */

import { z } from "zod";
import { defineAiTask, type SchemaOf } from "../define-task";
import { FLOW_GAME_IDS } from "@/lib/flow-games/games";
import { FLOW_GAMES_AI as CAP, FLOW_METRIC_KEYS, fallbackFlowDebrief } from "./flow-games.lite";

export { FLOW_GAMES_AI, FLOW_METRIC_KEYS, fallbackFlowDebrief } from "./flow-games.lite";

const Line = (max: number) => z.string().trim().max(max);

const debriefInput = z.object({
  game: z.enum(FLOW_GAME_IDS),
  rounds: z
    .array(
      z.object({
        label: Line(CAP.label).min(1),
        numbers: z
          .array(
            z.object({
              key: z.enum(FLOW_METRIC_KEYS),
              value: z.number().finite().min(-CAP.value).max(CAP.value),
            })
          )
          .max(CAP.numbers),
        note: Line(CAP.note).optional(),
      })
    )
    .min(1)
    .max(CAP.rounds),
});

const debriefOutput = z.object({
  questions: z.array(Line(CAP.question).min(1)).min(1).max(CAP.questions),
  takeaway: Line(CAP.takeaway).optional(),
});

export type FlowDebriefInput = SchemaOf<typeof debriefInput>;
export type FlowDebriefOutput = SchemaOf<typeof debriefOutput>;

export const flowGamesDebriefTask = defineAiTask({
  id: "flow-games.debrief",
  toolId: "flow-games",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input: debriefInput,
  output: debriefOutput,
  fallback: fallbackFlowDebrief,
  sample: {
    game: "penny",
    rounds: [
      {
        label: "Batches of 20",
        numbers: [
          { key: "first_out_s", value: 160 },
          { key: "all_done_s", value: 160 },
          { key: "idle_s", value: 480 },
          { key: "real_first_out_s", value: 74 },
          { key: "real_all_done_s", value: 74 },
        ],
      },
      {
        label: "Batches of 5",
        numbers: [
          { key: "first_out_s", value: 40 },
          { key: "all_done_s", value: 70 },
          { key: "idle_s", value: 120 },
        ],
      },
      {
        label: "Batches of 1",
        numbers: [
          { key: "first_out_s", value: 8 },
          { key: "all_done_s", value: 46 },
          { key: "idle_s", value: 24 },
          { key: "real_first_out_s", value: 9 },
          { key: "real_all_done_s", value: 41 },
        ],
      },
    ],
  },
});
