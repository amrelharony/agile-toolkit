/**
 * Scrum Master Growth's AI task, the server half: the engine's summary
 * prompt for a Scrum Master's check of themselves. The runner adds the
 * scope rule, the guardrail and the JSON shape, and wraps `user()` in
 * `<user_content>`.
 */

import "server-only";
import { assessmentSummaryPrompt } from "./_assessment.server";
import { smGrowthSummaryTask } from "./sm-growth";

export const smGrowthSummaryPrompt = assessmentSummaryPrompt(smGrowthSummaryTask, {
  who: "a Scrum Master, about themselves",
});
