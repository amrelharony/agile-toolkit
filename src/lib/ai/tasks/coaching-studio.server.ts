/**
 * Coaching Studio's talk tasks, the server half: the instructions and the
 * user message. Each system text is fixed: only caps and the list of tools
 * a talk may point to (their ids and names, from the registry) are in it.
 * The guide's steps (their ids, labels and what each is for) come from the
 * catalog here, so the browser sends only a model id and never a prompt.
 * The runner adds the scope rule, the guardrail and the JSON shape, and
 * wraps `user()` in `<user_content>`.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { SECTIONED_RULES, sectionListText } from "./_sectioned.server";
import { getToolById } from "@/lib/constants/tools";
import { COACH_FORMATS } from "@/lib/coaching/models";
import { HELP_TOOLS, situationById } from "@/lib/coaching/situations";
import type { CoachModel } from "@/lib/stores/workspace-types";
import {
  COACH_TALK_MAX,
  coachNextQuestionTask,
  coachSumUpTask,
  type NextQuestionInput,
} from "./coaching-studio";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** The tools a talk may point to, as "id (name)": constants, never the input. */
const HELP_TOOL_LINES = HELP_TOOLS.map((id) => `${id} (${getToolById(id)?.name ?? id})`).join(", ");

/** The guide's name and its steps, one per line: "- id: label. what it is for". */
function guideBlock(model: CoachModel): string[] {
  const f = COACH_FORMATS[model];
  return [
    `Guide: ${f.name}`,
    "Its steps:",
    ...f.sections.map((s) => `- ${s.id}: ${oneLine(s.label)}. ${oneLine(s.purpose)}`),
  ];
}

/** The situation, and the talk so far as "Coach: …" and "Me: …" lines. */
function talkBlock(input: Pick<NextQuestionInput, "kind" | "about" | "turns">): string[] {
  return [
    `Situation starter: ${situationById(input.kind)?.label ?? "(none)"}`,
    `What's going on: ${input.about}`,
    "The talk so far:",
    ...(input.turns.length > 0
      ? input.turns.map((t) => `${t.role === "coach" ? "Coach" : "Me"}: ${oneLine(t.text)}`)
      : ["(nothing yet)"]),
  ];
}

export const coachNextQuestionPrompt = defineAiPrompt(coachNextQuestionTask, {
  system: [
    "You coach a Scrum Master who is thinking a work situation through, one question at a time.",
    "The data gives the coaching guide, its steps (id: name. what the step is for), the situation, the step the talk is on and the talk so far.",
    "Ask exactly one open question, at most 30 words, that follows from their last answer.",
    "Give no advice, opinions or options of your own.",
    "Never ask two questions at once, or one already asked.",
    "Stay on a step until it has a clear answer, then move to the next step and set step to its id.",
    `A talk has at most ${COACH_TALK_MAX.questions} questions in all (count the Coach lines so far), so pace the steps to reach the last one by then.`,
    "With Clean Language, build the question only from the person's own words, quoted exactly, and add no ideas or images of your own; when the data names words to ask about, ask about those.",
    "People appear as Teammate A, Teammate B and so on: never guess who they are, and never name anyone.",
    "If they mention harm, harassment, abuse, or a health or safety crisis, set concern to true and ask nothing more about it.",
    "Set finish to true once the last step has a clear answer.",
    "In why, say in a few plain words what the question is for.",
  ].join(" "),
  user: (input) =>
    [
      ...guideBlock(input.model),
      ...talkBlock(input).slice(0, 2),
      `Step now: ${input.step}`,
      ...(input.model === "clean" ? [`Words to ask about: ${input.focus || "(none)"}`] : []),
      ...talkBlock(input).slice(2),
    ].join("\n"),
});

export const coachSumUpPrompt = defineAiPrompt(coachSumUpTask, {
  system: [
    `Write the person's own points from this coaching talk under the steps of its guide, as short plain sentences in their voice ("I want…", "I'll…").`,
    "Use only what they said; never add advice.",
    "People appear as Teammate A, Teammate B and so on: keep those words.",
    `At most ${COACH_TALK_MAX.perStep} lines a step and ${COACH_TALK_MAX.lines} in all, each with step set to the step's id.`,
    `In tools, add up to ${COACH_TALK_MAX.tools} ids from this list that could help with what they'll do, and no others: ${HELP_TOOL_LINES}.`,
    ...SECTIONED_RULES,
  ].join(" "),
  user: (input) =>
    [
      `Guide: ${COACH_FORMATS[input.model].name}`,
      "Its steps (id: label (what it holds). what it is for):",
      sectionListText(COACH_FORMATS[input.model]),
      ...talkBlock(input),
    ].join("\n"),
});
