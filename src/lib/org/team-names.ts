/**
 * The team names the workspace already knows, for the chips of Team Types'
 * "Add teams from other tools", Reteaming, the overall retro and multi-team
 * Refinement, and a team's profile from the team map. Server code can't use
 * the Dependency Map's `uniqueTeams`: it lives in a "use client" file.
 *
 * A contract module of the tools plan's phase 3 base: pure, server-safe,
 * no React, zod or store import, and frozen. Its exports and their shapes
 * never change.
 */

import type { DependencyMap, OrgTeam, SosEntry } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";

/** At most this many names come back. */
export const KNOWN_TEAM_NAMES_MAX = 40;

/** Where team names come from. */
export interface TeamNameSources {
  orgTeams?: readonly OrgTeam[];
  sosEntries?: readonly SosEntry[];
  dependencyMaps?: readonly DependencyMap[];
  /** The workspace's own team name. */
  teamName?: string;
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * The team names the workspace knows, in this order: the team map's teams,
 * Scrum of Scrums' teams and who blocks them, the Dependency Map's node
 * teams, then the workspace's own team name. Each name once, ignoring case
 * and spacing at the ends (the first spelling wins); rows with an example id
 * are left out; at most KNOWN_TEAM_NAMES_MAX names.
 */
export function knownTeamNames(src: TeamNameSources): string[] {
  const out = new Map<string, string>();
  const add = (name: unknown) => {
    if (typeof name !== "string" || out.size >= KNOWN_TEAM_NAMES_MAX) return;
    const trimmed = name.trim();
    if (trimmed && !out.has(key(trimmed))) out.set(key(trimmed), trimmed);
  };
  for (const t of src.orgTeams ?? []) if (t && !isExampleId(t.id)) add(t.name);
  for (const e of src.sosEntries ?? []) {
    if (!e || isExampleId(e.id)) continue;
    add(e.team);
    add(e.blockedBy);
  }
  for (const map of src.dependencyMaps ?? []) {
    if (!map || isExampleId(map.id)) continue;
    for (const node of Array.isArray(map.nodes) ? map.nodes : []) {
      if (node && !isExampleId(node.id)) add(node.team);
    }
  }
  add(src.teamName);
  return Array.from(out.values());
}

/** What the team map says about the team with this name (ignoring case), or null when it isn't on the map. */
export function teamProfile(
  name: string,
  orgTeams: readonly OrgTeam[]
): { purpose?: string; areas: string[] } | null {
  const k = key(name);
  if (!k) return null;
  const team = orgTeams.find((t) => t && typeof t.name === "string" && key(t.name) === k);
  if (!team) return null;
  const purpose = typeof team.purpose === "string" ? team.purpose.trim() : "";
  return {
    ...(purpose ? { purpose } : {}),
    areas: (Array.isArray(team.areas) ? team.areas : [])
      .map((a) => (a && typeof a.name === "string" ? a.name.trim() : ""))
      .filter(Boolean),
  };
}
