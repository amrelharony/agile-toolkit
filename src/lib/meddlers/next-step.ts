/**
 * The Team Structure Game's data-aware next steps (lib/tools/next-steps.ts
 * calls `meddlersSteps` through a lazy rule). Example games never count. In
 * order:
 *   1. plan the move: a structure other than how it is today is chosen,
 *      but no reteaming made from it is still there;
 *   2. rate: two or more structures and at least one challenge, but no
 *      ratings yet.
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { readMeddlersGames, structureOf } from "./model";

/** What the rule reads from the workspace. */
export interface MeddlersStepsInput {
  games: Workspace["meddlersGames"];
  reteamings: Workspace["reteamings"];
}

const href = (id: string) => `/meddlers?game=${encodeURIComponent(id)}`;

/** Its next steps. */
export function meddlersSteps(s: MeddlersStepsInput): NextStep[] {
  const games = readMeddlersGames(s.games).filter((g) => !isExampleId(g.id));
  if (games.length === 0) return [];
  const reteamingIds = new Set(
    (Array.isArray(s.reteamings) ? s.reteamings : []).flatMap((r) =>
      r && typeof r.id === "string" ? [r.id] : []
    )
  );
  const steps: NextStep[] = [];

  // 1. A structure chosen, and no plan made from it (or the plan was deleted).
  // Choosing how it is today moves nobody, so there's nothing to plan.
  const toPlan = games.find((g) => {
    const chosen = structureOf(g, g.chosenId);
    return chosen && !chosen.today && !(g.reteamingId && reteamingIds.has(g.reteamingId));
  });
  if (toPlan) {
    const chosen = structureOf(toPlan, toPlan.chosenId)!;
    steps.push({
      id: "meddlers-plan-move",
      label: `Plan the move to ${chosen.name}`,
      detail: `“${toPlan.title}” chose a structure, and there's no reteaming for it yet.`,
      href: href(toPlan.id),
    });
  }

  // 2. Structures and challenges, and nothing rated.
  const toRate = games.find(
    (g) => g.structures.length >= 2 && g.challenges.length >= 1 && g.ratings.length === 0
  );
  if (toRate) {
    steps.push({
      id: "meddlers-rate",
      label: "Rate the structures against the challenges",
      detail: `“${toRate.title}” has its structures and challenges, and nothing rated yet.`,
      href: href(toRate.id),
    });
  }
  return steps;
}
