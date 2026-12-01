/**
 * Team Types' test rows: teams, links and load checks built in a line each.
 * A load check's counts put every person on one answer per statement, so a
 * dimension's score is that answer (1 Rarely … 5 Almost always).
 */

import type { AssessmentRound, OrgTeam, TeamInteraction } from "@/lib/stores/workspace-types";

export const AT = "2026-11-20T10:00:00.000Z";

export function team(id: string, name: string, o: Partial<OrgTeam> = {}): OrgTeam {
  return { id, name, createdAt: AT, updatedAt: AT, ...o };
}

export function link(
  id: string,
  from: string,
  to: string,
  o: Partial<TeamInteraction> = {}
): TeamInteraction {
  return {
    id,
    from,
    to,
    mode: "x-as-a-service",
    status: "active",
    createdAt: AT,
    updatedAt: AT,
    ...o,
  };
}

/** The load check's statements by dimension. */
export const LOAD_ITEMS: Record<string, readonly string[]> = {
  scope: ["areas", "learning"],
  waiting: ["experts", "waiting"],
  focus: ["switching", "interruptions"],
  friction: ["toil", "incidents"],
};

/** Counts with every one of `people` on `answer` (1–5) for each dimension's statements. */
export function loadCounts(
  answers: Partial<Record<"scope" | "waiting" | "focus" | "friction", number>>,
  people = 5
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [dim, answer] of Object.entries(answers)) {
    for (const item of LOAD_ITEMS[dim]) {
      const row = [0, 0, 0, 0, 0];
      row[(answer as number) - 1] = people;
      out[item] = row;
    }
  }
  return out;
}

/** A load check of `teamId`, every dimension at `answer` unless `answers` says otherwise. */
export function loadRound(
  id: string,
  teamId: string,
  o: {
    date?: string;
    answer?: number;
    answers?: Partial<Record<"scope" | "waiting" | "focus" | "friction", number>>;
    people?: number;
    round?: Partial<AssessmentRound>;
  } = {}
): AssessmentRound {
  const a = o.answer ?? 2;
  const people = o.people ?? 5;
  const answers = { scope: a, waiting: a, focus: a, friction: a, ...o.answers };
  return {
    id,
    toolId: "team-topologies",
    instrumentId: "team-load",
    version: 1,
    name: "Load check",
    date: o.date ?? "2026-11-20",
    audience: "team",
    subject: teamId,
    source: "count",
    responses: people,
    minN: 3,
    counts: loadCounts(answers, people),
    createdAt: AT,
    updatedAt: AT,
    ...o.round,
  };
}
