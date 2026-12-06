/**
 * ADKAR's AI prompt (the server half of tasks/adkar.ts). The runner adds
 * the scope rule, the guardrail and the JSON shape, and wraps `user()` in
 * <user_content> tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { ELEMENT_LABEL } from "@/lib/adkar/model";
import { KOTTER_LABEL } from "@/lib/adkar/kotter";
import { CURVE_LABEL } from "@/lib/adkar/curve";
import { LEAN_STAGE_LABEL } from "@/lib/adkar/lean-change";
import { LEAN_OPTIONS_OUTPUT_MAX, adkarLeanOptionsTask } from "./adkar";

export const adkarLeanOptionsPrompt = defineAiPrompt(adkarLeanOptionsTask, {
  system: [
    "You help a team lead a change in how people work, using ADKAR (Awareness, Desire, Knowledge, Ability, Reinforcement) and a Lean Change cycle of insights, options and experiments.",
    `Suggest up to ${LEAN_OPTIONS_OUTPUT_MAX.items} new things to try: "option" for a way the change could go, "experiment" for a small step the team can try within a week or two and look back on.`,
    'For an experiment give "expect": what the team thinks will happen, as something it can see. For each item give "why": one short sentence naming the barrier, the Kotter step or the place on the change curve it answers.',
    "Work on the earliest barrier first. Never repeat an option or experiment already listed, and build on what past experiments taught.",
    "Plain sentences in sentence case, no numbering, no emoji, no names of people and no blame on anyone.",
  ].join(" "),
  user: ({
    name,
    description,
    stage,
    barriers,
    kotterGaps,
    curve,
    insights,
    options,
    experiments,
  }) =>
    [
      `Change: ${name}`,
      description ? `About it: ${description}` : "",
      `Stage now: ${ELEMENT_LABEL[stage]}`,
      barriers.length === 0
        ? "Barriers: (none found yet)"
        : [
            "Barriers (each group's first element scored 3 or lower of 5):",
            ...barriers.map((b) => `- ${b.group}: ${ELEMENT_LABEL[b.element]} (${b.score}/5)`),
          ].join("\n"),
      kotterGaps.length === 0
        ? ""
        : ["Kotter steps not done yet:", ...kotterGaps.map((s) => `- ${KOTTER_LABEL[s]}`)].join(
            "\n"
          ),
      curve.length === 0
        ? ""
        : [
            "Where each group is on the change curve:",
            ...curve.map((c) => `- ${c.group}: ${CURVE_LABEL[c.stage]}`),
          ].join("\n"),
      insights.length === 0
        ? ""
        : ["Insights so far:", ...insights.map((x) => `- ${x}`)].join("\n"),
      options.length === 0 ? "" : ["Options listed:", ...options.map((x) => `- ${x}`)].join("\n"),
      experiments.length === 0
        ? "Experiments: (none yet)"
        : [
            "Experiments so far:",
            ...experiments.map(
              (e) =>
                `- ${e.text} (${LEAN_STAGE_LABEL[e.stage]})${e.learned ? `. Learned: ${e.learned}` : ""}`
            ),
          ].join("\n"),
    ]
      .filter(Boolean)
      .join("\n"),
});
