/**
 * What Amr may see of a coach's own conflict view (Levels of conflict, the
 * tools plan's P3.1b) through a verb that reads the assessment engine's
 * rows as they are stored. The page tells the coach, in
 * CONFLICT_CHECK_NOTE: "If you ask Amr about your checks, he sees only each
 * one's date and level."
 *
 * Team Assessments' own verbs give a view as {id, example, date, level}
 * (`list_state`, `set_round`). The engine's round CRUD
 * (`workspace.assessment_round.*`), which every assessment tool's page
 * offers Amr and MCP serves to any client, reads the same collection: it
 * may list a view only as `crudRoundOf` cuts it (its id, kind and day; it
 * can't work out the level, which needs the instrument), and its update
 * refuses one with PRIVATE_VIEW_REFUSAL. Deleting one stays open, as
 * `remove_round` allows.
 *
 * Pure and light (types and checks.ts only), so the CRUD's module can
 * import it without loading an instrument or a client module.
 */

import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { CONFLICT_CHECK, TEAM_ASSESSMENTS_TOOL } from "./checks";

/**
 * Whether a stored row is a coach's own conflict view: a Team Assessments
 * row of Levels of conflict, or any of its rows answered alone. It reads
 * rows as stored, before the tool's reader, so a malformed one (which the
 * reader drops) stays private too.
 */
export function isPrivateView(
  r: Partial<Pick<AssessmentRound, "toolId" | "instrumentId" | "audience">>
): boolean {
  return (
    r.toolId === TEAM_ASSESSMENTS_TOOL &&
    (r.instrumentId === CONFLICT_CHECK || r.audience === "self")
  );
}

/** What the round CRUD lists of a conflict view: which row it is and its day, nothing the coach wrote or answered. */
export type PrivateViewListed = Pick<
  AssessmentRound,
  "id" | "toolId" | "instrumentId" | "audience" | "date"
>;

/** A stored round as the round CRUD lists it: a conflict view cut to `PrivateViewListed`, any other row as it is. */
export function crudRoundOf<T extends AssessmentRound>(r: T): T | PrivateViewListed {
  if (!isPrivateView(r)) return r;
  return {
    id: r.id,
    toolId: r.toolId,
    instrumentId: r.instrumentId,
    audience: r.audience,
    date: r.date,
  };
}

/** Why the round CRUD's update refuses a conflict view. */
export const PRIVATE_VIEW_REFUSAL =
  "That is a coach's own view from Levels of conflict: change it with tool.team_assessments.set_round, or on the Team Assessments page.";
