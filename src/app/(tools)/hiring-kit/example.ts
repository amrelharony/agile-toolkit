import { exampleId } from "@/lib/utils/example-id";
import { bankQuestion } from "@/lib/hiring/bank";
import { templateCompetencies } from "@/lib/hiring/templates";
import type { HiringPlan, HiringQuestion } from "@/lib/stores/workspace-types";

/** The example plan's id: Clear example removes exactly this row. */
export const EXAMPLE_PLAN_ID = exampleId("hiring-plan");

/** The weights the example gives the Scrum Master template's first five competencies. */
const WEIGHTS = [3, 3, 2, 2, 1] as const;
/** The competency ids, in the template's order. */
const COMPETENCY_IDS = ["hc-facilitation", "hc-coaching", "hc-blockers", "hc-scrum", "hc-po"];
/** Two bank questions for each competency. */
const QUESTION_IDS = [
  ["sm-facilitation-1", "sm-facilitation-2"],
  ["sm-coaching-1", "sm-coaching-2"],
  ["sm-blockers-1", "sm-blockers-2"],
  ["sm-scrum-1", "sm-scrum-2"],
  ["sm-po-1", "sm-po-2"],
];

/**
 * "Scrum Master, payments team": the Scrum Master template's first five
 * competencies, two bank questions each and two stages, open and locked (a
 * scorecard was submitted), so the page shows what a plan in use looks
 * like. The interviewers, Sam and Priya, are made up and never offered to
 * the team. One plan, under an example id.
 */
export function buildExample(now: Date = new Date()): HiringPlan[] {
  const at = now.toISOString();
  const locked = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const competencies = templateCompetencies("scrum-master")
    .slice(0, 5)
    .map((c, i) => ({
      id: COMPETENCY_IDS[i],
      name: c.name,
      why: c.why,
      weight: WEIGHTS[i],
      low: c.low,
      high: c.high,
      bankId: c.bankId,
    }));
  const questions: HiringQuestion[] = QUESTION_IDS.flatMap((pair, i) =>
    pair.map((bankId, j) => {
      const q = bankQuestion(bankId)!;
      return {
        id: `hq-${i + 1}-${j + 1}`,
        competencyId: COMPETENCY_IDS[i],
        text: q.text,
        kind: q.kind,
        lookFor: [...q.lookFor],
        ...(q.followUps ? { followUps: [...q.followUps] } : {}),
        bankId,
      };
    })
  );
  return [
    {
      id: EXAMPLE_PLAN_ID,
      role: "Scrum Master, payments team",
      template: "scrum-master",
      summary:
        "A Scrum Master for a team of six that ships payment features every two weeks and works closely with risk and support.",
      status: "open",
      competencies,
      questions,
      stages: [
        {
          id: "hs-panel",
          name: "Panel interview",
          minutes: 60,
          questionIds: questions.filter((q) => q.id.endsWith("-1")).map((q) => q.id),
          interviewers: ["Sam", "Priya"],
        },
        {
          id: "hs-team",
          name: "Conversation with the team",
          minutes: 45,
          questionIds: questions.filter((q) => q.id.endsWith("-2")).map((q) => q.id),
          interviewers: ["Sam"],
        },
      ],
      lockedAt: locked,
      createdAt: at,
      updatedAt: at,
    },
  ];
}
