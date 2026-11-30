/**
 * Know Each Other's data-aware next steps.
 *
 * A stub while the tool is built (the tools plan, phase 3): its builder
 * fills it, keeping this function and its arguments (lib/tools/next-steps.ts
 * calls it through a lazy rule). Pure: no store, no React, no "use client"
 * module. Example rows never count.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";

/** What the rule reads from the workspace. */
export interface KnowEachOtherStepsInput {
  profiles: Workspace["knowProfiles"];
  members: Workspace["teamMembers"];
}

/** Its next steps. None until the tool is built. */
export function knowEachOtherNextSteps(s: KnowEachOtherStepsInput): NextStep[] {
  void s;
  return [];
}
