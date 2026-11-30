import { describe, expect, it } from "vitest";
import { readKnowProfile } from "@/lib/know-each-other/model";
import type { KnowReply } from "@/lib/know-each-other/pack";
import {
  matchReply,
  profileFromReply,
  replyCounts,
  replyCountsLine,
  replyParts,
  withReply,
  withoutReply,
  type ReplyIds,
} from "@/lib/know-each-other/replies";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import type { KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

/**
 * A reply brought in on the facilitator's page: who it matches (a person
 * here, else the Team page, else a new person; examples never), what it
 * holds as counts only, and the row with only the reply's parts replaced,
 * answers and branches matched to the current lists by id, then by label.
 */

const AT = "2026-11-20T09:00:00.000Z";
const NOW = "2026-11-30T12:00:00.000Z";

/** Ids in order, so a test can say which went where. */
const counter = (): ReplyIds => {
  let h = 0;
  let i = 0;
  return { head: () => `knew${String(++h).padStart(5, "0")}`, item: () => `item${++i}` };
};

const maya = (over: Partial<KnowProfile> = {}): KnowProfile => ({
  id: "know_maya",
  name: "Maya",
  memberId: "m1",
  manual: {
    heads: [{ id: "feedback", label: "How I like feedback" }],
    answers: { feedback: [{ id: "old-a", text: "Old answer" }] },
  },
  map: {
    heads: [{ id: "fun", label: "What I do for fun" }],
    items: { fun: [{ id: "old-i", text: "Old item" }] },
  },
  facts: [{ id: "old-f", text: "Old fact", playedAt: AT }],
  windows: [
    {
      setId: "with-people",
      self: ["fair"],
      peers: { counts: { fair: 2 }, people: 3, how: "paper", at: AT },
    },
    { setId: "how-i-work", self: ["thorough"] },
  ],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const REPLY: KnowReply = {
  id: "abcd1234",
  name: "maya",
  manual: [
    // By id, by label (another case), and one the list doesn't have.
    { headId: "reach-me", label: "An old label", text: "Chat first" },
    { headId: "", label: " WHEN I DO MY BEST WORK ", text: "Mornings" },
    { headId: "kgone0000", label: "Gone prompt", text: "Still mine" },
  ],
  facts: ["I juggle", "I sail"],
  words: { setId: "with-people", picks: ["honest", "funny"] },
};

describe("who a reply is from", () => {
  const roster = [
    { id: "m1", name: "Maya" },
    { id: "m2", name: "Omar Haddad" },
    { id: exampleId("m3"), name: "Lena" },
  ] as TeamMember[];

  it("matches a person here by name, case and spaces ignored, never an example", () => {
    expect(matchReply({ name: " MAYA " }, [maya()], roster)).toMatchObject({
      kind: "profile",
      profile: { id: "know_maya" },
    });
    const example = maya({ id: exampleId("know-maya") });
    expect(matchReply({ name: "Maya" }, [example], roster)).toMatchObject({
      kind: "member",
      member: { id: "m1" },
    });
  });

  it("falls back to the Team page (examples left out), then a new person", () => {
    expect(matchReply({ name: "omar haddad" }, [], roster)).toMatchObject({
      kind: "member",
      member: { id: "m2" },
    });
    expect(matchReply({ name: "Lena" }, [], roster)).toEqual({ kind: "new" });
    expect(matchReply({ name: "Lee" }, [], undefined)).toEqual({ kind: "new" });
  });
});

describe("what a reply holds", () => {
  it("counts each part, never its text", () => {
    expect(replyCounts(REPLY)).toEqual({ manual: 3, map: 0, facts: 2, words: 2 });
    expect(replyCountsLine(REPLY)).toBe("3 answers · 2 facts · 2 own words");
    expect(
      replyCountsLine({
        id: "x",
        name: "Lee",
        manual: [REPLY.manual![0]],
        map: [{ headId: "fun", label: "Fun", items: ["a"] }],
        facts: ["one"],
        words: { setId: "with-people", picks: ["fair"] },
      })
    ).toBe("1 answer · 1 branch · 1 fact · 1 own word");
    expect(replyParts(REPLY)).toEqual(["manual", "facts", "words"]);
  });
});

describe("a person with a reply put in", () => {
  it("replaces only the parts the reply holds, matching heads by id, then label", () => {
    const next = withReply(maya(), REPLY, KNOW_SETTINGS_INITIAL, NOW, counter());
    expect(next.manual).toEqual({
      heads: [
        { id: "reach-me", label: "Best ways to reach me" },
        { id: "best-work", label: "When I do my best work" },
        { id: "knew00001", label: "Gone prompt" },
      ],
      answers: {
        "reach-me": [{ id: "item1", text: "Chat first" }],
        "best-work": [{ id: "item2", text: "Mornings" }],
        knew00001: [{ id: "item3", text: "Still mine" }],
      },
    });
    // The map isn't in the reply: it stays as it was.
    expect(next.map).toEqual(maya().map);
    // Facts are replaced, with new ids and no played mark.
    expect(next.facts).toEqual([
      { id: "item4", text: "I juggle" },
      { id: "item5", text: "I sail" },
    ]);
    // Own words in that set are replaced; the team's totals and the other set stay.
    expect(next.windows).toEqual([
      { setId: "with-people", self: ["honest", "funny"], peers: maya().windows![0].peers },
      { setId: "how-i-work", self: ["thorough"] },
    ]);
    expect(next).toMatchObject({ name: "Maya", repliedAt: NOW, updatedAt: NOW, createdAt: AT });
  });

  it("keeps the first of two entries that land on one head, and a branch's things in order", () => {
    const next = withReply(
      maya(),
      {
        id: "x",
        name: "Maya",
        manual: [
          { headId: "need", label: "What I need", text: "First" },
          { headId: "", label: "What I need from the team", text: "Second" },
        ],
        map: [{ headId: "", label: "Small joys", items: ["Tea", "Rain"] }],
      },
      KNOW_SETTINGS_INITIAL,
      NOW,
      counter()
    );
    expect(next.manual?.heads).toEqual([{ id: "need", label: "What I need from the team" }]);
    expect(next.manual?.answers.need).toEqual([{ id: "item1", text: "First" }]);
    expect(next.map).toEqual({
      heads: [{ id: "joys", label: "Small joys" }],
      items: {
        joys: [
          { id: "item2", text: "Tea" },
          { id: "item3", text: "Rain" },
        ],
      },
    });
  });

  it("adds a window for a set the person had none in", () => {
    const next = withReply(
      maya({ windows: undefined }),
      { id: "x", name: "Maya", words: { setId: "what-i-bring", picks: ["curious"] } },
      KNOW_SETTINGS_INITIAL,
      NOW,
      counter()
    );
    expect(next.windows).toEqual([{ setId: "what-i-bring", self: ["curious"] }]);
  });

  it("reads clean, the same twice", () => {
    const next = withReply(maya(), REPLY, KNOW_SETTINGS_INITIAL, NOW, counter());
    const once = readKnowProfile(next);
    expect(once).toEqual(next);
    expect(readKnowProfile(once)).toEqual(once);
  });

  it("makes a new person's row from a reply", () => {
    const row = profileFromReply(REPLY, "know_new", KNOW_SETTINGS_INITIAL, NOW, counter());
    expect(row).toMatchObject({
      id: "know_new",
      name: "maya",
      createdAt: NOW,
      updatedAt: NOW,
      repliedAt: NOW,
    });
    expect(row.manual?.heads).toHaveLength(3);
    expect(readKnowProfile(row)).toEqual(row);
  });
});

describe("a reply taken back out (Undo)", () => {
  const LATER = "2026-11-30T12:05:00.000Z";
  const UNDO = "2026-11-30T12:06:00.000Z";

  it("puts back only the parts the reply held, onto the row as it is now", () => {
    const before = maya();
    const used = withReply(before, REPLY, KNOW_SETTINGS_INITIAL, NOW, counter());
    // Then the map is edited, and the team's picks change, before Undo.
    const edited: KnowProfile = {
      ...used,
      map: { heads: [{ id: "fun", label: "What I do for fun" }], items: { fun: [] } },
      windows: [
        {
          ...used.windows![0],
          peers: { counts: { tactful: 3 }, people: 4, how: "pass", at: LATER },
        },
        used.windows![1],
      ],
    };
    const back = withoutReply(edited, before, REPLY, NOW, UNDO);
    expect(back.manual).toEqual(before.manual);
    expect(back.facts).toEqual(before.facts);
    // The edit to a part the reply didn't hold stays.
    expect(back.map).toEqual(edited.map);
    // Own words go back in the reply's set only; the team's newer picks stay.
    expect(back.windows).toEqual([
      { setId: "with-people", self: ["fair"], peers: edited.windows![0].peers },
      { setId: "how-i-work", self: ["thorough"] },
    ]);
    expect(back).toMatchObject({ updatedAt: UNDO, createdAt: AT });
    expect(back.repliedAt).toBeUndefined();
    expect(readKnowProfile(back)).toEqual(back);
  });

  it("leaves a later reply's parts and its stamp, for two codes of one reply undone in turn", () => {
    const before = maya({ repliedAt: AT });
    const manualPart: KnowReply = { id: "split001", name: "Maya", manual: REPLY.manual };
    const mapPart: KnowReply = {
      id: "split001",
      name: "Maya",
      map: [{ headId: "fun", label: "What I do for fun", items: ["Climbing"] }],
    };
    const first = withReply(before, manualPart, KNOW_SETTINGS_INITIAL, NOW, counter());
    const second = withReply(first, mapPart, KNOW_SETTINGS_INITIAL, LATER, counter());
    // Undo the first code: its manual goes, the second code's map and stamp stay.
    const undoFirst = withoutReply(second, before, manualPart, NOW, UNDO);
    expect(undoFirst.manual).toEqual(before.manual);
    expect(undoFirst.map).toEqual(second.map);
    expect(undoFirst.repliedAt).toBe(LATER);
    // Then the second: the map goes back, and the stamp to the one given as before it
    // (the page gives the stamp before any reply already undone).
    const undoSecond = withoutReply(undoFirst, { ...first, repliedAt: AT }, mapPart, LATER, UNDO);
    expect(undoSecond.map).toEqual(before.map);
    expect(undoSecond.manual).toEqual(before.manual);
    expect(undoSecond.repliedAt).toBe(AT);
    // Newest first, as Undo usually goes, each puts its own stamp back.
    const lastFirst = withoutReply(second, first, mapPart, LATER, UNDO);
    expect(lastFirst.repliedAt).toBe(NOW);
    expect(withoutReply(lastFirst, before, manualPart, NOW, UNDO)).toEqual({
      ...before,
      updatedAt: UNDO,
    });
  });

  it("takes out parts and a window the person didn't have before", () => {
    const before = maya({ manual: undefined, facts: undefined, windows: undefined });
    const used = withReply(before, REPLY, KNOW_SETTINGS_INITIAL, NOW, counter());
    const back = withoutReply(used, before, REPLY, NOW, UNDO);
    expect(back).not.toHaveProperty("manual");
    expect(back).not.toHaveProperty("facts");
    expect(back).not.toHaveProperty("windows");
    expect(back.map).toEqual(before.map);
    // A window the team picked in since keeps the team's picks, without own words.
    const peers = { counts: { fair: 1 }, people: 3, how: "paper" as const, at: LATER };
    const picked = { ...used, windows: [{ ...used.windows![0], peers }] };
    expect(withoutReply(picked, before, REPLY, NOW, UNDO).windows).toEqual([
      { setId: "with-people", peers },
    ]);
  });
});
