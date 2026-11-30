/**
 * What Training Planner says beside its Ask Amr buttons (the tools plan's
 * phase 3, P3.6 Wording). lib/site/disclosures re-exports them for the
 * privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with Training Planner's page.
 * No imports. Each line names everything its task's input holds and shows
 * only while the button will send; no input holds a ROTI answer, a count or
 * a delivery note. Drafts the owner approves (D14).
 */

/** Beside Ask Amr for an outline. */
export const TRAINING_OUTLINE_AI_LINE =
  "Sends the plan's title, who it's for, its length, its objectives and the module titles it has, to the AI service.";

/** Beside Ask Amr to draft the parts. */
export const TRAINING_MODULE_AI_LINE =
  "Sends the plan's title, who it's for, this module's title, minutes and objectives, and what its parts say now, to the AI service.";

// Chains append their own constants below this line.
