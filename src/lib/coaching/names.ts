/**
 * Coaching Studio's name swap: a thin caller of the shared one
 * (lib/conversation/names). Before a talk or a practice goes to the AI, the
 * team list's real people (never an example member) are swapped out,
 * matched as the team list spells them, whole words only, each full name
 * and each of its words ("Priya Sharma", "Priya" and "Sharma"). Each
 * distinct spelling gets its own stand-in, in order of first appearance,
 * and keeps it for the whole talk: "Priya Sharma" is "Teammate A" wherever
 * it appears, and a later "Priya" alone is "Teammate B" ("a teammate" past
 * Z). A team member called Will leaves "I will ask the PO" alone. The map
 * comes back so the page can put the real names back in what it shows and
 * keeps; it lives only as long as that one request.
 *
 * Emails and phone numbers are taken out after this (lib/coaching/ai-input),
 * and names not on the team list aren't caught: the AI lines say so.
 *
 * Pure and server-safe: no React, no store.
 */

import { NAME_LABELS, restoreNames, swapNames } from "@/lib/conversation/names";
import type { TeamMember } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";

/** The team list's real people as names to swap, as spelt (an example member is nobody's teammate). */
export function rosterCandidates(
  roster: readonly Pick<TeamMember, "id" | "name">[]
): { name: string; caseSensitive: true }[] {
  return roster
    .filter((m) => m && typeof m.name === "string" && m.name.trim() && !isExampleId(m.id))
    .map((m) => ({ name: m.name, caseSensitive: true as const }));
}

/**
 * `texts` with every real team member's name swapped for "Teammate A",
 * "Teammate B" and so on, in order of first appearance across `texts`, and
 * the map from each stand-in back to the words it replaced. Pass the texts
 * in a fixed order (the setup, then the turns, then the new line), so a
 * name keeps its stand-in through the whole talk.
 */
export function swapTeamNames(
  texts: readonly string[],
  roster: readonly Pick<TeamMember, "id" | "name">[]
): { texts: string[]; map: Record<string, string> } {
  return swapNames(texts, rosterCandidates(roster), { label: NAME_LABELS.teammate });
}

export { restoreNames };
