/**
 * The Hiring Kit's lock: once a real candidate's first scorecard is
 * submitted, the plan is locked (`lockedAt`), so every candidate is scored
 * against the same competencies and questions. One rule for the page, for
 * Amr's verbs and for the workspace.hiring_plan CRUD (its prepare calls
 * hiringPlanLockProblem), and one sentence for it, HIRING_LOCKED_TEXT.
 *
 * What a locked plan keeps as it is: each competency (its name, weight and
 * score anchors), each question (its competency, words, kind and look-fors),
 * which stages there are and the questions each asks, and `lockedAt` itself:
 * the CRUD and Amr can't see candidates, so they can never clear it. Order
 * doesn't count. The role, the summary, why a competency matters, follow-up
 * prompts, stage names, minutes, interviewers, the status and closedAt can
 * still change. Only the page unlocks a plan, through unlockedPlan, because
 * only the page sees whether any scorecard was submitted.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * no zod, and frozen. Its exports and their shapes never change.
 */

import type { HiringPlan } from "@/lib/stores/workspace-types";

/** The one lock sentence: the page shows it, and the CRUD adds " Nothing was saved.". */
export const HIRING_LOCKED_TEXT =
  "This plan has scores, so its competencies and questions stay as they are: every candidate gets the same. Save a copy to change them.";

/** Whether the plan is locked for scoring. */
export function isLocked(plan: Pick<HiringPlan, "lockedAt">): boolean {
  return typeof plan.lockedAt === "string" && plan.lockedAt !== "";
}

const byId = <T extends { id: string }>(xs: readonly T[] | undefined) =>
  [...(xs ?? [])].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** What a locked plan scores against, in a form where order doesn't count. */
function scoredAgainst(plan: HiringPlan): string {
  return JSON.stringify({
    competencies: byId(plan.competencies).map((c) => [
      c.id,
      c.name,
      c.weight,
      c.low ?? "",
      c.high ?? "",
    ]),
    questions: byId(plan.questions).map((q) => [
      q.id,
      q.competencyId,
      q.text,
      q.kind,
      [...(q.lookFor ?? [])].sort(),
    ]),
    stages: byId(plan.stages).map((s) => [s.id, [...(s.questionIds ?? [])].sort()]),
  });
}

/**
 * Why `next` can't replace `current`: [HIRING_LOCKED_TEXT] when the stored
 * plan is locked and the write changes what it scores against or its
 * `lockedAt` (cleared or moved); empty otherwise, a create and the write
 * that locks an unlocked plan included.
 */
export function hiringPlanLockProblem(next: HiringPlan, current: HiringPlan | undefined): string[] {
  if (!current || !isLocked(current)) return [];
  if (next.lockedAt !== current.lockedAt) return [HIRING_LOCKED_TEXT];
  return scoredAgainst(next) === scoredAgainst(current) ? [] : [HIRING_LOCKED_TEXT];
}

/**
 * The plan without its lock, or null while any real candidate of it has a
 * submitted scorecard (the page counts them in its candidate store).
 */
export function unlockedPlan(plan: HiringPlan, hasSubmittedScores: boolean): HiringPlan | null {
  if (hasSubmittedScores) return null;
  const { lockedAt: _lockedAt, ...rest } = plan;
  void _lockedAt;
  return rest;
}
