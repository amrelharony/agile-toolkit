/**
 * Scrum Master Growth's data-aware next steps.
 *
 * A stub while the tool is built (the tools plan, phase 3): its builder
 * fills it, keeping this function and its arguments (lib/tools/next-steps.ts
 * calls it through a lazy rule). Pure: no store, no React, no "use client"
 * module. Example rows never count.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";

/** What the rule reads from the workspace. */
export interface SmGrowthStepsInput {
  rounds: Workspace["assessmentRounds"];
  audits: Workspace["smAudits"];
  steps: Workspace["smGrowthSteps"];
  boards: Workspace["retroBoards"];
}

/** Its next steps, given today (YYYY-MM-DD). None until the tool is built. */
export function smGrowthNextSteps(s: SmGrowthStepsInput, today: string): NextStep[] {
  void s;
  void today;
  return [];
}
