/**
 * A training module run on the shared step timer (lib/timer/step-timer):
 * its steps, and how a stored run reads back.
 *
 * The run holds its own steps, built from the module when it starts, so it
 * carries on even when its plan or module is deleted meanwhile (Squad
 * Session rebuilds its steps from fixed ones, so its reader can't be
 * copied). The page's store (app/(tools)/training-planner/run.ts) keeps it
 * per tab, on sessionStorage, never synced.
 *
 * Pure: no React, no store.
 */

import type { StepRun, TimedStep } from "@/lib/timer/step-timer";
import type { TrainingModule } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { TRAINING_PLANNER_PATH } from "./model";
import { FOUR_C_LABEL } from "./parts";

/** Where the run is kept in this tab. */
export const TRAINING_RUN_KEY = "agile-toolkit:training-planner:run";

/** A step's label, 1 to this many characters. */
export const STEP_LABEL_MAX = 80;
/** A step's hint (its activity), at most this many characters. */
export const STEP_HINT_MAX = 200;
/** A step's length: one minute to four hours. */
export const STEP_SECONDS_MIN = 60;
export const STEP_SECONDS_MAX = 14_400;
/** The run's title (the module's), at most this many characters. */
export const RUN_TITLE_MAX = 200;

export interface TrainingRunState {
  /** The plan and module the run was started from; null when no run is on. */
  planId: string | null;
  moduleId: string | null;
  run: StepRun | null;
}

export const NO_TRAINING_RUN: TrainingRunState = { planId: null, moduleId: null, run: null };

/** A module's run: one step per part that has minutes, its activity as the hint. */
export function moduleSteps(module: TrainingModule): TimedStep[] {
  return module.parts
    .filter((p) => p.minutes > 0)
    .map((p) => {
      const hint = cutText(p.activity.replace(/\s+/g, " ").trim(), STEP_HINT_MAX).trimEnd();
      return {
        id: `${module.id}:${p.c}`,
        label: FOUR_C_LABEL[p.c],
        seconds: p.minutes * 60,
        ...(hint ? { hint } : {}),
      };
    });
}

/** The run's title: the module's, cut to its cap. */
export const runTitle = (module: TrainingModule): string =>
  cutText(module.title.replace(/\s+/g, " ").trim(), RUN_TITLE_MAX).trimEnd() || "Training module";

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);

function readStep(raw: unknown): TimedStep | null {
  if (!isRow(raw) || typeof raw.id !== "string" || raw.id === "") return null;
  if (typeof raw.label !== "string" || raw.label.length < 1 || raw.label.length > STEP_LABEL_MAX) {
    return null;
  }
  const s = raw.seconds;
  if (
    typeof s !== "number" ||
    !Number.isInteger(s) ||
    s < STEP_SECONDS_MIN ||
    s > STEP_SECONDS_MAX
  ) {
    return null;
  }
  if (raw.hint !== undefined && (typeof raw.hint !== "string" || raw.hint.length > STEP_HINT_MAX)) {
    return null;
  }
  return {
    id: raw.id,
    label: raw.label,
    seconds: s,
    ...(typeof raw.hint === "string" && raw.hint ? { hint: raw.hint } : {}),
  };
}

/**
 * A stored run the page can carry on with, or no run: stored values can
 * hold anything. It is kept only when it is this page's, every step has a
 * unique id, a label of 1–80 characters, whole seconds from 60 to 14,400
 * and a hint of at most 200 characters, and its index is in range.
 */
export function normalizeTrainingRun(raw: unknown): TrainingRunState {
  if (!isRow(raw)) return NO_TRAINING_RUN;
  const { planId, moduleId, run } = raw;
  if (typeof planId !== "string" || !planId || typeof moduleId !== "string" || !moduleId) {
    return NO_TRAINING_RUN;
  }
  if (!isRow(run) || run.owner !== TRAINING_PLANNER_PATH || typeof run.title !== "string") {
    return NO_TRAINING_RUN;
  }
  if (!Array.isArray(run.steps) || run.steps.length === 0) return NO_TRAINING_RUN;
  const steps: TimedStep[] = [];
  const ids = new Set<string>();
  for (const raw of run.steps) {
    const step = readStep(raw);
    if (!step || ids.has(step.id)) return NO_TRAINING_RUN;
    ids.add(step.id);
    steps.push(step);
  }
  const index = run.index;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= steps.length) {
    return NO_TRAINING_RUN;
  }
  return {
    planId,
    moduleId,
    run: {
      owner: TRAINING_PLANNER_PATH,
      title: cutText(run.title, RUN_TITLE_MAX),
      steps,
      index,
      finished: run.finished === true,
    },
  };
}
