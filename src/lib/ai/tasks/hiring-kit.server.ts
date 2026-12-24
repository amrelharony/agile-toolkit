/**
 * The Hiring Kit's AI prompts (server half). The runner adds the agile-only
 * scope rule, the guardrail and the JSON-shape line, and wraps `user()` in
 * `<user_content>`: the role, summary, competency and questions are the
 * hiring lead's own words, so they are data. No candidate, interviewer,
 * note or score is ever in the input.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { HIRING_TEMPLATE_LABEL, HIRING_KIND_LABEL } from "@/lib/hiring/model";
import { HIRING_AI_CAPS, hiringDraftQuestionsTask, hiringReviewQuestionsTask } from "./hiring-kit";

/** What every hiring prompt holds to. */
const FAIR =
  "Never ask about age, family, marriage, children, pregnancy, health, disability, religion or beliefs, nationality or where someone comes from, ethnicity, sexuality, politics, union membership, what someone earns or has earned, arrests or a criminal record, smoking or drinking, or anything else that isn't the work. Never use a person's name.";

export const hiringDraftQuestionsPrompt = defineAiPrompt(hiringDraftQuestionsTask, {
  system: [
    "You write questions for a structured job interview, for one competency of a role.",
    "You get the role, its template, a short summary, the competency with why it matters and what weak and strong answers look like, the kinds of question wanted (if any), and the questions the plan already has.",
    `Write up to ${HIRING_AI_CAPS.drafted} new questions. Each one is "past" (about real past work, such as "Tell me about a time…"), "situation" (a realistic situation to talk through) or "exercise" (a short work sample).`,
    "Each question asks one thing only, openly, in plain words: never a yes-or-no question, never a leading one, never a trick.",
    `For each question, list 1 to ${HIRING_AI_CAPS.lookFor} things an interviewer could actually hear in a strong answer, and up to ${HIRING_AI_CAPS.followUps} short follow-up prompts.`,
    `A question is at most ${HIRING_AI_CAPS.text} characters, and each look-for or follow-up at most ${HIRING_AI_CAPS.line}.`,
    FAIR,
    "Do not repeat or reword the questions the plan already has.",
  ].join(" "),
  user: ({ role, template, summary, competency, kinds, existing }) =>
    [
      `Role: ${role}`,
      `Template: ${HIRING_TEMPLATE_LABEL[template]}`,
      ...(summary ? [`Summary: ${summary}`] : []),
      `Competency: ${competency.name}`,
      ...(competency.why ? [`Why it matters: ${competency.why}`] : []),
      ...(competency.low ? [`A weak answer: ${competency.low}`] : []),
      ...(competency.high ? [`A strong answer: ${competency.high}`] : []),
      ...(kinds && kinds.length > 0
        ? [`Kinds wanted: ${kinds.map((k) => `${k} (${HIRING_KIND_LABEL[k]})`).join(", ")}`]
        : []),
      ...(existing.length > 0
        ? ["Questions already in the plan:", ...existing.map((t) => `- ${t}`)]
        : ["Questions already in the plan: none"]),
    ].join("\n"),
});

export const hiringReviewQuestionsPrompt = defineAiPrompt(hiringReviewQuestionsTask, {
  system: [
    "You review the questions of a structured job interview.",
    "You get the role and the plan's questions, each with its id.",
    `List only the questions with a problem, at most ${HIRING_AI_CAPS.reviews}, each with its id exactly as given, its issues, and, when it helps, a rewrite that fixes them.`,
    'The issues are: "closed" (it can be answered yes or no), "leading" (it hints at the answer wanted), "two-in-one" (it asks two things at once), "vague" (it is too broad to point at one real situation) and "not-about-work" (it asks about something that isn\'t the work).',
    `A rewrite is one open question about real work, in plain words, at most ${HIRING_AI_CAPS.text} characters.`,
    FAIR,
    "Leave out every question with no problem.",
  ].join(" "),
  user: ({ role, questions }) =>
    [
      `Role: ${role}`,
      "Questions (id: question):",
      ...questions.map((q) => `- ${q.id}: ${q.text}`),
    ].join("\n"),
});
