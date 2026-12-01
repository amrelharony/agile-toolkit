import type { HiringPlan } from "@/lib/stores/workspace-types";

/**
 * How the Hiring Kit's parts change a plan: every change goes through the
 * page, which reads the plan clean, applies the change, checks the lock
 * (lib/hiring/lock), stamps updatedAt and writes it. The Candidates tab
 * (chain C2) takes the same handle.
 */
export interface HiringHandle {
  /**
   * Change a plan now: null once written (or when `change` returns null or
   * the very plan it was given, nothing to do, so nothing is written), else
   * why not (the plan is gone, the change refused it, or the lock did).
   * Callers skip their history log when the control's value didn't change.
   */
  write: (
    planId: string,
    change: (plan: HiringPlan) => HiringPlan | string | null
  ) => string | null;
  /**
   * Change a plan with Undo: the change is checked first (null when it
   * applied, else why not), then written under an Undo toast of its own
   * (`id`); `revert` runs on the plan as it is when Undo is pressed.
   */
  undoable: (opts: {
    planId: string;
    id: string;
    label: string;
    description?: string;
    change: (plan: HiringPlan) => HiringPlan | string | null;
    revert: (plan: HiringPlan) => HiringPlan;
  }) => string | null;
  /** Log a history action, for a real plan only (example plans aren't logged). */
  log: (planId: string, action: string, payload?: Record<string, unknown>) => void;
  /**
   * Unlock a locked plan, through the lock module's `unlockedPlan`: only
   * the page can, because only the page sees the candidates (the Candidates
   * tab passes whether any of the plan's candidates has a submitted
   * scorecard). Null once unlocked (or when it wasn't locked), else why not.
   */
  unlock: (planId: string, hasSubmittedScores: boolean) => string | null;
  /**
   * After an Undo put candidates or a scorecard back: lock each of these
   * plans again when it isn't locked and a candidate of it has a submitted
   * scorecard now (it was unlocked while they were removed), as the first
   * Submit does, with plan_locked logged for a real plan.
   */
  relock: (planIds: readonly string[]) => void;
}
