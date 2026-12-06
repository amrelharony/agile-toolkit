// @vitest-environment node
/**
 * Team Types' next steps, in order: talk about a team's load when its
 * latest check reads Too much and nothing from it has gone on; agree when
 * close work ends when it has no end day or is past it; check the teams'
 * load when two real teams have none in 90 days. Example rows never count,
 * and the rule is registered over this module.
 */

import { describe, expect, it } from "vitest";
import { teamTopologySteps } from "@/lib/team-topologies/next-step";
import { getNextStepRule, loadNextStepRule } from "@/lib/tools/next-steps";
import { emptyWorkspace, type Workspace } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { link, loadRound, team } from "../team-topologies/fixtures";

const TODAY = "2026-12-01";
const HEAVY = { scope: 4, waiting: 4, focus: 3, friction: 3 };
const two = [
  team("t1", "Payments", { type: "stream-aligned" }),
  team("t2", "Data", { type: "platform" }),
];

describe("teamTopologySteps", () => {
  it("is quiet for an empty map, and for a fresh check that reads fine", () => {
    expect(teamTopologySteps({ teams: [], links: [], rounds: [] }, TODAY)).toEqual([]);
    expect(
      teamTopologySteps(
        { teams: two, links: [], rounds: [loadRound("r", "t1", { date: "2026-11-20" })] },
        TODAY
      )
    ).toEqual([]);
  });

  it("asks to talk about a team's heavy load, opening its round, naming the two heaviest", () => {
    const steps = teamTopologySteps(
      {
        teams: two,
        links: [],
        rounds: [loadRound("r1", "t1", { answers: HEAVY, date: "2026-11-25" })],
      },
      TODAY
    );
    expect(steps[0]).toEqual({
      id: "team-topologies-load",
      label: "Talk about Payments's load",
      detail:
        "Its latest load check reads Too much. Heaviest: What we own (4) and Waiting on others (4).",
      href: "/team-topologies?round=r1",
    });
  });

  it("says nothing of a heavy load once a focus line or the round has gone on", () => {
    const sent = [
      { route: "retro-topic" as const, targetId: "c1", at: "2026-11-26T00:00:00.000Z" },
    ];
    const round = loadRound("r1", "t1", { answers: HEAVY, date: "2026-11-25" });
    const withFocus = {
      ...round,
      summary: {
        text: "Heavy.",
        focus: [{ dimensionId: "scope", text: "Move an area.", sentTo: sent }],
        source: "fallback" as const,
        at: "2026-11-26T00:00:00.000Z",
      },
    };
    for (const r of [withFocus, { ...round, sentTo: sent }]) {
      const steps = teamTopologySteps({ teams: two, links: [], rounds: [r] }, TODAY);
      expect(steps.map((s) => s.id)).not.toContain("team-topologies-load");
    }
  });

  it("asks to agree an end day for close work with none, or past it", () => {
    const none = teamTopologySteps(
      {
        teams: two,
        links: [link("l", "t1", "t2", { mode: "facilitating" })],
        rounds: [loadRound("r", "t1", { date: "2026-11-20" })],
      },
      TODAY
    );
    expect(none).toEqual([
      {
        id: "team-topologies-end-day",
        label: "Agree when Payments and Data stop working this closely",
        detail: "It has no end day yet.",
        href: "/team-topologies",
      },
    ]);
    const past = teamTopologySteps(
      {
        teams: two,
        links: [link("l", "t1", "t2", { mode: "collaboration", until: "2026-11-10" })],
        rounds: [loadRound("r", "t1", { date: "2026-11-20" })],
      },
      TODAY
    );
    expect(past[0].detail).toBe("It was meant to end on 10 Nov 2026.");
  });

  it("asks to check the load once two real teams have none in 90 days", () => {
    expect(teamTopologySteps({ teams: two, links: [], rounds: [] }, TODAY)).toEqual([
      {
        id: "team-topologies-check",
        label: "Check your teams' load",
        detail: "2 teams are on the map, and none has had a load check.",
        href: "/team-topologies",
      },
    ]);
    const old = teamTopologySteps(
      { teams: two, links: [], rounds: [loadRound("r", "t1", { date: "2026-08-01" })] },
      TODAY
    );
    expect(old[0].detail).toBe("No team's load has been checked in the last 90 days.");
    expect(teamTopologySteps({ teams: [two[0]], links: [], rounds: [] }, TODAY)).toEqual([]);
  });

  it("never counts example rows", () => {
    const ex = [team(exampleId("a"), "A"), team(exampleId("b"), "B")];
    expect(
      teamTopologySteps(
        {
          teams: [...ex, two[0]],
          links: [link(exampleId("l"), exampleId("a"), exampleId("b"), { mode: "collaboration" })],
          rounds: [loadRound(exampleId("r"), exampleId("a"), { answers: HEAVY })],
        },
        TODAY
      )
    ).toEqual([]);
  });

  it("is the registered rule's module", async () => {
    await loadNextStepRule("team-topologies");
    const rule = getNextStepRule("team-topologies")!;
    const ws = { ...emptyWorkspace, orgTeams: two, teamInteractions: [], assessmentRounds: [] };
    expect(rule.steps(rule.select(ws as Workspace)).map((s) => s.id)).toEqual([
      "team-topologies-check",
    ]);
  });
});
