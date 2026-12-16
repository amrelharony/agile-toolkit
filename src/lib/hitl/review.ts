/**
 * Human-in-the-Loop Quality — what a review must carry besides its
 * judgment. The page's Log and the agent's `tool.hitl_quality.record_review`
 * both need at least one of feature, reviewer or reason, by this one rule:
 * a row with none of them shows only "anon" and a rating and can't be traced
 * back to what was reviewed. (Both also need the rating and the agreement:
 * the agent's schema requires them.)
 */

/** The fields that tie a review to what was reviewed. */
export interface ReviewContext {
  feature?: string;
  reviewer?: string;
  reason?: string;
}

/** Whether the review names a feature, a reviewer or a reason (blank doesn't count). */
export function hasReviewContext(r: ReviewContext): boolean {
  return Boolean(r.feature?.trim() || r.reviewer?.trim() || r.reason?.trim());
}

/** What the page and the agent say when a review has none of them. */
export const REVIEW_CONTEXT_MESSAGE = "Add a feature, reviewer or reason.";
