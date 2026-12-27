/**
 * lib/org/teams.ts — the team map's readers and helpers (a contract module
 * Team Types, Reteaming, the Team Structure Game and multi-team Refinement
 * share, frozen after the base).
 */

import { describe, expect, it } from "vitest";
import {
  TEAM_LOAD_INSTRUMENT_ID,
  newOrgTeam,
  orgTeamProblems,
  readInteractions,
  readOrgTeams,
  teamByName,
  withPeopleMoved,
} from "@/lib/org/teams";
import { TEAM_TOPOLOGY_MAX, type OrgTeam } from "@/lib/stores/workspace-types";
import { AT, LATER, ORG_TEAM, OTHER_ORG_TEAM, TEAM_INTERACTION } from "../stores/phase44-fixtures";

const team = (over: Partial<OrgTeam> & { id: string; name: string }): OrgTeam => ({
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("readOrgTeams", () => {
  it("keeps full teams as they are", () => {
    expect(readOrgTeams([ORG_TEAM, OTHER_ORG_TEAM])).toEqual([ORG_TEAM, OTHER_ORG_TEAM]);
    expect(TEAM_LOAD_INSTRUMENT_ID).toBe("team-load");
  });

  it("drops rows with no id or no name, and repeated ids", () => {
    expect(readOrgTeams(undefined)).toEqual([]);
    expect(
      readOrgTeams([null, { id: "", name: "A" }, { id: "t1", name: " " }, ORG_TEAM, ORG_TEAM])
    ).toEqual([ORG_TEAM]);
  });

  it("drops unknown types, complexities and watch sources", () => {
    const [read] = readOrgTeams([
      {
        ...ORG_TEAM,
        type: "feature",
        areas: [{ id: "a1", name: "Checkout", complexity: "hard" }],
        watch: [{ id: "w1", text: "Look", addedAt: AT, from: "gut" }],
      },
    ]);
    expect(read).not.toHaveProperty("type");
    expect(read.areas).toEqual([{ id: "a1", name: "Checkout" }]);
    expect(read.watch).toEqual([]);
  });

  it("gives a repeated name a number, and keeps only the first ours", () => {
    const read = readOrgTeams([
      team({ id: "t1", name: "Payments", ours: true }),
      team({ id: "t2", name: "payments", ours: true }),
      team({ id: "t3", name: "Payments 2" }),
    ]);
    expect(read.map((t) => t.name)).toEqual(["Payments", "payments 2", "Payments 2 2"]);
    expect(read.map((t) => t.ours ?? false)).toEqual([true, false, false]);
  });

  it("caps the lists, and counts a member once whatever the case", () => {
    const members = [
      "Ana",
      "ana ",
      "Bo",
      ...Array.from({ length: TEAM_TOPOLOGY_MAX.members }, (_, i) => `P${i}`),
    ];
    const teams = Array.from({ length: TEAM_TOPOLOGY_MAX.teams + 2 }, (_, i) =>
      team({ id: `t${i}`, name: `Team ${i}` })
    );
    const [first] = readOrgTeams([{ ...teams[0], members, size: 120 }, ...teams.slice(1)]);
    expect(first.members).toHaveLength(TEAM_TOPOLOGY_MAX.members);
    expect(first.members!.slice(0, 3)).toEqual(["Ana", "Bo", "P0"]);
    expect(first).not.toHaveProperty("size");
    expect(readOrgTeams(teams)).toHaveLength(TEAM_TOPOLOGY_MAX.teams);
  });
});

describe("readInteractions", () => {
  const ids = [ORG_TEAM.id, OTHER_ORG_TEAM.id];

  it("keeps a full link between two teams on the map", () => {
    expect(readInteractions([TEAM_INTERACTION], ids)).toEqual([TEAM_INTERACTION]);
  });

  it("drops a link to a team that's gone, to itself, or with an unknown mode", () => {
    expect(
      readInteractions(
        [
          { ...TEAM_INTERACTION, id: "l1", to: "orgteam_gone" },
          { ...TEAM_INTERACTION, id: "l2", to: TEAM_INTERACTION.from },
          { ...TEAM_INTERACTION, id: "l3", mode: "pairing" },
          { ...TEAM_INTERACTION, id: "l4", from: 3 },
        ],
        ids
      )
    ).toEqual([]);
  });

  it("reads an unknown status as planned and keeps until only as a day", () => {
    const [read] = readInteractions(
      [{ ...TEAM_INTERACTION, status: "paused", until: "soon" }],
      ids
    );
    expect(read.status).toBe("planned");
    expect(read).not.toHaveProperty("until");
  });
});

describe("orgTeamProblems", () => {
  const payments = team({ id: "t1", name: "Payments", ours: true });

  it("has none for a good team", () => {
    expect(orgTeamProblems(team({ id: "t2", name: "Data" }), [payments])).toEqual([]);
    expect(orgTeamProblems(payments, [payments])).toEqual([]);
  });

  it("names a missing, long or taken name, and a second team of ours", () => {
    expect(orgTeamProblems(team({ id: "t2", name: " " }), [])).toEqual(["Give the team a name."]);
    expect(orgTeamProblems(team({ id: "t2", name: "x".repeat(61) }), [])).toEqual([
      "A team's name is 60 characters at most.",
    ]);
    expect(orgTeamProblems(team({ id: "t2", name: "payments", ours: true }), [payments])).toEqual([
      "Payments is already on the team map. Give this team another name.",
      "Payments is already marked as your team. Only one team can be.",
    ]);
  });

  it("names repeated members and areas, too many members and a bad size", () => {
    const problems = orgTeamProblems(
      team({
        id: "t2",
        name: "Data",
        members: [
          "Ana",
          "ana",
          ...Array.from({ length: TEAM_TOPOLOGY_MAX.members }, (_, i) => `P${i}`),
        ],
        areas: [
          { id: "a1", name: "Search" },
          { id: "a2", name: "search" },
        ],
        size: 0,
      }),
      []
    );
    expect(problems).toEqual([
      "A team lists 30 people at most.",
      "ana is in the team twice.",
      "The area search is listed twice.",
      "A team's size is a whole number from 1 to 99.",
    ]);
  });
});

describe("teamByName and newOrgTeam", () => {
  it("find a team ignoring case and spacing at the ends", () => {
    expect(teamByName([ORG_TEAM, OTHER_ORG_TEAM], ` ${ORG_TEAM.name.toUpperCase()} `)?.id).toBe(
      ORG_TEAM.id
    );
    expect(teamByName([ORG_TEAM], "Nobody")).toBeUndefined();
    expect(teamByName([ORG_TEAM], "")).toBeUndefined();
  });

  it("make a team with only a name, stamped", () => {
    expect(newOrgTeam("  Search  ", "orgteam_9", LATER)).toEqual({
      id: "orgteam_9",
      name: "Search",
      createdAt: LATER,
      updatedAt: LATER,
    });
  });
});

describe("withPeopleMoved", () => {
  const a = team({ id: "ta", name: "Alpha", members: ["Ana", "Bo", "Cy"], type: "platform" });
  const b = team({ id: "tb", name: "Beta", members: ["Di"] });
  const c = team({ id: "tc", name: "Gamma", members: ["Ed"] });
  let n = 0;
  const opts = { at: LATER, newId: () => `orgteam_new${++n}` };

  it("moves people between teams, and leaves the teams it didn't touch as they were", () => {
    const { teams, added } = withPeopleMoved(
      [a, b, c],
      [{ person: "bo", from: "alpha", to: "BETA" }],
      opts
    );
    expect(added).toEqual([]);
    expect(teams[0]).toEqual({ ...a, members: ["Ana", "Cy"], updatedAt: LATER });
    expect(teams[1]).toEqual({ ...b, members: ["Di", "bo"], updatedAt: LATER });
    expect(teams[2]).toBe(c);
  });

  it("adds a team the map doesn't have, without a type, with its people", () => {
    n = 0;
    const { teams, added } = withPeopleMoved(
      [a, b],
      [
        { person: "Ana", from: "Alpha", to: "Delta" },
        { person: "Cy", from: "Alpha", to: "delta" },
        { person: "Fay", from: null, to: "Beta" },
        { person: "Di", from: "Beta", to: null },
      ],
      opts
    );
    expect(added).toEqual([
      {
        id: "orgteam_new1",
        name: "Delta",
        members: ["Ana", "Cy"],
        createdAt: LATER,
        updatedAt: LATER,
      },
    ]);
    expect(teams.map((t) => [t.name, t.members])).toEqual([
      ["Alpha", ["Bo"]],
      ["Beta", ["Fay"]],
      ["Delta", ["Ana", "Cy"]],
    ]);
  });

  it("does nothing for a move to the same team or someone already there", () => {
    const { teams } = withPeopleMoved(
      [a, b],
      [
        { person: "Ana", from: "Alpha", to: "alpha" },
        { person: "Di", from: "Gamma", to: "Beta" },
      ],
      opts
    );
    expect(teams[0]).toBe(a);
    expect(teams[1]).toBe(b);
  });

  // Finding 209: one mover turned a team of 6 into a team of 1.
  it("changes only the size of a team counted by size, with no names listed", () => {
    const pay = team({ id: "tp", name: "Payments", size: 6 });
    const check = team({ id: "tk", name: "Checkout", size: 2, members: [] });
    const { teams, added } = withPeopleMoved(
      [pay, check, b],
      [
        { person: "Omar", from: "Checkout", to: "payments" },
        { person: "Di", from: "Beta", to: "Payments" },
      ],
      opts
    );
    expect(added).toEqual([]);
    expect(teams[0]).toEqual({ ...pay, size: 8, updatedAt: LATER });
    expect(teams[1]).toEqual({ ...check, size: 1, updatedAt: LATER });
    expect(teams[2]).toEqual({ ...b, members: [], updatedAt: LATER });
  });

  it("keeps a counted size savable, and takes it off once nobody is left", () => {
    const full = team({ id: "tf", name: "Full", size: 99 });
    const two = team({ id: "t2", name: "Two", size: 2 });
    const pair = [
      { person: "Omar", from: "Two", to: "Full" },
      { person: "Priya", from: "Two", to: "Full" },
    ];
    const { teams } = withPeopleMoved([full, two], pair, opts);
    expect(teams[0].size).toBe(99);
    expect(teams[1]).not.toHaveProperty("size");
    expect(teams.flatMap((t) => orgTeamProblems(t, teams))).toEqual([]);
    // One in and one out leaves the team as it was.
    const swap = [
      { person: "Omar", from: "Two", to: "Full" },
      { person: "Priya", from: "Full", to: "Two" },
    ];
    expect(withPeopleMoved([full, two], swap, opts).teams).toEqual([full, two]);
  });

  it("starts a list on a team with neither a size nor names", () => {
    const bare = team({ id: "t0", name: "Bare" });
    const { teams } = withPeopleMoved([bare], [{ person: "Omar", from: null, to: "Bare" }], opts);
    expect(teams[0].members).toEqual(["Omar"]);
  });
});
