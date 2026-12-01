import type { PromptDefinition } from "./types";
import { buildPreamble, formatTable, sanitizePromptCell, wrapUserContent } from "./prompt-utils";
import type { TrainingPlan } from "../stores/workspace-types";
import { moduleMinutes, planTotals } from "../training/model";
import { FOUR_C_LABEL } from "../training/parts";

/**
 * Copyable prompts over the training plan shown: its title, who it's for,
 * its length, objectives and modules with each part's minutes and
 * activity, for making it more hands-on, writing a handout and checking it
 * against its objectives. The plan only: never a session logged, its ROTI,
 * its notes or anyone's name. Every line is typed by people, so the data is
 * wrapped as untrusted content.
 */
export function generateTrainingPlannerPrompts(plan: TrainingPlan | null): PromptDefinition[] {
  if (!plan) return [];
  const { total } = planTotals(plan);
  const objectives = plan.objectives
    .map((o, i) => `${i + 1}. ${sanitizePromptCell(o.text, 200)}`)
    .join("\n");
  const served = (ids: readonly string[] | undefined) =>
    (ids ?? [])
      .map((id) => plan.objectives.findIndex((o) => o.id === id) + 1)
      .filter((n) => n > 0)
      .join(", ") || "-";
  const modules = plan.modules
    .slice(0, 12)
    .map((m, i) => {
      const rows = m.parts.map((p) => [
        FOUR_C_LABEL[p.c],
        p.minutes,
        sanitizePromptCell(p.activity, 300) || "-",
      ]);
      return `### ${i + 1}. ${sanitizePromptCell(m.title, 200)} (${moduleMinutes(m)} min; objectives ${served(m.serves)})\n\n${formatTable(["Part", "Minutes", "What happens"], rows)}`;
    })
    .join("\n\n");
  const data = wrapUserContent(
    [
      `Plan: ${sanitizePromptCell(plan.title, 200)}`,
      plan.audience ? `Who it's for: ${sanitizePromptCell(plan.audience, 200)}` : "",
      `Length: ${plan.minutes !== undefined ? `${plan.minutes} minutes available, ` : ""}${total} minutes planned`,
      objectives ? `Objectives:\n${objectives}` : "Objectives: none yet",
      modules || "No modules yet.",
    ]
      .filter(Boolean)
      .join("\n\n")
  );
  const context =
    "It holds a training plan in the 4Cs: each module has four timed parts, Connections, Concepts, Concrete practice and Conclusions, so that people learn by doing.";
  return [
    {
      id: "training-planner-hands-on",
      title: "Make it more hands-on",
      description: "Swap listening for doing, part by part.",
      prompt:
        buildPreamble("Training Planner", context) +
        `## The plan\n\n${data}\n\n## Questions\n\n1. Where do people mostly listen? For each such part, suggest one activity where they do something with the idea instead, in the same minutes.\n2. Which module gives practice too little time compared with concepts? Suggest a new split of its minutes.\n3. Suggest one short, active way to open the session and one to close it.`,
    },
    {
      id: "training-planner-handout",
      title: "Write a one-page handout for a module",
      description: "A page people keep after the session.",
      prompt:
        buildPreamble("Training Planner", context) +
        `## The plan\n\n${data}\n\n## Task\n\nPick the module I name below (or the first one). Write a one-page handout for it in plain words: what the idea is in three sentences, a short checklist for trying it at work, and two questions to talk over with the team. No more than 300 words.\n\nModule: `,
    },
    {
      id: "training-planner-objectives",
      title: "Check the plan against its objectives",
      description: "Does each objective get a module, and enough practice?",
      prompt:
        buildPreamble("Training Planner", context) +
        `## The plan\n\n${data}\n\n## Questions\n\n1. For each objective, which modules serve it, and is there enough practice for people to meet it by the end?\n2. Which objective is the hardest to check? Suggest one way to tell, in the session, whether people met it.\n3. What would you cut if the session had to be 30 minutes shorter?`,
    },
  ];
}
