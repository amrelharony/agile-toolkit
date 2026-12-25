// @vitest-environment node
/**
 * How it's going (lib/community/health): plain lines from a community's own
 * rows, no AI: a late session against the rhythm, falling attendance (6
 * counted sessions needed), fewer than 2 core members, a topic waiting over
 * 90 days and a pulse statement that fell 0.5 or more.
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

  it("gives the example one line to show", () => {
    const { community: c, sessions } = buildExample(new Date("2026-11-20T12:00:00Z"));
    expect(communityHealth(c, sessions, TODAY)).toEqual([
      "“I've used something from here in my own team's work.” fell from 3.7 to 3.1 since the pulse before.",
    ]);
  });
});
