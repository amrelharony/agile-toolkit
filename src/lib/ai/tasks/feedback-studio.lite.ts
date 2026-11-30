/**
 * Feedback Studio's summary task, the lite half pages import (no zod; the
 * def, with its schemas, is `feedback-studio.ts` and loads on first AI
 * use). The task is the assessment engine's summary
 * (lib/assessments/summary): its input holds a saved round's scores only,
 * never who it is about or who answered, and the answer without AI is the
 * engine's own fallback.
 */

import { lazyAiTask } from "../task-ref";
import {
  assessmentSummaryFallback,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

/** The answer without AI (the engine's: strongest and lowest, focus from the bands). */
export const feedbackStudioSummaryFallback = assessmentSummaryFallback;

export const feedbackStudioSummaryTask = lazyAiTask<
  AssessmentSummaryInput,
  AssessmentSummaryOutput
>(
  {
    id: "feedback-studio.summary",
    toolId: "feedback-studio",
    fallback: feedbackStudioSummaryFallback,
  },
  () => import("./feedback-studio").then((m) => m.feedbackStudioSummaryTask)
);
