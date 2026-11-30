/**
 * Team Assessments' AI task, the def: summarise a saved round of a team
 * check from its scores (the assessment engine's summary task). The person
 * accepts the summary and each focus line one at a time (with Undo); a
 * focus line can then go to the retro, Retro Actions or the Impediment
 * Tracker. The fallback lives in `team-assessments.lite.ts`, which pages
 * import; the prompt in `team-assessments.server.ts`.
 */

import { defineAiTask } from "../define-task";
import { ASSESSMENT_SUMMARY_SAMPLE } from "@/lib/assessments/summary";
import {
  ASSESSMENT_SUMMARY_TASK,
  assessmentSummarySchemas,
} from "@/lib/assessments/summary-schema";
import { teamAssessmentsSummaryFallback } from "./team-assessments.lite";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

const { input, output } = assessmentSummarySchemas();

export const teamAssessmentsSummaryTask = defineAiTask({
  id: "team-assessments.summary",
  toolId: "team-assessments",
  ...ASSESSMENT_SUMMARY_TASK,
  input,
  output,
  fallback: teamAssessmentsSummaryFallback,
  sample: ASSESSMENT_SUMMARY_SAMPLE,
});
