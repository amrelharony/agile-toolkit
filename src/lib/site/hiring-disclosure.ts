/**
 * What the Hiring Kit says about candidates, fairness and Amr's AI (the
 * tools plan's phase 3, P3.6 Wording). lib/site/disclosures re-exports them
 * for the privacy page; components import them from here, never through
 * disclosures.ts.
 *
 * A module of its own so the text ships only with the Hiring Kit's page.
 * No imports.
 *
 * Candidates live in the kit's own tool store, which syncs to the signed-in
 * owner's account like every tool store and rides in downloaded backups;
 * nothing but the kit's page reads it, and a candidate is removed the first
 * time the kit opens more than 90 days after their last change. The AI
 * lines name everything their tasks' inputs hold: never a candidate, an
 * interviewer, a note or a score. Drafts the owner approves (D13, D14).
 */

/** At the top of the Candidates tab. */
export const HIRING_CANDIDATES_NOTICE =
  "Candidates' codes, notes, scores and hiring decisions are saved in this browser and in any backup you download; signed in, they also sync to your own account. No AI feature and none of Amr's actions read them. Each candidate is removed the first time the Hiring Kit opens more than 90 days after their last change. Use initials or a code, not a full name.";

/** Under the plan. */
export const HIRING_FAIRNESS_NOTE =
  "The Hiring Kit helps you ask every candidate the same questions and score what you heard. It doesn't replace your company's hiring process, or advice on the law where you hire.";

/** Beside Ask Amr for questions. */
export const HIRING_QUESTIONS_AI_LINE =
  "Sends the role, its template and summary, this competency with its why and anchors, and the plan's questions, to the AI service. Candidates, interviewers, notes and scores are never sent.";

/** Beside Check the questions. */
export const HIRING_REVIEW_AI_LINE =
  "Sends the role and the plan's questions, to the AI service. Candidates, interviewers, notes and scores are never sent.";

/** Under Check the questions, always: a question with no flag can still be unfair (for owner approval). */
export const HIRING_CHECK_LIMITS_LINE =
  "The checks look for common wordings in English. They miss some unfair questions and can flag a fair one, so read every question yourself.";

/** On the Practice tab (chain C19; for owner approval, D14). */
export const HIRING_PRACTICE_LINE =
  "Practise answering, one question at a time, with a timer. Nothing you do here is saved.";

/** On the Plan tab right after a role with candidates is closed, before "Remove them now?" (chain C22; for owner approval, D14). */
export const HIRING_CLOSE_OFFER_LINE =
  "Closing the role keeps its candidates until 90 days after their last change.";

/** Under "Candidates of a removed role" (chain C22; for owner approval, D14). */
export const HIRING_REMOVED_ROLE_LINE =
  "Their plan was deleted. They stay here until you remove them, or until 90 days after their last change.";

/** In the dialog when a plan with candidates is removed (chain C22; for owner approval, D14). */
export const HIRING_REMOVE_PLAN_LINE =
  "Removing only the plan keeps its candidates under Candidates of a removed role, until you remove them there or 90 days after their last change.";

// Chains append their own constants below this line.
