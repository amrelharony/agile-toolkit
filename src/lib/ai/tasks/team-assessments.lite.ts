/**
 * Team Assessments' AI task, the lite half pages import (no zod; the def,
 * with its schemas, is `team-assessments.ts` and loads on first AI use).
 * The task is the assessment engine's summary (lib/assessments/summary):
 * its input holds a saved round's scores only, and the answer without AI
 * is the engine's own fallback.
 */

import { lazyAiTask } from "../task-ref";
import {
  assessmentSummaryFallback,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

/** The answer without AI (the engine's: strongest and lowest, focus from the bands). */
export const teamAssessmentsSummaryFallback = assessmentSummaryFallback;

export const teamAssessmentsSummaryTask = lazyAiTask<
  AssessmentSummaryInput,
  AssessmentSummaryOutput
>(
  {
    id: "team-assessments.summary",
    toolId: "team-assessments",
    fallback: teamAssessmentsSummaryFallback,
  },
  () => import("./team-assessments").then((m) => m.teamAssessmentsSummaryTask)
);
