/**
 * Who moves between teams, and which reteaming pattern that looks like.
 * A leaf module (a type import only), so the Team Structure Game reads it without
 * loading Reteaming's model and its templates. Team Types, Reteaming, the
 * Team Structure Game and multi-team Refinement meet here and in
 * lib/org/{teams,team-names}.ts.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * and frozen. Its exports and their shapes never change.
 */

import type { ReteamingPattern } from "@/lib/stores/workspace-types";

/** Where each person is: a person key (an id or a name) to a team name, or null for no team. */
export type Placement = ReadonlyMap<string, string | null>;

/** One person changing team: from a team name or none, to a team name or none. */
export interface TeamMove {
  person: string;
  from: string | null;
  to: string | null;
}

const teamKey = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

/**
 * Everyone whose team differs between the two placements (team names
 * compared ignoring case and spacing at the ends): people in `before` first,
 * in its order, then people only in `after`. Someone missing from a
 * placement has no team there.
 */
export function movesBetween(before: Placement, after: Placement): TeamMove[] {
  const moves: TeamMove[] = [];
  const seen = new Set<string>();
  const add = (person: string) => {
    if (seen.has(person)) return;
    seen.add(person);
    const from = before.get(person) ?? null;
    const to = after.get(person) ?? null;
    if (teamKey(from) !== teamKey(to)) moves.push({ person, from, to });
  };
  Array.from(before.keys()).forEach(add);
  Array.from(after.keys()).forEach(add);
  return moves;
}

/** Each team's people in a placement, by team key, with the team's spelling. */
function teamsOf(p: Placement): Map<string, { name: string; people: Set<string> }> {
  const out = new Map<string, { name: string; people: Set<string> }>();
  p.forEach((team, person) => {
    const k = teamKey(team);
    if (!k || team === null) return;
    const entry = out.get(k) ?? { name: team.trim(), people: new Set<string>() };
    entry.people.add(person);
    out.set(k, entry);
  });
  return out;
}

/** The largest group that forms a new team and counts as isolation. */
const ISOLATION_MAX = 4;

/**
 * The reteaming pattern a change looks like, or null when nobody moves:
 * - one person moves: one-by-one;
 * - two or more teams end up wholly in one team: merge;
 * - one team's people end up in two or more teams, each made only of them:
 *   grow-and-split;
 * - a group of 4 or fewer forms a team that wasn't there before: isolation;
 * - people move between teams that were already there: switch;
 * - otherwise (people only join or leave): one-by-one.
 */
export function suggestPattern(before: Placement, after: Placement): ReteamingPattern | null {
  const moves = movesBetween(before, after);
  if (moves.length === 0) return null;
  if (moves.length === 1) return "one-by-one";

  const was = teamsOf(before);
  const now = teamsOf(after);
  const teamAfter = (person: string) => teamKey(after.get(person) ?? null);

  const oldTeams = Array.from(was.values());
  const newTeams = Array.from(now.entries());

  for (const [k, team] of newTeams) {
    const absorbed = oldTeams.filter(
      (old) => old.people.size > 0 && Array.from(old.people).every((p) => teamAfter(p) === k)
    );
    if (absorbed.length >= 2 && team.people.size > 0) return "merge";
  }

  for (const old of oldTeams) {
    const landed = new Set(
      Array.from(old.people)
        .map(teamAfter)
        .filter((k) => k !== "")
    );
    if (landed.size < 2) continue;
    const onlyTheirs = Array.from(landed).every((k) =>
      Array.from(now.get(k)?.people ?? []).every((p) => old.people.has(p))
    );
    if (onlyTheirs) return "grow-and-split";
  }

  for (const [k, team] of newTeams) {
    if (!was.has(k) && team.people.size > 0 && team.people.size <= ISOLATION_MAX) {
      return "isolation";
    }
  }

  const between = moves.some(
    (m) => m.from !== null && m.to !== null && was.has(teamKey(m.from)) && was.has(teamKey(m.to))
  );
  return between ? "switch" : "one-by-one";
}
