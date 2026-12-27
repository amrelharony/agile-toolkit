/**
 * The migration Model Migration shows before anything is saved: no models yet
 * and the ten starter steps. The page and Amr's verbs both start from it, so
 * a first write from either one keeps the steps on the page.
 */

import type { ModelMigration } from "@/lib/stores/workspace-types";

/** The one migration's id, the same on the page, in the verbs and in sync. */
export const MIGRATION_ID = "modelMigration:current";

const DEFAULT_STEPS = [
  "Run baseline eval suite on current model",
  "Run eval suite on candidate model",
  "Compare cost-per-request",
  "Compare latency p50/p95",
  "Behaviour-diff golden inputs (sample 50)",
  "Update prompt for new model conventions",
  "Canary roll to 1% traffic",
  "Monitor 7 days for regressions",
  "Roll to 100% with feature flag fallback",
  "Deprecate old model in registry",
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
