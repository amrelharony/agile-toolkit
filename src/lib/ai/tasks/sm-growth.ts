/**
 * Scrum Master Growth's AI task, the def: summarise a saved self-check
 * from its scores (the assessment engine's summary task). The person
 * accepts the summary and each focus line one at a time (with Undo); a
 * focus line can then go to Retro Actions. The fallback lives in
 * `sm-growth.lite.ts`, which pages import; the prompt in
 * `sm-growth.server.ts`.
 */

import { defineAiTask } from "../define-task";
import { ASSESSMENT_SUMMARY_SAMPLE } from "@/lib/assessments/summary";
import {
  ASSESSMENT_SUMMARY_TASK,
  assessmentSummarySchemas,
} from "@/lib/assessments/summary-schema";
import { smGrowthSummaryFallback } from "./sm-growth.lite";

export type { AssessmentSummaryInput, AssessmentSummaryOutput } from "@/lib/assessments/summary";

const { input, output } = assessmentSummarySchemas();

export const smGrowthSummaryTask = defineAiTask({
  id: "sm-growth.summary",
  toolId: "sm-growth",
  ...ASSESSMENT_SUMMARY_TASK,
  input,
  output,
  fallback: smGrowthSummaryFallback,
  sample: { ...ASSESSMENT_SUMMARY_SAMPLE, audience: "self", responses: 1 },
});
