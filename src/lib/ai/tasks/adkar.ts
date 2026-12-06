/**
 * ADKAR's AI task, the def (prompt in adkar.server.ts; pages import
 * `adkar.lite.ts`, which holds the caps, the input builder and the
 * fallback):
 *
 *   adkar.lean_options  a change's name, description and stage, its groups'
 *                       barriers and latest places on the change curve, the
 *                       Kotter steps not done yet, and its insights, options
 *                       and experiments → up to 8 options or experiments to
 *                       try, each with what to expect and why
 *
 * The person accepts one, all or none; accepted items go into Options or
 * Experiments (at Getting ready) through the page's own writes, with Undo.
 * The fallback needs no model: template lines keyed by the barrier, the
 * first Kotter gap and the latest curve stage. The input never holds the
 * owner, a note or a date.
 *
 * At its caps the input is 120 + 1,000 characters, 10 barriers and 10
 * curve places of a 120-character group name, 20 insights of 300, 12
 * options of 200 and 12 experiments of 200 + 200: about 17,000 counted
 * characters, under 52 KB in 3-byte text, inside TOOL_AI_BODY_BUDGET, so it
 * needs no fitter (the golden test checks the largest input fits).
 */

import { z } from "zod";
import { defineAiTask, type SchemaOf } from "../define-task";
import {
  ADKAR_ELEMENTS,
  CHANGE_CURVE_STAGES,
  KOTTER_STEPS,
  LEAN_CHANGE_STAGES,
} from "@/lib/stores/workspace-types";
import { LEAN_OPTIONS_INPUT_MAX, LEAN_OPTIONS_OUTPUT_MAX, leanOptionsFallback } from "./adkar.lite";

export {
  LEAN_OPTIONS_INPUT_MAX,
  LEAN_OPTIONS_OUTPUT_MAX,
  leanOptionsBlocker,
  leanOptionsFallback,
  leanOptionsInputFor,
} from "./adkar.lite";

const Line = (max: number) => z.string().trim().max(max);
const I = LEAN_OPTIONS_INPUT_MAX;
const O = LEAN_OPTIONS_OUTPUT_MAX;

const leanOptionsInput = z.object({
  name: Line(I.name).min(1),
  description: Line(I.description),
  stage: z.enum(ADKAR_ELEMENTS),
  barriers: z
    .array(
      z.object({
        group: Line(I.group).min(1),
        element: z.enum(ADKAR_ELEMENTS),
        score: z.number().int().min(1).max(5),
      })
    )
    .max(I.barriers),
  kotterGaps: z.array(z.enum(KOTTER_STEPS)).max(I.kotterGaps),
  curve: z
    .array(z.object({ group: Line(I.group).min(1), stage: z.enum(CHANGE_CURVE_STAGES) }))
    .max(I.curve),
  insights: z.array(Line(I.insight).min(1)).max(I.insights),
  options: z.array(Line(I.option).min(1)).max(I.options),
  experiments: z
    .array(
      z.object({
        text: Line(I.experiment).min(1),
        stage: z.enum(LEAN_CHANGE_STAGES),
        learned: Line(I.learned).optional(),
      })
    )
    .max(I.experiments),
});

const leanOptionsOutput = z.object({
  items: z
    .array(
      z.object({
        kind: z.enum(["option", "experiment"]),
        text: Line(O.text).min(1),
        expect: Line(O.expect).optional(),
        why: Line(O.why).optional(),
      })
    )
    .max(O.items),
});

export type LeanOptionsInput = SchemaOf<typeof leanOptionsInput>;
export type LeanOptionsOutput = SchemaOf<typeof leanOptionsOutput>;

export const adkarLeanOptionsTask = defineAiTask({
  id: "adkar.lean_options",
  toolId: "adkar",
  tier: "full",
  effort: "low",
  maxTokens: 4096,
  input: leanOptionsInput,
  output: leanOptionsOutput,
  fallback: leanOptionsFallback,
  sample: {
    name: "Trunk-based development",
    description: "Short-lived branches and feature flags instead of release branches.",
    stage: "ability",
    barriers: [{ group: "Support", element: "desire", score: 2 }],
    kotterGaps: ["volunteers", "wins", "momentum", "anchor"],
    curve: [{ group: "Support", stage: "resisting" }],
    insights: ["Support worries that more releases mean more incidents."],
    options: ["Show Support the incident numbers each week"],
    experiments: [
      {
        text: "Feature flags on one service for two weeks",
        stage: "review",
        learned: "Rollbacks got faster; nobody missed the release branch.",
      },
    ],
  },
});
