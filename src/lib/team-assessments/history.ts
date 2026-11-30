/**
 * Team Assessments' history names as its P3.1b parts log them: the
 * catalog's (`TEAM_ASSESSMENTS_ACTIONS` in lib/history/event-actions) and
 * the two P3.1b adds, which reach that hot catalog as a landing follow-up:
 *   - ROUND_PAIRED: a team round and a stakeholders' round paired.
 *     Payload: roundId and partnerId.
 *   - CONFLICT_VIEW_SAVED: a coach's own view of a conflict saved (not a
 *     milestone, so one person's view earns nothing). Payload: roundId.
 * Until the catalog holds them they are spelt here with its values-to-be;
 * once it does, the spread gives the catalog's own
 * (test/team-assessments/history.test.ts checks the two agree).
 */

import { TEAM_ASSESSMENTS_ACTIONS as CATALOG } from "@/lib/history/event-actions";

export const TEAM_ASSESSMENTS_ACTIONS = {
  ROUND_PAIRED: "round_paired",
  CONFLICT_VIEW_SAVED: "conflict_view_saved",
  ...CATALOG,
} as const;
