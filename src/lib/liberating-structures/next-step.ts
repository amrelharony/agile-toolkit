/**
 * Liberating Structures & Workshops' next steps that need its catalog or its
 * workshop runs. lib/tools/next-steps.ts loads this with the tool's rule, so
 * the catalog stays out of the table every tool page fetches: the rule's own
 * steps take lsStructure from here, then add workshopRunSteps. The run steps
 * are a stub while workshop runs are built (the tools plan, phase 3): their
 * builder fills them, keeping this function, its arguments and the
 * lsStructure re-export. Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";

export { lsStructure } from "./catalog";

/** The next steps of the team's workshop runs, given today (YYYY-MM-DD). None until runs are built. */
export function workshopRunSteps(runs: Workspace["workshopRuns"], today: string): NextStep[] {
  void runs;
  void today;
  return [];
}
