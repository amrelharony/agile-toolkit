/**
 * Feedback Studio's summary task, the server half: the engine's summary
 * prompt for feedback about one person from anonymous colleagues, who are
 * never named. The runner adds the scope rule, the guardrail and the JSON
 * shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { assessmentSummaryPrompt } from "./_assessment.server";
import { feedbackStudioSummaryTask } from "./feedback-studio";

export const feedbackStudioSummaryPrompt = assessmentSummaryPrompt(feedbackStudioSummaryTask, {
  who: "a person, from anonymous colleagues",
});
