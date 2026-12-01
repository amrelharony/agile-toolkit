import type { TrainingPlan } from "@/lib/stores/workspace-types";

/**
 * A write's outcome: the plan as saved, or why nothing was saved (a
 * sentence to show, or null when there was simply nothing to change).
 */
export type PlanWrite = { ok: true; plan: TrainingPlan } | { ok: false; message: string | null };

/** What a plan's parts get from the page. */
export interface PlanHandle {
  plan: TrainingPlan;
  /** An example plan: never sent or counted, its changes never logged. */
  example: boolean;
  /** The plan as the store holds it now (null once it is gone). */
  read: () => TrainingPlan | null;
  /**
   * Change the plan: `fn` gets the newest plan and the time, and returns
   * the next plan (stamping it, or not) or null for no change. A plan too
   * big to save is refused.
   */
  write: (fn: (p: TrainingPlan, now: string) => TrainingPlan | null) => PlanWrite;
  /** Log to history (nothing for an example plan). */
  log: (action: string, payload?: Record<string, unknown>) => void;
  /** Say something once to a screen reader. */
  announce: (text: string) => void;
}
