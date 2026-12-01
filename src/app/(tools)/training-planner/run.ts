"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { claimDock, useDockTimer, type DockedTimer } from "@/lib/timer/dock-timer";
import { nextStep, startSteps, stepDock, type StepRun } from "@/lib/timer/step-timer";
import type { TrainingModule } from "@/lib/stores/workspace-types";
import { TRAINING_PLANNER_PATH } from "@/lib/training/model";
import {
  NO_TRAINING_RUN,
  TRAINING_RUN_KEY,
  moduleSteps,
  normalizeTrainingRun,
  runTitle,
  type TrainingRunState,
} from "@/lib/training/run";

export { NO_TRAINING_RUN, TRAINING_RUN_KEY, normalizeTrainingRun, type TrainingRunState };

/**
 * A module's run on the docked timer: one step per part with minutes, so
 * the time keeps counting while the trainer opens another tool. Kept per
 * tab (sessionStorage, like the dock and Squad Session's run), never
 * synced: coming back finds it where it was, and it holds its own steps, so
 * it carries on even if its plan or module is deleted meanwhile. Another
 * page's timer is never replaced: starting then says who holds the dock.
 */
export const useTrainingRun = create<TrainingRunState>()(
  persist((): TrainingRunState => NO_TRAINING_RUN, {
    name: TRAINING_RUN_KEY,
    storage: createJSONStorage(() => sessionStorage),
    skipHydration: true,
    merge: (persisted, current) =>
      persisted ? { ...current, ...normalizeTrainingRun(persisted) } : current,
  })
);

export type TrainingClaim = { ok: true; run: StepRun } | { ok: false; holder: DockedTimer };

/** Start `module` of plan `planId` from its first part, unless another page holds the dock. */
export function startModuleRun(
  planId: string,
  module: TrainingModule,
  now: number = Date.now()
): TrainingClaim | null {
  const steps = moduleSteps(module);
  if (steps.length === 0) return null;
  const run = startSteps(TRAINING_PLANNER_PATH, runTitle(module), steps);
  const claim = claimDock(stepDock(run, now) as DockedTimer);
  if (!claim.ok) return claim;
  useTrainingRun.setState({ planId, moduleId: module.id, run });
  return { ok: true, run };
}

/** Move to the next part and start its countdown; past the last one the dock is freed. */
export function advanceModuleRun(now: number = Date.now()): TrainingClaim | null {
  const { run } = useTrainingRun.getState();
  if (!run || run.finished) return null;
  const next = nextStep(run);
  if (next.finished) {
    releaseDock();
    useTrainingRun.setState({ run: next });
    return { ok: true, run: next };
  }
  const claim = claimDock(stepDock(next, now) as DockedTimer);
  if (!claim.ok) return claim;
  useTrainingRun.setState({ run: next });
  return { ok: true, run: next };
}

/** End the run and free the dock (another page's timer is left alone). */
export function stopModuleRun(): void {
  releaseDock();
  useTrainingRun.setState(NO_TRAINING_RUN);
}

function releaseDock(): void {
  const dock = useDockTimer.getState();
  if (dock.timer?.href === TRAINING_PLANNER_PATH) dock.stop();
}

/**
 * Whether a stored run is still on: a run whose dock is no longer this
 * page's was stopped from the pill on another page, so it's over. A
 * finished run has no dock and stays until it is closed.
 */
export function runIsLive(run: StepRun | null, timer: DockedTimer | null): boolean {
  if (!run) return false;
  return run.finished || timer?.href === TRAINING_PLANNER_PATH;
}
