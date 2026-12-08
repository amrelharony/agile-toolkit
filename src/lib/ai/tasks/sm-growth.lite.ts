/**
 * Scrum Master Growth's AI task, the lite half pages import (no zod; the
 * def, with its schemas, is `sm-growth.ts` and loads on first AI use). The
 * task is the assessment engine's summary (lib/assessments/summary): its
 * input holds a saved self-check's scores only, never the audit, the steps,
 * evidence or a note, and the answer without AI is the engine's own
 * fallback.
 */

import { lazyAiTask } from "../task-ref";
import {
  assessmentSummaryFallback,
  type AssessmentSummaryInput,
  type AssessmentSummaryOutput,
} from "@/lib/assessments/summary";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

/** The answer without AI (the engine's: strongest and lowest, focus from the bands). */
export const smGrowthSummaryFallback = assessmentSummaryFallback;

export const smGrowthSummaryTask = lazyAiTask<AssessmentSummaryInput, AssessmentSummaryOutput>(
  { id: "sm-growth.summary", toolId: "sm-growth", fallback: smGrowthSummaryFallback },
  () => import("./sm-growth").then((m) => m.smGrowthSummaryTask)
);
