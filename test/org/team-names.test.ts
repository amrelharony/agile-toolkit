/**
 * lib/org/team-names.ts — the team names the workspace knows, for the team
 * chips of Team Types, Reteaming, the overall retro and multi-team
 * Refinement (a contract module, frozen after the base; the Dependency Map's
 * uniqueTeams lives in a "use client" file the server can't import).
 */

import { describe, expect, it } from "vitest";
import { KNOWN_TEAM_NAMES_MAX, knownTeamNames, teamProfile } from "@/lib/org/team-names";
import type { DependencyMap, OrgTeam, SosEntry } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { ORG_TEAM, OTHER_ORG_TEAM } from "../stores/phase44-fixtures";

const sos = (id: string, team: string, blockedBy?: string): SosEntry => ({
  id,
  meetingDate: "2026-11-20",
  team,
  kind: "blocker",
  text: "Waiting",
  ...(blockedBy ? { blockedBy } : {}),
  status: "open",
  loggedAt: "2026-11-20T09:00:00.000Z",
});

const map = (teams: string[], id = "dependencyMap:current"): DependencyMap => ({
  id,
  nodes: teams.map((team, i) => ({ id: `n${i}`, label: `Node ${i}`, team })),
  edges: [],
});

describe("knownTeamNames", () => {
  it("merges the map, Scrum of Scrums, the Dependency Map and the workspace's own team, in that order", () => {
    expect(
      knownTeamNames({
        orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
        sosEntries: [sos("s1", "Search", "Billing")],
        dependencyMaps: [map(["Ledger", "  "])],
        teamName: "Mobile",
      })
    ).toEqual(["Payments", "Platform", "Search", "Billing", "Ledger", "Mobile"]);
  });

  it("keeps each name once, ignoring case and spacing, the first spelling winning", () => {
    expect(
      knownTeamNames({
        orgTeams: [ORG_TEAM],
        sosEntries: [sos("s1", " payments "), sos("s2", "Search"), sos("s3", "SEARCH")],
        teamName: "search",
      })
    ).toEqual(["Payments", "Search"]);
  });

  it("leaves example rows out", () => {
    const example = { ...ORG_TEAM, id: exampleId("orgteam") } as OrgTeam;
    expect(
      knownTeamNames({
        orgTeams: [example],
        sosEntries: [sos(exampleId("sos"), "Search")],
        dependencyMaps: [map(["Ledger"], exampleId("map"))],
      })
    ).toEqual([]);
  });

  it("returns at most 40 names", () => {
    const teams = Array.from({ length: KNOWN_TEAM_NAMES_MAX + 5 }, (_, i) => `Team ${i}`);
    expect(KNOWN_TEAM_NAMES_MAX).toBe(40);
    expect(knownTeamNames({ dependencyMaps: [map(teams)] })).toHaveLength(40);
    expect(knownTeamNames({})).toEqual([]);
  });
});

describe("teamProfile", () => {
  it("gives the purpose and areas of the team with that name, ignoring case", () => {
    expect(teamProfile("payments", [OTHER_ORG_TEAM, ORG_TEAM])).toEqual({
      purpose: "Card payments for small shops.",
      areas: ["Checkout"],
    });
    expect(teamProfile("Platform", [OTHER_ORG_TEAM])).toEqual({ areas: [] });
  });

  it("is null for a team that isn't on the map", () => {
    expect(teamProfile("Search", [ORG_TEAM])).toBeNull();
    expect(teamProfile("", [ORG_TEAM])).toBeNull();
  });
});
