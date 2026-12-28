// @vitest-environment node
/**
 * How it's going (lib/community/health): plain lines from a community's own
 * rows, no AI: a late session against the rhythm, falling attendance (6
 * counted sessions needed), fewer than 2 core members, a topic waiting over
 * 90 days and a pulse statement 0.5 or more lower, which "fell" only when
 * who happened to answer can't explain it.
 */

import { describe, expect, it } from "vitest";
import { communityHealth } from "@/lib/community/health";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  type CommunityPulse,
  type CommunitySession,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { buildExample } from "@/app/(tools)/community-of-practice/example";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

const AT = "2026-01-01T09:00:00.000Z";
const TODAY = "2026-11-20";
const core = [
  { id: "m1", name: "Ana", role: "core" as const },
  { id: "m2", name: "Bo", role: "core" as const },
];
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  members: core,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const session = (id: string, date: string, attendees?: number): CommunitySession => ({
  id,
  communityId: "cop_1",
  date,
  title: id,
  format: "talk",
  ...(attendees !== undefined ? { attendees } : {}),
  createdAt: AT,
  updatedAt: AT,
});
const counts = (c: number[]) =>
  Object.fromEntries(COMMUNITY_PULSE_QUESTION_IDS.map((q) => [q, c])) as CommunityPulse["counts"];

describe("communityHealth", () => {
  it("says nothing for a community that's going well", () => {
    const c = community({ cadence: { every: "monthly", from: "2026-01-10" } });
    expect(communityHealth(c, [session("s", "2026-11-10")], TODAY)).toEqual([]);
  });

  it("flags a late session, or no session since it started, but not while resting", () => {
    const c = community({ cadence: { every: "weekly", from: "2026-01-05" } });
    expect(communityHealth(c, [session("s", "2026-11-05")], TODAY)).toEqual([
      "The last session was on 5 Nov 2026, and it meets every week: the next one is overdue.",
    ]);
    expect(communityHealth(c, [], TODAY)).toEqual([
      "No session has been logged since its first meeting day, 5 Jan 2026.",
    ]);
    expect(communityHealth({ ...c, status: "resting" }, [], TODAY)).toEqual([]);
    // Prerendering: no day, no "late" line.
    expect(communityHealth(c, [], "")).toEqual([]);
  });

  it("flags falling attendance from six counted sessions", () => {
    const sessions = [12, 11, 13, 8, 7, 9].map((n, i) =>
      session(`s${i}`, `2026-1${i < 3 ? 0 : 1}-0${i + 1}`, n)
    );
    expect(communityHealth(community(), sessions, TODAY)).toEqual([
      "Attendance is falling: about 8 a session lately, against 12 before.",
    ]);
    expect(communityHealth(community(), sessions.slice(1), TODAY)).toEqual([]);
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "2027-04-02"],
    ["America/New_York", NEW_YORK_EVENING, "2027-03-25"],
  ])("counts a topic's wait from the day it was added in %s", (zone, createdAt, today) =>
    inZone(zone, () => {
      const c = community({
        topics: [{ id: "t1", title: "Old one", votes: 0, status: "open", createdAt }],
      });
      expect(communityHealth(c, [], today)).toEqual([
        "“Old one” has waited 91 days for a session.",
      ]);
    })
  );

  it("flags too few core members and a topic waiting over 90 days", () => {
    const c = community({
      members: [{ id: "m1", name: "Ana", role: "core" }],
      topics: [
        { id: "t1", title: "Old one", votes: 0, status: "open", createdAt: "2026-07-01T10:00:00Z" },
        {
          id: "t2",
          title: "Older but done",
          votes: 0,
          status: "done",
          createdAt: "2026-01-01T10:00:00Z",
        },
      ],
    });
    expect(communityHealth(c, [], TODAY)).toEqual([
      "Only 1 core member: a community needs at least two people who keep it going.",
      "“Old one” has waited 142 days for a session.",
    ]);
    expect(communityHealth(community({ members: [] }), [], TODAY)).toEqual([
      "No core members yet: a community needs at least two people who keep it going.",
    ]);
  });

  it("flags a pulse statement that fell, only when both pulses had 3 answers", () => {
    const before: CommunityPulse = {
      id: "a",
      at: "2026-09-01",
      source: "room",
      responses: 7,
      counts: counts([0, 0, 0, 7, 0]),
    };
    const after: CommunityPulse = {
      id: "b",
      at: "2026-11-01",
      source: "room",
      responses: 7,
      counts: counts([0, 0, 7, 0, 0]),
    };
    const lines = communityHealth(community({ pulses: [before, after] }), [], TODAY);
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe(
      "“Our sessions are worth the time I give them.” fell from 4 to 3 since the pulse before."
    );
    expect(
      communityHealth(community({ pulses: [{ ...before, responses: 2 }, after] }), [], TODAY)
    ).toEqual([]);
  });

  // Five of eight members answer each time and nobody changes their view: a
  // statement still "fell" in nearly half of the pulses.
  it.each<[string, number[], number[], string]>([
    [
      "five answers, 0.6 lower",
      [0, 0, 1, 3, 1],
      [0, 0, 3, 2, 0],
      "was lower than last time (4, then 3.4). With 5 answers each time, that can be who happened to answer.",
    ],
    [
      "four answers, one person from 4 to 2",
      [0, 0, 0, 4, 0],
      [0, 1, 0, 3, 0],
      "was lower than last time (4, then 3.5). With 4 answers each time, that can be who happened to answer.",
    ],
    [
      "three equal answers a step lower",
      [0, 0, 0, 3, 0],
      [0, 0, 3, 0, 0],
      "was lower than last time (4, then 3). With 3 answers each time, that can be who happened to answer.",
    ],
    [
      "another number of answers",
      [0, 0, 1, 3, 1],
      [0, 1, 4, 4, 0],
      "was lower than last time (4, then 3.3). With 5 answers, then 9, that can be who happened to answer.",
    ],
    [
      "the same drop from many answers",
      [0, 4, 8, 18, 10],
      [2, 8, 14, 12, 4],
      "fell from 3.9 to 3.2 since the pulse before.",
    ],
    [
      "a big drop from few answers",
      [0, 0, 0, 0, 3],
      [3, 0, 0, 0, 0],
      "fell from 5 to 1 since the pulse before.",
    ],
  ])("says a statement fell only when the drop is clear: %s", (_, before, after, said) => {
    const at = (id: string, day: string, c: number[]): CommunityPulse => ({
      id,
      at: day,
      source: "room",
      responses: c.reduce((a, b) => a + b, 0),
      counts: counts(c),
    });
    const pulses = [at("a", "2026-09-01", before), at("b", "2026-11-01", after)];
    expect(communityHealth(community({ pulses }), [], TODAY)[0]).toBe(
      `“Our sessions are worth the time I give them.” ${said}`
    );
  });

  it("says it fell when every member answered both times: nobody was missing", () => {
    const at = (id: string, day: string, c: number[]): CommunityPulse => ({
      id,
      at: day,
      source: "room",
      responses: c.reduce((a, b) => a + b, 0),
      counts: counts(c),
    });
    const said = (members: number, before: number[], after: number[]) =>
      communityHealth(
        community({
          members: Array.from({ length: members }, (_, i) => ({
            id: `m${i}`,
            name: `M${i}`,
            role: i < 2 ? ("core" as const) : ("regular" as const),
          })),
          pulses: [at("a", "2026-09-01", before), at("b", "2026-11-01", after)],
        }),
        [],
        TODAY
      )[0];
    const [before, after] = [
      [0, 0, 1, 5, 2],
      [0, 1, 3, 3, 1],
    ];
    expect(said(8, before, after)).toBe(
      "“Our sessions are worth the time I give them.” fell from 4.1 to 3.5 since the pulse before."
    );
    // Others could have answered: 12 of 20 didn't, or one of the eight the second time.
    expect(said(20, before, after)).toMatch(
      /was lower than last time \(4\.1, then 3\.5\)\. With 8 answers each time, that can be who happened to answer\.$/
    );
    // One of the eight missing can't explain it: the lowest seven of the first pulse average 4.
    expect(said(8, before, [0, 1, 2, 3, 1])).toBe(
      "“Our sessions are worth the time I give them.” fell from 4.1 to 3.6 since the pulse before."
    );
    // Seven of eight each time: one new answer of 1 and the lowest six give 3.3 at least.
    expect(said(8, [0, 1, 1, 3, 2], [1, 1, 3, 2, 0])).toMatch(/fell from 3\.9 to 2\.9 since/);
    // Three of eight didn't answer before, so five others could have given this.
    expect(said(8, [0, 0, 1, 2, 2], [0, 1, 2, 1, 1])).toMatch(
      /was lower than last time \(4\.2, then 3\.4\)\. With 5 answers each time, that can be who/
    );
    // More answers than members: somebody else answered too.
    expect(said(6, before, after)).toMatch(/that can be who happened to answer\.$/);
  });

  it("puts a clear fall before a bigger drop that can be who answered", () => {
    const pulse = (id: string, day: string, use: number[], voice: number[]): CommunityPulse => ({
      id,
      at: day,
      source: "room",
      responses: 12,
      counts: { ...counts([0, 0, 0, 12, 0]), use, voice },
    });
    const lines = communityHealth(
      community({
        pulses: [
          // "use" has 12 answers and is 1 lower; "voice" has 3 and is 1.3 lower.
          pulse("a", "2026-09-01", [0, 0, 0, 12, 0], [0, 0, 1, 1, 1]),
          pulse("b", "2026-11-01", [0, 0, 12, 0, 0], [0, 1, 2, 0, 0]),
        ],
      }),
      [],
      TODAY
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/fell from 4 to 3 since the pulse before\.$/);
    expect(lines[1]).toMatch(/was lower than last time \(4, then 2\.7\)/);
  });

  it("gives the example one line to show, a real fall", () => {
    const { community: c, sessions } = buildExample(new Date("2026-11-20T12:00:00Z"));
    expect(communityHealth(c, sessions, TODAY)).toEqual([
      "“I've used something from here in my own team's work.” fell from 3.7 to 2.4 since the pulse before.",
    ]);
  });
});
