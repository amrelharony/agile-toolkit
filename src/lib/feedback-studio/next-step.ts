/**
 * Feedback Studio's data-aware next steps (lib/tools/next-steps.ts calls
 * `feedbackStudioNextSteps` through a lazy rule). It reads the saved rounds
 * through the engine's reader (`roundsFor`, which floors each row at its
 * minimum), takes only rounds about you (audience "team"), never an
 * example, and looks at the newest:
 *   1. it has no summary kept: pick what to try from it;
 *   2. it is more than 90 days old: time to ask the team again.
 * A round about a colleague gets no step: the follow-up is theirs.
 * Pure: no store, no React, no "use client" module.
 */

import { roundsFor } from "@/lib/assessments/rounds";
import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";

/** What the rule reads from the workspace. */
export interface FeedbackStudioStepsInput {
  rounds: Workspace["assessmentRounds"];
}

/** Days after which the team is asked again. */
export const ASK_AGAIN_DAYS = 90;

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Its next steps, given today (YYYY-MM-DD). */
export function feedbackStudioNextSteps(s: FeedbackStudioStepsInput, today: string): NextStep[] {
  const upward = roundsFor(s.rounds, "feedback-studio", undefined, "team").filter(
    (r) => !isExampleId(r.id) && !isExampleId(r.pairId ?? "")
  );
  const newest = upward[upward.length - 1];
  if (!newest) return [];
  const steps: NextStep[] = [];
  if (!newest.summary) {
    steps.push({
      id: "feedback-studio-pick-what-to-try",
      label: "Pick what to try from your team's feedback",
      detail: "Read the strengths and the room to grow, and write what you'll try.",
      href: newest.pairId
        ? `/feedback-studio?tab=ask&ask=${encodeURIComponent(newest.pairId)}`
        : "/feedback-studio?tab=ask",
    });
  }
  const days = Math.floor((dayMs(today) - dayMs(newest.date)) / 86_400_000);
  if (Number.isFinite(days) && days > ASK_AGAIN_DAYS) {
    const months = Math.floor(days / 30);
    steps.push({
      id: "feedback-studio-ask-again",
      label: `It's been ${months} months since you asked your team for feedback`,
      detail: "Set up a new round to see what has changed.",
      href: "/feedback-studio?tab=ask",
    });
  }
  return steps;
}
