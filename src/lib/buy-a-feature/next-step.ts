/**
 * The next steps of the product games beside Buy-a-Feature (feature tree,
 * design the box, future look-back). lib/tools/next-steps.ts loads this
 * with Buy-a-Feature's rule and adds these steps after the game's own. A
 * stub while the games are built (the tools plan, phase 3): their builder
 * fills it, keeping this function and its arguments. Pure: no store, no
 * React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";

/** The product games' next steps, given the backlog's stories. None until the games are built. */
export function productGameSteps(
  games: Workspace["productGames"],
  stories: Workspace["stories"]
): NextStep[] {
  void games;
  void stories;
  return [];
}
