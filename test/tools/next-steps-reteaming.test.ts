/**
 * Reteaming's next steps, through the registered lazy rule
 * (lib/tools/next-steps.ts → lib/reteaming/next-step): get ready for a
 * change within a week with Before lines open, update the team map after a
 * done change, and check a team's load once the check-in day has come.
 * Example changes and example map teams never count.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { addDays } from "@/lib/reteaming/model";
import { reteamingSteps } from "@/lib/reteaming/next-step";
import { TEAM_LOAD_INSTRUMENT_ID } from "@/lib/org/teams";
import {
  emptyWorkspace,
  type AssessmentRound,
  type OrgTeam,
  type Reteaming,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayIso } from "@/lib/sprints/series";

beforeAll(async () => {
  await loadNextStepRule("reteaming");
});

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("reteaming");
  if (!rule) throw new Error("no rule for reteaming");
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const AT = "2026-11-20T09:00:00.000Z";
const TODAY = "2026-12-01";
const change = (over: Partial<Reteaming> = {}): Reteaming => ({
  id: "reteam_1",
  title: "Payments splits",
  pattern: "grow-and-split",
  status: "planned",
  teams: ["Payments", "Cards"],
  people: [],
  checklist: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const team = (id: string, name: string): OrgTeam => ({ id, name, createdAt: AT, updatedAt: AT });
const round = (subject: string, date: string): AssessmentRound =>
  ({
    id: `asmt_${subject}`,
    toolId: "team-topologies",
    instrumentId: TEAM_LOAD_INSTRUMENT_ID,
    version: 1,
    name: "Load",
    date,
    audience: "team",
    subject,
    source: "room",
    responses: 4,
    minN: 3,
    counts: {},
    createdAt: AT,
    updatedAt: AT,
  }) as AssessmentRound;

describe("reteaming's next steps", () => {
  it("says nothing with no change, or only examples", () => {
    expect(steps({})).toEqual([]);
    expect(
      reteamingSteps({ reteamings: [change({ id: exampleId("r") })], teams: [], rounds: [] }, TODAY)
    ).toEqual([]);
  });

  it("gets ready for a change within a week whose Before lines are still open", () => {
    const close = change({
      date: addDays(TODAY, 5),
      checklist: [
        { id: "c1", text: "Tell the team", when: "before" },
        { id: "c2", text: "Agree owners", when: "before" },
        { id: "c3", text: "Set up the board", when: "day" },
        { id: "c4", text: "Done one", when: "before", done: true },
      ],
    });
    const out = reteamingSteps({ reteamings: [close], teams: [], rounds: [] }, TODAY);
    expect(out).toEqual([
      expect.objectContaining({
        id: "reteaming-get-ready",
        label: "Get ready for “Payments splits”: 2 things left",
        href: "/reteaming?reteaming=reteam_1",
      }),
    ]);
    // Further off, or past, it waits.
    expect(
      reteamingSteps(
        { reteamings: [{ ...close, date: addDays(TODAY, 9) }], teams: [], rounds: [] },
        TODAY
      )
    ).toEqual([]);
  });

  it("asks to update the map after a done change while the map has real teams", () => {
    const done = change({
      status: "done",
      date: addDays(TODAY, -3),
      people: [
        { id: "p1", label: "Ana", from: "Payments", to: "Cards" },
        { id: "p2", label: "Sam", from: "Payments", to: "Payments" },
      ],
    });
    expect(
      reteamingSteps(
        { reteamings: [done], teams: [team("t1", "Payments")], rounds: [] },
        TODAY
      ).map((s) => s.label)
    ).toEqual(["Update the team map after “Payments splits”"]);
    expect(
      reteamingSteps(
        { reteamings: [done], teams: [team(exampleId("t"), "Payments")], rounds: [] },
        TODAY
      )
    ).toEqual([]);
    expect(
      reteamingSteps(
        { reteamings: [{ ...done, appliedAt: AT }], teams: [team("t1", "Payments")], rounds: [] },
        TODAY
      )
    ).toEqual([]);
    // Team Types' example beside the real teams: the page's Apply is off, so no step.
    expect(
      reteamingSteps(
        {
          reteamings: [done],
          teams: [team(exampleId("t"), "Checkout"), team("t1", "Payments")],
          rounds: [],
        },
        TODAY
      )
    ).toEqual([]);
  });

  it("never asks to update the map after a done change where nobody moves", () => {
    const map = [team("t1", "Payments")];
    // Nobody listed, or everyone stays: the page's Apply is off, so no step.
    for (const people of [
      [],
      [{ id: "p1", label: "Ana", from: "Payments", to: "Payments" }],
    ] as Reteaming["people"][]) {
      const done = change({ status: "done", date: addDays(TODAY, -3), people });
      expect(reteamingSteps({ reteamings: [done], teams: map, rounds: [] }, TODAY)).toEqual([]);
    }
    // A later change where someone moves still gets its step.
    const still = change({ status: "done", date: addDays(TODAY, -3), people: [] });
    const moving = change({
      id: "reteam_2",
      title: "Cards grows",
      status: "done",
      date: addDays(TODAY, -2),
      people: [{ id: "p1", label: "Ana", to: "Cards" }],
    });
    expect(
      reteamingSteps({ reteamings: [still, moving], teams: map, rounds: [] }, TODAY).map(
        (s) => s.href
      )
    ).toEqual(["/reteaming?reteaming=reteam_2"]);
  });

  it("asks for a load check once the check-in is due and a team has none since the change", () => {
    const done = change({ status: "done", date: "2026-10-01", appliedAt: AT });
    const teams = [team("t1", "Payments"), team("t2", "Cards")];
    const out = reteamingSteps(
      { reteamings: [done], teams, rounds: [round("t1", "2026-10-15")] },
      TODAY
    );
    expect(out).toEqual([
      expect.objectContaining({
        id: "reteaming-check-load",
        label: "Check Cards's load after the change",
        href: "/team-topologies?team=t2",
      }),
    ]);
    // Both checked since: nothing to do. A round from before the change doesn't count.
    expect(
      reteamingSteps(
        {
          reteamings: [done],
          teams,
          rounds: [round("t1", "2026-10-15"), round("t2", "2026-10-02")],
        },
        TODAY
      )
    ).toEqual([]);
    expect(
      reteamingSteps(
        {
          reteamings: [done],
          teams,
          rounds: [round("t1", "2026-10-15"), round("t2", "2026-09-30")],
        },
        TODAY
      ).map((s) => s.id)
    ).toEqual(["reteaming-check-load"]);
  });

  it("runs through the registered rule with today's date", () => {
    const close = change({
      date: addDays(todayIso(), 2),
      checklist: [{ id: "c1", text: "Tell the team", when: "before" }],
    });
    expect(steps({ reteamings: [close] }).map((s) => s.id)).toEqual(["reteaming-get-ready"]);
  });
});
