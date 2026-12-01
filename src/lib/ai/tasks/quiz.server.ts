/**
 * Quiz's AI task, the server half: the instructions and the user message.
 * The runner adds the scope rule, the guardrail and the JSON shape, and
 * wraps `user()` (the topic and the quiz's prompts) in `<user_content>`.
 * The browser sends no prompt.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { quizDraftTask, type QuizDraftInput } from "./quiz";

const LEVEL: Record<QuizDraftInput["level"], string> = {
  new: "someone new to Scrum: the basics, in everyday words",
  practised: "someone who has worked in a Scrum Team: situations they meet in practice",
  expert: "an experienced Scrum Master or coach: subtle cases and trade-offs",
};

const KIND: Record<QuizDraftInput["kinds"][number], string> = {
  single: '"single": exactly one right option; answer holds its index',
  multi: '"multi": at least one right option but not all; answer holds their indexes',
  truefalse: '"truefalse": options exactly ["True", "False"]; answer [0] for true or [1] for false',
  order:
    '"order": options written in the right order, first to last; answer is every index in that order, starting [0, 1, …]',
};

export const quizDraftPrompt = defineAiPrompt(quizDraftTask, {
  system: [
    "You write practice questions for a team quiz about Scrum and agile ways of working.",
    "Write each question in your own words. Never copy sentences from the Scrum Guide or from any published exam, open assessment, certification test or practice test.",
    `Each question has a prompt of at most ${QUIZ_CAPS.prompt} characters and ${QUIZ_CAPS.minOptions} to 4 short, different options.`,
    "Make the wrong options believable, and don't let the right one stand out by its length or wording.",
    'No trick wording, no double negatives, and no "all of the above" or "none of the above".',
    "Add one plain sentence of explanation that says why the answer is right.",
    "Plain text only: no Markdown, no numbering inside the prompt, no emoji.",
    "If you are not sure of the right answer, leave the question out rather than guess.",
    "Never repeat a question the quiz already holds.",
  ].join(" "),
  user: ({ topic, level, kinds, count, existing }) =>
    [
      `Topic: ${topic}`,
      `Level: ${LEVEL[level]}`,
      `Write up to ${count} questions, using only these kinds:`,
      ...kinds.map((k) => `- ${KIND[k]}`),
      "Questions already in the quiz:",
      ...(existing.length > 0 ? existing.map((p) => `- ${p}`) : ["(none yet)"]),
    ].join("\n"),
});
