/**
 * Team Assessments' AI task, the server half: the engine's summary prompt
 * for a team's check. The runner adds the scope rule, the guardrail and the
 * JSON shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { assessmentSummaryPrompt } from "./_assessment.server";
import { teamAssessmentsSummaryTask } from "./team-assessments";

export const teamAssessmentsSummaryPrompt = assessmentSummaryPrompt(teamAssessmentsSummaryTask, {
  who: "a team",
});
