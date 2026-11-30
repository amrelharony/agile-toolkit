/**
 * lib/coaching/rows.ts — Coaching Studio's shape readers (a contract module
 * the chain extends, keeping these exports). Synced and imported rows reach
 * every reader raw, so a malformed row must come back usable or not at all.
 */

import { describe, expect, it } from "vitest";
import {
  ACTION_STEPS,
  readCoachingAgreements,
  readCoachingSessions,
  readPracticePlans,
  readStanceReadings,
} from "@/lib/coaching/rows";
import { COACHING_MAX, TOOL_LIST_MAX, type CoachingSession } from "@/lib/stores/workspace-types";
import {
  AT,
  COACHING_AGREEMENT,
  COACHING_SESSION,
  LATER,
  PRACTICE_PLAN,
  STANCE_READING,
} from "../stores/phase44-fixtures";

const session = (over: Record<string, unknown> = {}) => ({ ...COACHING_SESSION, ...over });

describe("ACTION_STEPS", () => {
  it("names each model's commitment step", () => {
    expect(ACTION_STEPS).toEqual({ grow: "will", oskar: "action", clean: "next" });
  });
});

describe("readCoachingSessions", () => {
  it("reads nothing from what isn't a list, and drops rows it can't use", () => {
    expect(readCoachingSessions(undefined)).toEqual([]);
    expect(readCoachingSessions({})).toEqual([]);
    expect(
      readCoachingSessions([
        null,
        "x",
        session({ id: "" }),
        session({ id: 7 }),
        session({ model: "coach" }),
        session({ date: "soon", createdAt: "not a time" }),
      ])
    ).toEqual([]);
  });

  it("keeps a person session's own fields and drops a self session's", () => {
    const [read] = readCoachingSessions([session({ model: "grow" })]);
    expect(read).toMatchObject({
      id: "csession_1",
      self: false,
      who: "Ana",
      whoMemberId: "member_ana",
      agreementId: "cagree_1",
      date: "2026-11-26",
      status: "done",
      doneAt: LATER,
    });
    expect(read).not.toHaveProperty("about");
    expect(read).not.toHaveProperty("kind");
    expect(read.sections).toEqual(COACHING_SESSION.sections);
  });

  it("keeps a self session's about and starter, never a person", () => {
    const [read] = readCoachingSessions([session({ self: true })]);
    expect(read).toMatchObject({ self: true, about: COACHING_SESSION.about, kind: "next-step" });
    expect(read).not.toHaveProperty("who");
    expect(read).not.toHaveProperty("whoMemberId");
    expect(read).not.toHaveProperty("agreementId");
  });

  it("keeps self as stored: anything but true is a person session", () => {
    expect(readCoachingSessions([session({ self: "yes" })])[0].self).toBe(false);
  });

  it("keeps OSKAR's scale and Clean Language's words only on their own models", () => {
    const [grow] = readCoachingSessions([session()]);
    expect(grow).not.toHaveProperty("scale");
    expect(grow).not.toHaveProperty("words");
    const [oskar] = readCoachingSessions([
      session({ model: "oskar", scale: { now: 4, wanted: 11 } }),
    ]);
    expect(oskar.scale).toEqual({ now: 4 });
    expect(oskar).not.toHaveProperty("words");
    const words = Array.from({ length: COACHING_MAX.words + 2 }, (_, i) => `w${i}`);
    const [clean] = readCoachingSessions([session({ model: "clean", words: [...words, "", 3] })]);
    expect(clean.words).toEqual(words.slice(0, COACHING_MAX.words));
    expect(clean).not.toHaveProperty("scale");
  });

  it("repairs the rest: status, title, sections and day", () => {
    const long = "x".repeat(COACHING_MAX.long + 10);
    const [read] = readCoachingSessions([
      session({
        status: "paused",
        doneAt: LATER,
        title: undefined,
        date: undefined,
        sections: {
          will: [
            {
              id: "w1",
              text: long,
              due: "2026-02-30",
              sentTo: [{ route: "nowhere", targetId: "x", at: AT }],
            },
            { id: "", text: "no id" },
            { text: "no id at all" },
          ],
          "Bad Key": [{ id: "b1", text: "dropped" }],
          goal: "not a list",
        },
      }),
    ]);
    expect(read.status).toBe("open");
    expect(read).not.toHaveProperty("doneAt");
    expect(read.title).toBe("");
    expect(read.date).toBe(AT.slice(0, 10));
    expect(read.sections).toEqual({ will: [{ id: "w1", text: long.slice(0, COACHING_MAX.long) }] });
  });

  it("caps each step's lines", () => {
    const lines = Array.from({ length: TOOL_LIST_MAX.sectionItems + 5 }, (_, i) => ({
      id: `l${i}`,
      text: "A line",
    }));
    const [read] = readCoachingSessions([session({ sections: { goal: lines } })]);
    expect(read.sections.goal).toHaveLength(TOOL_LIST_MAX.sectionItems);
  });

  it("cuts text to its caps without splitting a character", () => {
    const title = `${"x".repeat(COACHING_MAX.title - 1)}😀`;
    const [read] = readCoachingSessions([session({ title })]) as CoachingSession[];
    expect(read.title).toBe("x".repeat(COACHING_MAX.title - 1));
  });
});

describe("readCoachingAgreements", () => {
  it("keeps a full agreement", () => {
    expect(readCoachingAgreements([COACHING_AGREEMENT])).toEqual([COACHING_AGREEMENT]);
  });

  it("always has the coach and the coachee, each role once, a sponsor only when there is one", () => {
    const [read] = readCoachingAgreements([
      {
        ...COACHING_AGREEMENT,
        parties: [
          { role: "coachee", name: "Ana" },
          { role: "coachee", name: "Bo" },
          { role: "boss", name: "Cy" },
        ],
      },
    ]);
    expect(read.parties).toEqual([{ role: "coach" }, { role: "coachee", name: "Ana" }]);
  });

  it("keeps the newest reviews, oldest first, and repairs the status", () => {
    const reviews = Array.from({ length: COACHING_MAX.reviews + 3 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
      note: `Review ${i}`,
    }));
    const [read] = readCoachingAgreements([
      {
        ...COACHING_AGREEMENT,
        status: "signed",
        reviews: [...reviews].reverse().concat([{ at: "x" }]),
      },
    ]);
    expect(read.status).toBe("draft");
    expect(read.reviews).toEqual(reviews.slice(-COACHING_MAX.reviews));
  });

  it("drops a row with no id", () => {
    expect(readCoachingAgreements([{ ...COACHING_AGREEMENT, id: undefined }])).toEqual([]);
  });
});

describe("readStanceReadings", () => {
  const self = { id: "stance_2", date: "2026-11-28", source: "self", createdAt: AT };

  it("keeps a team reading's totals and answers", () => {
    expect(readStanceReadings([STANCE_READING])).toEqual([STANCE_READING]);
  });

  it("keeps a self reading only when its points add up to 20", () => {
    expect(readStanceReadings([{ ...self, points: { coach: 12, mentor: 8 } }])[0].points).toEqual({
      coach: 12,
      mentor: 8,
    });
    expect(readStanceReadings([{ ...self, points: { coach: 12, mentor: 7 } }])).toEqual([]);
    expect(
      readStanceReadings([{ ...self, points: { coach: 12, mentor: 8, nope: 3 } }])
    ).toHaveLength(1);
  });

  it("drops unknown stances, bad numbers and an unknown source", () => {
    const [read] = readStanceReadings([
      { ...STANCE_READING, points: { coach: 2.5, facilitator: 4, boss: 9, mentor: -1 } },
    ]);
    expect(read.points).toEqual({ facilitator: 4 });
    expect(readStanceReadings([{ ...STANCE_READING, source: "room" }])).toEqual([]);
    expect(
      readStanceReadings([{ ...self, answers: 4, points: { coach: 20 } }])[0]
    ).not.toHaveProperty("answers");
  });
});

describe("readPracticePlans", () => {
  it("keeps a full plan", () => {
    expect(readPracticePlans([PRACTICE_PLAN])).toEqual([PRACTICE_PLAN]);
  });

  it("repairs enums, counts and takeaways, and never keeps a talk", () => {
    const [read] = readPracticePlans([
      {
        ...PRACTICE_PLAN,
        stance: "angry",
        push: "brutal",
        practices: -2,
        talk: [{ role: "coach", text: "Hello" }],
        takeaways: [
          { id: "t1", kind: "opener", text: "Keep" },
          { id: "t2", kind: "joke", text: "Unknown kind" },
          { id: "t3", kind: "note", text: "" },
          ...Array.from({ length: COACHING_MAX.takeaways + 2 }, (_, i) => ({
            id: `x${i}`,
            kind: "note",
            text: "More",
          })),
        ],
      },
    ]);
    expect(read.stance).toBe("calm");
    expect(read.push).toBe("realistic");
    expect(read.practices).toBe(0);
    expect(read).not.toHaveProperty("talk");
    expect(read.takeaways).toHaveLength(COACHING_MAX.takeaways);
    expect(read.takeaways[0]).toEqual({ id: "t1", kind: "opener", text: "Keep" });
  });
});
