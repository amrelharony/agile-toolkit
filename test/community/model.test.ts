// @vitest-environment node
/**
 * The Community of Practice Kit's model (lib/community/model and topics):
 * the sessions' reader repairs shape only; starting a community; members
 * with their caps; topics by the one rule the page, Amr and the route share;
 * votes; logging a session marks its open topics done, and taking it away
 * reopens them; a topic done in a removed session says so.
 */

import { describe, expect, it } from "vitest";
import {
  blankCommunity,
  buildSession,
  clampVotes,
  daysBetween,
  orderedTopics,
  readSessions,
  roleCounts,
  sessionsOf,
  takeawaySendProblem,
  topicState,
  uniqueNames,
  validateCommunity,
  validateSession,
  withMember,
  withSessionLogged,
  withSessionRemoved,
  withTopic,
  withTopicStatus,
  withVotes,
  type SessionDraft,
} from "@/lib/community/model";
import { newTopic, storedTopicTitle, topicKey, topicRefusal } from "@/lib/community/topics";
import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  TOOL_TEXT_MAX,
  type CommunityTopic,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const topic = (id: string, over: Partial<CommunityTopic> = {}): CommunityTopic => ({
  id,
  title: `Topic ${id}`,
  votes: 0,
  status: "open",
  createdAt: AT,
  ...over,
});

describe("reading sessions", () => {
  it("keeps sessions that read, repairing what it can", () => {
    const rows = readSessions([
      null,
      { id: "s0", communityId: "cop_1", date: "2026-11-01" },
      { id: "s1", communityId: "cop_1", date: "2026-02-30", title: "Bad day" },
      {
        id: "s2",
        communityId: "cop_gone",
        date: "2026-11-02",
        title: "Kept though its community is gone",
        format: "karaoke",
        topicIds: ["t1", "t1", 5, "t2"],
        attendees: 1000,
        takeaways: [
          { id: "k1", text: "Keep it", sentTo: [{ route: "decision", targetId: "d1", at: AT }] },
          { id: "k2", text: "   " },
          { text: "no id" },
          { id: "k3", text: "Bad link", sentTo: [{ route: "nowhere", targetId: "x", at: AT }] },
        ],
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "s2",
      communityId: "cop_gone",
      format: "other",
      topicIds: ["t1", "t2"],
    });
    expect(rows[0].attendees).toBeUndefined();
    expect(rows[0].takeaways).toEqual([
      { id: "k1", text: "Keep it", sentTo: [{ route: "decision", targetId: "d1", at: AT }] },
      { id: "k3", text: "Bad link" },
    ]);
    expect(readSessions("nope")).toEqual([]);
  });

  it("lists one community's sessions newest first", () => {
    const s = (id: string, date: string, communityId = "cop_1") => ({
      id,
      communityId,
      date,
      title: id,
      format: "talk" as const,
      createdAt: AT,
      updatedAt: AT,
    });
    expect(
      sessionsOf(
        [s("a", "2026-01-01"), s("b", "2026-03-01"), s("c", "2026-02-01", "x")],
        "cop_1"
      ).map((x) => x.id)
    ).toEqual(["b", "a"]);
  });
});

describe("starting a community and its members", () => {
  it("needs a name and a kind, the brief within its cap", () => {
    expect(validateCommunity({ name: " ", kind: "club", brief: "x".repeat(2001) })).toEqual({
      ok: false,
      errors: {
        name: "Name the community.",
        kind: "Pick a community, a guild or a chapter.",
        brief: "Keep the brief to 2,000 characters.",
      },
    });
    const ok = validateCommunity({ name: "  Testing   guild ", kind: "guild", brief: " Hi " });
    expect(ok).toEqual({ ok: true, values: { name: "Testing guild", kind: "guild", brief: "Hi" } });
    if (!ok.ok) return;
    expect(blankCommunity(ok.values, "cop_x", AT)).toEqual({
      id: "cop_x",
      name: "Testing guild",
      kind: "guild",
      status: "forming",
      brief: "Hi",
      sections: {},
      createdAt: AT,
      updatedAt: AT,
    });
  });

  it("adds members once each, up to the cap, and counts them by role", () => {
    const one = withMember(
      community(),
      { name: "Ana", team: " Payments ", role: "core" },
      "m1",
      AT,
      "2026-11-20"
    );
    expect(typeof one).not.toBe("string");
    if (typeof one === "string") return;
    expect(one.members).toEqual([
      { id: "m1", name: "Ana", team: "Payments", role: "core", joinedAt: "2026-11-20" },
    ]);
    expect(withMember(one, { name: " ana ", role: "regular" }, "m2", AT)).toBe("duplicate");
    expect(withMember(one, { name: "  ", role: "regular" }, "m2", AT)).toBe("blank");
    const full = community({
      members: Array.from({ length: TOOL_LIST_MAX.communityMembers }, (_, i) => ({
        id: `m${i}`,
        name: `P${i}`,
        role: "regular" as const,
      })),
    });
    expect(withMember(full, { name: "New", role: "core" }, "mx", AT)).toBe("full");
    expect(roleCounts(one)).toEqual({ core: 1, regular: 0, "drop-in": 0 });
  });
});

describe("topics", () => {
  it("orders by votes, then oldest first", () => {
    const c = community({
      topics: [
        topic("a", { votes: 1, createdAt: "2026-01-02T00:00:00Z" }),
        topic("b", { votes: 3 }),
        topic("c", { votes: 1, createdAt: "2026-01-01T00:00:00Z" }),
      ],
    });
    expect(orderedTopics(c).map((t) => t.id)).toEqual(["b", "c", "a"]);
  });

  it("adds a topic by the shared rule: the cut title, once, within the cap and the row", () => {
    const r = withTopic(
      community(),
      { title: "  Contract   tests  ", detail: " Why ", proposedBy: "Sam" },
      "t1",
      AT
    );
    expect(typeof r).not.toBe("string");
    if (typeof r === "string") return;
    expect(r.topic).toEqual({
      id: "t1",
      title: "Contract tests",
      detail: "Why",
      proposedBy: "Sam",
      votes: 0,
      status: "open",
      createdAt: AT,
    });
    expect(withTopic(r.community, { title: "CONTRACT tests" }, "t2", AT)).toBe("duplicate");
    expect(withTopic(r.community, { title: "   " }, "t2", AT)).toBe("blank");
    const full = community({
      topics: Array.from({ length: TOOL_LIST_MAX.communityTopics }, (_, i) => topic(`t${i}`)),
    });
    expect(withTopic(full, { title: "One more" }, "x", AT)).toBe("full");
    // A long title is stored cut, and its cut form is what's compared.
    const long = "word ".repeat(80);
    expect(storedTopicTitle(long)).toHaveLength(TOOL_TEXT_MAX.short - 1);
    expect(topicKey(" A  b ")).toBe("a b");
  });

  it("refuses a topic the row can't hold", () => {
    const big = community({ brief: "x".repeat(ENTITY_ROW_MAX_BYTES - 300) });
    const t = newTopic({ title: "One more", detail: "y".repeat(400) }, "t", AT);
    expect(topicRefusal(big, big, t, AT)).toBe("too_big");
  });

  it("sets votes, refusing an unknown topic, and clamps them", () => {
    const c = community({ topics: [topic("a"), topic("b", { votes: 2 })] });
    const r = withVotes(
      c,
      [
        { topicId: "a", votes: 4 },
        { topicId: "b", votes: 2 },
      ],
      AT
    );
    expect("community" in r && r.updated).toBe(1);
    expect(withVotes(c, [{ topicId: "zz", votes: 1 }], AT)).toEqual({ unknown: "zz" });
    expect(clampVotes(-3)).toBe(0);
    expect(clampVotes(1200)).toBe(999);
    expect(clampVotes(2.6)).toBe(3);
  });

  it("reopens a topic without its session, and reads a removed session's topic", () => {
    const c = community({ topics: [topic("a", { status: "done", doneIn: "s1" })] });
    const open = withTopicStatus(c, "a", "open", AT);
    expect(open.topics?.[0]).toEqual(topic("a"));
    expect(topicState(c.topics![0], new Set(["s1"]))).toBe("done");
    expect(topicState(c.topics![0], new Set())).toBe("done-removed");
    expect(topicState(topic("b", { status: "dropped" }), new Set())).toBe("dropped");
  });
});

describe("sessions", () => {
  const draft = (over: Partial<SessionDraft> = {}): SessionDraft => ({
    date: "2026-11-19",
    title: "Pairing",
    format: "workshop",
    host: "",
    topicIds: [],
    attendees: "",
    notes: "",
    takeaways: [],
    ...over,
  });

  it("checks the log form: a day that has passed, a title, whole attendees, caps", () => {
    expect(validateSession(draft({ date: "2026-11-21" }), "2026-11-20")).toMatchObject({
      ok: false,
      errors: { date: "A session is logged once it has met." },
    });
    expect(
      validateSession(
        draft({
          date: "",
          title: "",
          format: "karaoke",
          attendees: "1.5",
          takeaways: Array.from({ length: 9 }, () => "x"),
        }),
        "2026-11-20"
      )
    ).toEqual({
      ok: false,
      errors: {
        date: "Pick the day it met.",
        title: "Name the session.",
        format: "Pick how it ran.",
        attendees: "Use a whole number from 0 to 999.",
        takeaways: "Keep it to 8 takeaways.",
      },
    });
    const ok = validateSession(
      draft({ attendees: " 7 ", takeaways: [" One ", "", "Two"], topicIds: ["a", "a"] }),
      "2026-11-20"
    );
    expect(ok).toMatchObject({
      ok: true,
      values: { attendees: 7, takeaways: ["One", "Two"], topicIds: ["a"] },
    });
  });

  it("marks the open topics it covered done, and taking it away reopens them", () => {
    const c = community({
      topics: [topic("a"), topic("b", { status: "dropped" }), topic("c")],
    });
    const ok = validateSession(draft({ topicIds: ["a", "b"], takeaways: ["One"] }), "2026-11-20");
    if (!ok.ok) throw new Error("invalid");
    let n = 0;
    const s = buildSession(ok.values, c.id, "s1", AT, () => `k${++n}`);
    expect(s.takeaways).toEqual([{ id: "k1", text: "One" }]);
    const logged = withSessionLogged(c, s, AT);
    expect(logged.done).toBe(1);
    expect(logged.community.topics?.map((t) => [t.id, t.status, t.doneIn])).toEqual([
      ["a", "done", "s1"],
      ["b", "dropped", undefined],
      ["c", "open", undefined],
    ]);
    const removed = withSessionRemoved(logged.community, "s1", AT);
    expect(removed.reopened).toBe(1);
    expect(removed.community.topics?.[0]).toEqual(topic("a"));
  });

  it("never sends an example's takeaways", () => {
    expect(takeawaySendProblem("cop_1", "cops_1")).toBeNull();
    expect(takeawaySendProblem(exampleId("cop"), "cops_1")).toBe(
      "Example takeaways aren't sent anywhere."
    );
    expect(daysBetween("2026-11-01", "2026-11-20")).toBe(19);
    expect(daysBetween("nope", "2026-11-20")).toBeNaN();
  });
});

describe("names for repeated controls", () => {
  it("leaves a name alone, and numbers the ones that repeat in order", () => {
    expect(uniqueNames(["Meetup on 3 Nov 2026", "Clinic on 3 Nov 2026"])).toEqual([
      "Meetup on 3 Nov 2026",
      "Clinic on 3 Nov 2026",
    ]);
    expect(uniqueNames(["Meetup", "Clinic", "Meetup", "Meetup"])).toEqual([
      "Meetup (1 of 3)",
      "Clinic",
      "Meetup (2 of 3)",
      "Meetup (3 of 3)",
    ]);
    expect(uniqueNames([])).toEqual([]);
  });
});
