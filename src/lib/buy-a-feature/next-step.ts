/**
 * The next steps of the product games beside Buy-a-Feature (feature tree,
 * design the box, future look-back). lib/tools/next-steps.ts loads this
 * with Buy-a-Feature's rule and adds these steps after the game's own.
 * Pure: no store, no React, no "use client" module.
 *
 * - The newest feature tree whose Near leaves aren't in the backlog (a link
 *   to a story that still exists) asks to add them.
 * - The newest look-back with themes never sent to the Hypothesis Tracker
 *   asks to test them. The tracker isn't in the rule's slice, so a theme
 *   whose hypothesis was deleted since isn't asked about again (the page
 *   and Amr's list read the live link).
 *
 * Example games are left out.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import { plural, readProductGames, themeLinks, unsentLeaves } from "./product-games";

const gameHref = (id: string) => `/buy-a-feature?game=${encodeURIComponent(id)}`;

const quoted = (title: string) => {
  const t = title.replace(/\s+/g, " ").trim();
  return `“${t.length > 40 ? `${t.slice(0, 39).trimEnd()}…` : t}”`;
};

/** The product games' next steps, given the backlog's stories. */
export function productGameSteps(
  games: Workspace["productGames"],
  stories: Workspace["stories"]
): NextStep[] {
  const real = readProductGames(games).filter((g) => !isExampleId(g.id));
  if (real.length === 0) return [];
  const steps: NextStep[] = [];
  const storyIds = new Set((stories ?? []).map((s) => s.id));

  for (const g of real) {
    if (g.kind !== "tree") continue;
    const n = unsentLeaves(g, "near", "backlog-story", storyIds).length;
    if (n === 0) continue;
    steps.push({
      id: "buy-a-feature-tree-near",
      label: `Add the tree's ${plural(n, "near idea")} to the backlog`,
      detail: `${quoted(g.title)} has ${plural(n, "idea")} on Near that ${n === 1 ? "isn't" : "aren't"} in the backlog. “Add ${plural(n, "near idea")} to the backlog” under the tree makes ${n === 1 ? "it a story" : "each one a story"}.`,
      href: gameHref(g.id),
    });
    break;
  }

  for (const g of real) {
    if (g.kind !== "future") continue;
    const n = (g.themes ?? []).filter(
      (t) => !(themeLinks(t) ?? []).some((l) => l.route === "hypothesis")
    ).length;
    if (n === 0) continue;
    steps.push({
      id: "buy-a-feature-look-back-themes",
      label: "Test the look-back's themes in the Hypothesis Tracker",
      detail: `${plural(n, "theme")} from ${quoted(g.title)} ${n === 1 ? "isn't" : "aren't"} a hypothesis yet. Use Send to… on a theme to test it.`,
      href: gameHref(g.id),
    });
    break;
  }

  return steps;
}
