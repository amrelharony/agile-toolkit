/**
 * Team Assessments' checks (the tools plan's P3.1): which of the
 * assessment engine's instruments are this tool's, in the picker's order,
 * who answers each one and the ways it runs. Pure, no imports beyond
 * types: the page, Amr's verbs, the next steps and the reader share it.
 *
 * Three kinds of check (P3.1b added the last two):
 *   - the ten team checks (TEAM_CHECK_ORDER), answered by the team;
 *   - the stakeholders' Zombie Scrum set (STAKEHOLDER_CHECK), answered by
 *     stakeholders and reached from the Zombie Scrum card's "Who answers",
 *     never a card of its own;
 *   - Levels of conflict (CONFLICT_CHECK), answered by one person alone,
 *     about a situation: its rounds are that person's own views.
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
 * team stage, culture, Scrum, fluency, AI: the checks the team answers.
 * With Levels of conflict after them they are the tool's listed checks
 * (PICKER_CHECKS, test/assessments/team-instruments).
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

/** The stakeholders' set of the Zombie Scrum check (P3.1b): reached from its "Who answers". */
export const STAKEHOLDER_CHECK = "zombie-scrum-outside" as const;

/** Levels of conflict (P3.1b): answered by one person alone, never in a room. */
export const CONFLICT_CHECK = "conflict-level" as const;

/** The team check whose "Who answers" can switch to the stakeholders' set. */
export const ZOMBIE_CHECK = "zombie-scrum" as const;

/**
 * The picker's cards, in order: the team checks by family, then the coach's
 * own check. Exactly the tool's listed checks (test/assessments/team-instruments).
 */
export const PICKER_CHECKS = [...TEAM_CHECK_ORDER, CONFLICT_CHECK] as const;

/** Every check the tool has (the stakeholders' set is unlisted: no card of its own). */
export const TEAM_ASSESSMENT_CHECKS = [
  ...TEAM_CHECK_ORDER,
  STAKEHOLDER_CHECK,
  CONFLICT_CHECK,
] as const;

/** One of the tool's checks: a team check, the stakeholders' set or Levels of conflict. */
export type TeamCheckId = (typeof TEAM_ASSESSMENT_CHECKS)[number];

/** Whether `id` is one of the tool's checks (team, stakeholders' or the conflict check). */
export function isTeamCheck(id: unknown): id is TeamCheckId {
  return typeof id === "string" && (TEAM_ASSESSMENT_CHECKS as readonly string[]).includes(id);
}

/** Whether `id` is one of the picker's cards. */
export function isPickerCheck(id: unknown): id is (typeof PICKER_CHECKS)[number] {
  return typeof id === "string" && (PICKER_CHECKS as readonly string[]).includes(id);
}

/**
 * Who answers a check: stakeholders for the stakeholders' set, one person
 * for Levels of conflict, the team for the rest.
 */
export function checkAudience(id: string): AssessmentAudience {
  if (id === STAKEHOLDER_CHECK) return "stakeholders";
  if (id === CONFLICT_CHECK) return "self";
  return "team";
}

/** Beside a send an example round can't make (the summary panel's words for its focus lines). */
export const EXAMPLE_ROUND_NOT_SENT = "Example rounds can't be sent.";

/** The checks whose rounds may carry a `pairId`: the Zombie Scrum pair (team and stakeholders). */
export const PAIRED_CHECKS: ReadonlySet<string> = new Set(["zombie-scrum", "zombie-scrum-outside"]);

/** The ways a team check runs: a live room (with count entry) and one phone passed round. */
export const TEAM_CHECK_WAYS = ["room", "device"] as const;

/** The ways a check runs: Levels of conflict only alone ("self"), the rest as TEAM_CHECK_WAYS. */
export function checkWays(id: string): readonly ("room" | "device" | "self")[] {
  return id === CONFLICT_CHECK ? ["self"] : TEAM_CHECK_WAYS;
}
