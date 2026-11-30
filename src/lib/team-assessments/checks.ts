/**
 * Team Assessments' checks (the tools plan's P3.1): which of the
 * assessment engine's instruments are this tool's, in the picker's order,
 * who answers each one and the ways it runs. Pure, no imports beyond
 * types: the page, Amr's verbs, the next steps and the reader share it.
 *
 * The checks themselves are instrument files under
 * `lib/assessments/instruments/`, reached only through the catalog
 * (`loadInstrument`); nothing here loads one.
 */

import type { AssessmentAudience } from "@/lib/stores/workspace-types";

/** The tool's id, as a hand-off's `sourceRef.tool` names it. */
export const TEAM_ASSESSMENTS_TOOL = "team-assessments" as const;

/**
 * The team checks in the picker's order, by family: team effectiveness,
 * team stage, culture, Scrum, fluency, AI. Every listed Team Assessments
 * instrument in the catalog is here (test/assessments/team-instruments).
 */
export const TEAM_CHECK_ORDER = [
  "five-layers",
  "team-dynamics",
  "team-conditions",
  "team-stage",
  "team-journey",
  "westrum",
  "zombie-scrum",
  "manifesto",
  "fluency-zones",
  "ai-capabilities",
] as const;

export type TeamCheckId = (typeof TEAM_CHECK_ORDER)[number];

/** Whether `id` is one of the tool's checks. */
export function isTeamCheck(id: unknown): id is TeamCheckId {
  return typeof id === "string" && (TEAM_CHECK_ORDER as readonly string[]).includes(id);
}

/** Who answers a check: the team, for every check here. */
export function checkAudience(id: string): AssessmentAudience {
  void id;
  return "team";
}

/** Beside a send an example round can't make (the summary panel's words for its focus lines). */
export const EXAMPLE_ROUND_NOT_SENT = "Example rounds can't be sent.";

/** The checks whose rounds may carry a `pairId`: the Zombie Scrum pair (team and stakeholders). */
export const PAIRED_CHECKS: ReadonlySet<string> = new Set(["zombie-scrum", "zombie-scrum-outside"]);

/** The ways a team check runs: a live room (with count entry) and one phone passed round. */
export const TEAM_CHECK_WAYS = ["room", "device"] as const;
