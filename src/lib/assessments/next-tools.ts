/**
 * The tools an assessment band or an AI summary's focus line may point to,
 * by id, alphabetical. A band's `toolId` and the summary task's `toolId`
 * are checked against it (`instrumentProblems`, the summary schema). Every
 * id is a real tool (test/assessments/catalog.test.ts). Frozen after the
 * Phase 3 pin: a new id is a follow-up. No imports.
 */

export const ASSESSMENT_NEXT_TOOLS = [
  "card-decks",
  "coaching-studio",
  "community-of-practice",
  "decision-log",
  "dod-builder",
  "dora-scorecard",
  "feedback-studio",
  "health-check",
  "icebreaker",
  "impediments",
  "improve",
  "kickoff",
  "know-each-other",
  "kudos",
  "liberating-structures",
  "management-kit",
  "meddlers",
  "one-on-one",
  "platform-maturity",
  "product-goal",
  "psych-safety",
  "quiz",
  "raci",
  "refinement",
  "release-readiness",
  "reteaming",
  "retro",
  "retro-actions",
  "root-cause",
  "scrum-guide",
  "skills-matrix",
  "sm-notebook",
  "sprint-goal",
  "team-topologies",
  "training-planner",
  "working-agreement",
] as const;

export type AssessmentNextTool = (typeof ASSESSMENT_NEXT_TOOLS)[number];

/** Whether `v` is one of ASSESSMENT_NEXT_TOOLS. */
export function isAssessmentNextTool(v: unknown): v is AssessmentNextTool {
  return typeof v === "string" && (ASSESSMENT_NEXT_TOOLS as readonly string[]).includes(v);
}
