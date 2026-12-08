/**
 * Team Types's data-aware next steps, in order:
 *   1. a team's latest load check reads "Too much" and nothing from it has
 *      gone on yet (no send from the round or its focus lines): talk about
 *      that team's load, opening the round;
 *   2. an active collaboration or facilitation has no end day, or is past
 *      it: agree when the two teams stop working this closely;
 *   3. two real teams or more and no load check in 90 days: check them.
 *
 * Loaded lazily by lib/tools/next-steps.ts (`lazyRule`), so it may import
 * the load check's instrument itself. Pure: no store, no React, no "use
 * client" module. Example rows never count.
 */

import { instrument as TEAM_LOAD } from "@/lib/assessments/instruments/team-load";
import type { Workspace } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import type { NextStep } from "@/lib/tools/next-steps";
import {
  LOAD_STALE_DAYS,
  dayText,
  daysBefore,
  loadReading,
  loadRounds,
  overdueKind,
  readTeamMap,
  scoreText,
} from "./model";

/** What the rule reads from the workspace. */
export interface TeamTopologyStepsInput {
  teams: Workspace["orgTeams"];
  links: Workspace["teamInteractions"];
  rounds: Workspace["assessmentRounds"];
}

const HREF = "/team-topologies";

/** Its next steps, given today (YYYY-MM-DD). */
export function teamTopologySteps(s: TeamTopologyStepsInput, today: string): NextStep[] {
  const map = readTeamMap(s.teams, s.links);
  const teams = map.teams.filter((t) => !isExampleId(t.id));
  const ids = new Set(teams.map((t) => t.id));
  const nameOf = (id: string) => teams.find((t) => t.id === id)?.name ?? "";
  const rounds = loadRounds(s.rounds).filter(
    (r) => !isExampleId(r.id) && r.subject !== undefined && ids.has(r.subject)
  );
  const steps: NextStep[] = [];

  // 1. Load too high, and nothing sent on from it yet.
  for (const team of teams) {
    const own = rounds.filter((r) => r.subject === team.id);
    const latest = own[own.length - 1];
    if (!latest) continue;
    const read = loadReading(TEAM_LOAD, latest);
    if (!read.tooMuch) continue;
    const sent =
      (latest.sentTo?.length ?? 0) > 0 ||
      (latest.summary?.focus ?? []).some((f) => (f.sentTo?.length ?? 0) > 0);
    if (sent) continue;
    const top = read.heaviest.slice(0, 2).map((d) => `${d.label} (${scoreText(d.score)})`);
    steps.push({
      id: "team-topologies-load",
      label: `Talk about ${team.name}'s load`,
      detail: `Its latest load check reads ${read.band?.label ?? "Too much"}. Heaviest: ${top.join(" and ")}.`,
      href: `${HREF}?round=${encodeURIComponent(latest.id)}`,
    });
    break;
  }

  // 2. A collaboration or facilitation with no end day, or past it.
  const due = map.links.find(
    (l) => !isExampleId(l.id) && ids.has(l.from) && ids.has(l.to) && overdueKind(l, today)
  );
  if (due) {
    const kind = overdueKind(due, today);
    steps.push({
      id: "team-topologies-end-day",
      label: `Agree when ${nameOf(due.from)} and ${nameOf(due.to)} stop working this closely`,
      detail:
        kind === "past" && due.until
          ? `It was meant to end on ${dayText(due.until)}.`
          : "It has no end day yet.",
      href: HREF,
    });
  }

  // 3. No load check in 90 days, once there are two real teams.
  if (teams.length >= 2 && today) {
    const since = daysBefore(today, LOAD_STALE_DAYS);
    if (!rounds.some((r) => r.date >= since)) {
      steps.push({
        id: "team-topologies-check",
        label: "Check your teams' load",
        detail:
          rounds.length === 0
            ? `${teams.length} teams are on the map, and none has had a load check.`
            : "No team's load has been checked in the last 90 days.",
        href: HREF,
      });
    }
  }
  return steps;
}
