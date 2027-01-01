/**
 * Where a story stands for refinement: still to refine, sized, ready. Pure
 * and server-safe (no store, no React), so the Refinement page, its session
 * logic (app/(tools)/refinement/session.ts re-exports these), the
 * multi-team session's summary and Amr's refinement verbs share one
 * definition of "ready".
 */

import type { Story } from "@/lib/stores/workspace-types";
import { hasStoryPoints } from "@/lib/sprints/plan";

/** Not started yet: still in the backlog, or planned into a sprint and to do. */
export function isRefinementCandidate(story: Pick<Story, "status">): boolean {
  return story.status === "backlog" || story.status === "todo";
}

/**
 * No points yet. The same test as the cockpit's "backlog stories to size"
 * (sprint/view.ts), so the number on its "Refine the backlog" card is the
 * number of unsized backlog stories the Refinement page lists.
 */
export function isUnsized(story: Pick<Story, "points">): boolean {
  return !hasStoryPoints(story);
}

/**
 * Marked ready and sized. A story marked ready without points (by an agent,
 * or before an estimate was cleared) stays on the list: it can't be weighed
 * against a sprint's capacity yet.
 */
export function isReady(story: Pick<Story, "readiness" | "points">): boolean {
  return story.readiness?.ready === true && !isUnsized(story);
}
