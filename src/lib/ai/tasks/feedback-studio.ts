/**
 * Feedback Studio's summary task, the def: summarise a saved round of
 * feedback about one person from its scores (the assessment engine's
 * summary task). The person accepts the summary and each focus line one at
 * a time (with Undo); nothing is sent to another tool. The fallback lives
 * in `feedback-studio.lite.ts`, which pages import; the prompt in
 * `feedback-studio.server.ts`.
 */

import { defineAiTask } from "../define-task";
import { ASSESSMENT_SUMMARY_SAMPLE } from "@/lib/assessments/summary";
import {
  ASSESSMENT_SUMMARY_TASK,
  assessmentSummarySchemas,
} from "@/lib/assessments/summary-schema";
import { feedbackStudioSummaryFallback } from "./feedback-studio.lite";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

const { input, output } = assessmentSummarySchemas();

export const feedbackStudioSummaryTask = defineAiTask({
  id: "feedback-studio.summary",
  toolId: "feedback-studio",
  ...ASSESSMENT_SUMMARY_TASK,
  input,
  output,
  fallback: feedbackStudioSummaryFallback,
  sample: { ...ASSESSMENT_SUMMARY_SAMPLE, audience: "others", responses: 5 },
});
