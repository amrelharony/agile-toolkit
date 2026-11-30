/**
 * Know Each Other's next steps, through its lazy rule: people who left the
 * team, teammates with no user manual yet, windows waiting for the team's
 * words, and facts to play. Example rows and example members never count,
 * and a malformed row neither crashes nor counts.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import {
  emptyWorkspace,
  type KnowProfile,
  type TeamMember,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { knowEachOtherNextSteps } from "@/lib/know-each-other/next-step";

const AT = "2026-11-20T09:00:00.000Z";

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("know-each-other")!;
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const member = (id: string, name: string) => ({ id, name }) as TeamMember;
const person = (id: string, name: string, over: Partial<KnowProfile> = {}): KnowProfile => ({
  id,
  name,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const withManual = (id: string, name: string, over: Partial<KnowProfile> = {}) =>
  person(id, name, {
    manual: {
      heads: [{ id: "reach-me", label: "Reach me" }],
      answers: { "reach-me": [{ id: `${id}-a`, text: "A message" }] },
    },
    ...over,
  });
const facts = (id: string, played = false) => [
  { id: `${id}-f`, text: "A fact", ...(played ? { playedAt: AT } : {}) },
];

beforeAll(async () => {
  await loadNextStepRule("know-each-other");
});

describe("know-each-other next steps", () => {
  it("has none with nobody here, or with only examples", () => {
    expect(steps({})).toEqual([]);
    expect(
      steps({
        knowProfiles: [person(exampleId("a"), "Maya", { memberId: "gone" })],
        teamMembers: [member("m1", "Omar")],
      })
    ).toEqual([]);
  });

  it("asks to remove the entries of people who left", () => {
    const one = steps({
      knowProfiles: [person("k1", "Sam", { memberId: "m9" })],
      teamMembers: [member("m1", "Maya")],
    });
    expect(one[0]).toEqual({
      id: "know-each-other-left",
      label: "Remove the entries of people who left",
      detail: "1 person with entries here is no longer on the Team page.",
      href: "/know-each-other",
    });
    const two = steps({
      knowProfiles: [
        person("k1", "Sam", { memberId: "m9" }),
        person("k2", "Ana", { memberId: "m8" }),
      ],
      teamMembers: [member("m1", "Maya")],
    });
    expect(two[0].detail).toBe("2 people with entries here are no longer on the Team page.");
    // An empty Team page means nobody has left.
    expect(steps({ knowProfiles: [person("k1", "Sam", { memberId: "m9" })] })).toEqual([]);
  });

  it("asks for more manuals once one is in, with 3 teammates and 2 or more missing", () => {
    const team = [
      member("m1", "Maya"),
      member("m2", "Omar"),
      member("m3", "Lena"),
      member(exampleId("m4"), "Ravi"),
    ];
    const ask = steps({
      knowProfiles: [withManual("k1", "Maya", { memberId: "m1" })],
      teamMembers: team,
    });
    expect(ask.map((s) => s.id)).toEqual(["know-each-other-manuals"]);
    expect(ask[0].label).toBe("Ask 2 more people for their user manual");
    expect(ask[0].detail).toBe("Copy the fill-in link and send it to them.");
    // One missing isn't enough; no manual yet isn't either.
    expect(
      steps({
        knowProfiles: [withManual("k1", "Maya"), person("k2", "Omar")],
        teamMembers: team,
      })
    ).toEqual([]);
    expect(steps({ knowProfiles: [person("k1", "Maya")], teamMembers: team })).toEqual([]);
  });

  it("asks to collect the team's words for windows that wait", () => {
    const out = steps({
      knowProfiles: [
        person("k1", "Maya", { windows: [{ setId: "with-people", self: ["fair"] }] }),
        person("k2", "Omar", {
          windows: [
            {
              setId: "with-people",
              self: ["fair"],
              peers: { counts: { fair: 3 }, people: 3, how: "pass", at: AT },
            },
          ],
        }),
      ],
    });
    expect(out).toEqual([
      {
        id: "know-each-other-windows",
        label: "Collect the team's words for 1 person",
        detail: "Pass the phone, or enter counts from paper, then show the window.",
        href: "/know-each-other?tab=johari",
      },
    ]);
  });

  it("offers the game once 3 people have facts not in a game yet", () => {
    const three = ["k1", "k2", "k3"].map((id) => person(id, id, { facts: facts(id) }));
    expect(steps({ knowProfiles: three })).toEqual([
      {
        id: "know-each-other-game",
        label: "Play Guess the teammate",
        detail: "3 people have facts not in a game yet.",
        href: "/know-each-other?tab=game",
      },
    ]);
    const played = [...three.slice(0, 2), person("k3", "k3", { facts: facts("k3", true) })];
    expect(steps({ knowProfiles: played })).toEqual([]);
  });

  it("neither crashes nor counts on a malformed row", () => {
    const rows = [
      { name: "No id" },
      {
        id: "k1",
        name: "Sam",
        memberId: "m9",
        manual: { heads: [{ id: "Bad Id", label: "x" }] },
        facts: "nope",
      },
      null,
      42,
    ] as unknown as KnowProfile[];
    const out = knowEachOtherNextSteps({ profiles: rows, members: [member("m1", "Maya")] });
    expect(out.map((s) => s.id)).toEqual(["know-each-other-left"]);
    expect(out[0].detail).toBe("1 person with entries here is no longer on the Team page.");
  });
});
