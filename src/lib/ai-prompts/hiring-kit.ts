import type { PromptDefinition } from "./types";
import { buildPreamble, wrapUserContent } from "./prompt-utils";
import type { HiringPlan } from "../stores/workspace-types";
import {
  HIRING_KIND_LABEL,
  HIRING_SCORE_LABELS,
  HIRING_TEMPLATE_LABEL,
  plural,
} from "../hiring/model";

/**
 * Copyable prompts over one Hiring Kit plan: the role, its summary, the
 * competencies with their weights and anchors, the questions with what to
 * listen for, and each stage's name, minutes, question count and how many
 * interviewers it has. Never an interviewer's name, and never a candidate:
 * the builder takes the plan only, and the plan holds no candidate. The
 * plan's text is typed by people, so it is wrapped as untrusted content.
 * "Run with AI" sends the prompt through the owner's route.
 */
export function generateHiringKitPrompts(plan: HiringPlan): PromptDefinition[] {
  const competencies = plan.competencies.map((c) => {
    const questions = plan.questions.filter((q) => q.competencyId === c.id);
    return [
      `- ${c.name} (weight ${c.weight} of 3)`,
      ...(c.why ? [`  Why: ${c.why}`] : []),
      ...(c.low ? [`  A weak answer: ${c.low}`] : []),
      ...(c.high ? [`  A strong answer: ${c.high}`] : []),
      ...questions.flatMap((q) => [
        `  Question (${HIRING_KIND_LABEL[q.kind]}): ${q.text}`,
        ...(q.lookFor.length > 0 ? [`    Listen for: ${q.lookFor.join("; ")}`] : []),
      ]),
    ].join("\n");
  });
  const stages = plan.stages.map(
    (s) =>
      `- ${s.name}: ${plural(s.minutes, "minute")}, ${plural(s.questionIds.length, "question")}, ${plural(s.interviewers.length, "interviewer")}`
  );
  const data = wrapUserContent(
    [
      `Role: ${plan.role}`,
      `Template: ${HIRING_TEMPLATE_LABEL[plan.template]}`,
      ...(plan.summary ? [`Summary: ${plan.summary}`] : []),
      "",
      "Competencies and questions:",
      competencies.length > 0 ? competencies.join("\n") : "(none yet)",
      "",
      "Interview stages:",
      stages.length > 0 ? stages.join("\n") : "(none yet)",
    ].join("\n")
  );
  const scoring = HIRING_SCORE_LABELS.map((s) => `${s.value} = ${s.label}`).join("; ");
  const preamble = buildPreamble(
    "Hiring Kit",
    "It holds a structured interview plan for one role: competencies with weights and score anchors, questions about real work, and the interview stages. Only the plan is shared here: no candidate and no interviewer's name."
  );
  return [
    {
      id: "hiring-kit-fairness",
      title: "Review the questions for fairness",
      description: "Check every question asks about the work, openly, one thing at a time.",
      prompt:
        preamble +
        `## The plan\n\n${data}\n\n## Questions\n\n1. Which questions could be answered with yes or no, hint at an answer, ask two things at once, or ask about anything that isn't the work? Suggest a fairer wording for each.\n2. Which competencies have too few questions, or questions that don't really test them?\n3. Is anything in the plan likely to favour some candidates over others for reasons that have nothing to do with the role?`,
    },
    {
      id: "hiring-kit-work-sample",
      title: "Design a work sample for this role",
      description: "A short, realistic exercise and how to score it.",
      prompt:
        preamble +
        `## The plan\n\n${data}\n\n## Questions\n\n1. Design one work sample of 30 to 45 minutes that tests the two most heavily weighted competencies with a realistic task from this role.\n2. Write what a candidate is given, what they're asked to do, and what to listen for, scored on this guide: ${scoring}.\n3. How can the exercise stay fair for candidates with different backgrounds?`,
    },
    {
      id: "hiring-kit-brief",
      title: "Brief the interviewers",
      description: "A one-page brief so every interviewer runs the plan the same way.",
      prompt:
        preamble +
        `## The plan\n\n${data}\n\n## Questions\n\n1. Write a one-page brief for the interviewers: the role, what each competency means here, and how to use the questions and the scoring guide (${scoring}).\n2. Add three reminders: score alone before the debrief, write down evidence (what was said or done) for every score, and talk about the answers, never the person.\n3. List what interviewers should never ask about.`,
    },
  ];
}
