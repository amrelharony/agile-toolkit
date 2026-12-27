/**
 * The migration Model Migration shows before anything is saved: no models yet
 * and the ten starter steps. The page and Amr's verbs both start from it, so
 * a first write from either one keeps the steps on the page.
 */

import type { ModelMigration } from "@/lib/stores/workspace-types";

/** The one migration's id, the same on the page, in the verbs and in sync. */
export const MIGRATION_ID = "modelMigration:current";

/**
 * The starter list of a new migration; a saved one keeps its own steps. The
 * prompt is adapted before the last round of tests, so what users get in the
 * canary is the pair that was tested. The canary ends when enough answers
 * have been judged, not at a share or a number of days: 1% for a week is 70
 * requests at 1,000 a day, which can't show a 3-point drop.
 */
const DEFAULT_STEPS = [
  "Run the eval suite on the current model, as the baseline",
  "Run the eval suite on the new model with today's prompt",
  "Adapt the prompt to the new model",
  "Run the eval suite again on the new model with the final prompt",
  "Compare cost per request, with the final prompt",
  "Compare latency p50/p95, with the final prompt",
  "Compare answers to golden inputs side by side, with the final prompt",
  "Canary: a small share of traffic, until enough answers are judged on both models in the same days. Little traffic? Replay saved requests through both models instead",
  "Roll to 100% with a feature-flag fallback",
  "Deprecate the old model in the registry",
];

/**
 * Stable module-level default, so the reference stays constant across renders
 * (no re-render loop in the page's prompt useMemo). The step ids are fixed,
 * not random: the server's HTML and the first client render must match, and
 * saved migrations already hold them. Added steps get a random id.
 */
export const defaultMigration: ModelMigration = {
  id: MIGRATION_ID,
  fromModel: "",
  toModel: "",
  evalDeltaPct: "",
  costDeltaPct: "",
  steps: DEFAULT_STEPS.map((text, i) => ({ id: `default-step-${i}`, text, done: false })),
};
