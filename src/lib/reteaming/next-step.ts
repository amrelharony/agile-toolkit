/**
 * Reteaming's data-aware next steps (lib/tools/next-steps.ts calls
 * `reteamingSteps` through a lazy rule). Example changes and example teams
 * on the map never count. In order:
 *   1. getting close: a planned change within 7 days with "Before" lines
 *      still open;
 *   2. the map out of date: a done change where someone moves, not
 *      applied to the team map, while the map has teams;
 *   3. check-in due: a done change whose check-in day has come, and one of
 *      its teams on the map has had no load check (Team Types) since the
 *      change.
 *
 * Pure: no store, no React, no "use client" module.
 */

import { TEAM_LOAD_INSTRUMENT_ID, readOrgTeams, teamByName } from "@/lib/org/teams";
import type { AssessmentRound, Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import {
  CLOSE_DAYS,
  addDays,
  checkInDue,
  mapHasExample,
  movesOf,
  readReteamings,
  realTeams,
} from "./model";

/** What the rule reads from the workspace. */
export interface ReteamingStepsInput {
  reteamings: Workspace["reteamings"];
  teams: Workspace["orgTeams"];
  rounds: Workspace["assessmentRounds"];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const href = (id: string) => `/reteaming?reteaming=${encodeURIComponent(id)}`;

/** Whether Team Types has a load check of this team on or after `since`. */
function loadCheckedSince(
  rounds: readonly AssessmentRound[] | undefined,
  teamId: string,
  since: string
): boolean {
  return (Array.isArray(rounds) ? rounds : []).some(
    (round) =>
      round &&
      round.toolId === "team-topologies" &&
      round.instrumentId === TEAM_LOAD_INSTRUMENT_ID &&
      round.subject === teamId &&
      typeof round.date === "string" &&
      round.date >= since
  );
}

/** Its next steps, given today (YYYY-MM-DD). */
export function reteamingSteps(s: ReteamingStepsInput, today: string): NextStep[] {
  const changes = readReteamings(s.reteamings).filter((r) => !isExampleId(r.id));
  if (changes.length === 0) return [];
  const map = realTeams(readOrgTeams(s.teams));
  const steps: NextStep[] = [];

  // 1. A planned change in the next week, with "Before" lines still open.
  const close = changes.find(
    (r) =>
      r.status === "planned" &&
      r.date &&
      today &&
      r.date >= today &&
      r.date <= addDays(today, CLOSE_DAYS) &&
      r.checklist.some((c) => c.when === "before" && !c.done)
  );
  if (close) {
    const left = close.checklist.filter((c) => c.when === "before" && !c.done).length;
    steps.push({
      id: "reteaming-get-ready",
      label: `Get ready for “${close.title}”: ${plural(left, "thing")} left`,
      detail: "It's planned within a week, and some of its Before lines are still open.",
      href: href(close.id),
    });
  }

  // 2. Done, but the team map still shows the teams as they were. A change
  // where nobody moves has nothing to apply, and nothing is applied while
  // Team Types' example is on the map (the page's Apply is off for both).
  if (map.length > 0 && !mapHasExample(s.teams)) {
    const stale = changes.find((r) => r.status === "done" && !r.appliedAt && movesOf(r).length > 0);
    if (stale) {
      steps.push({
        id: "reteaming-update-map",
        label: `Update the team map after “${stale.title}”`,
        detail: "The change is done, so Team Types can show who is in which team now.",
        href: href(stale.id),
      });
    }
  }

  // 3. Check-in day: a team of the change on the map has no load check since.
  for (const r of changes) {
    if (!checkInDue(r, today) || !r.date) continue;
    const since = r.date;
    const team = r.teams
      .map((name) => teamByName(map, name))
      .find((t) => t && !loadCheckedSince(s.rounds, t.id, since));
    if (team) {
      steps.push({
        id: "reteaming-check-load",
        label: `Check ${team.name}'s load after the change`,
        detail: `“${r.title}” is due a check-in. A load check in Team Types shows how the team is settling.`,
        href: `/team-topologies?team=${encodeURIComponent(team.id)}`,
      });
      break;
    }
  }

  return steps;
}
