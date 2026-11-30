// @vitest-environment node
/**
 * Feedback Studio's notes and asks as plans (lib/feedback-studio/asks), the
 * page's and the verbs' one set of rules: validateNote/planNote (required
 * parts, caps, the 40-note cap, an edit keeping status), validateAsk/
 * planAsk (the colleague tick, the 5–50 floor, the 30-round cap), the
 * round's title on phones at 120 characters, the neutral row names, the
 * ways left once a round was asked, its status, and the warning for asking
 * the same people again within 14 days (examples never count).
 */

import { describe, expect, it } from "vitest";
import {
  ASKS_FULL,
  NOTES_FULL,
  askStatus,
  askedRecentlyText,
  audienceFor,
  daysBetween,
  planAsk,
  planNote,
  recentAskFor,
  roundNameFor,
  roundTitle,
  utcDayOf,
  validateAsk,
  validateNote,
  waysFor,
} from "@/lib/feedback-studio/asks";
import {
  FEEDBACK_ROLES,
  FEEDBACK_ROLE_INSTRUMENT,
  type FeedbackAsk,
  type FeedbackNote,
  type FeedbackStudioState,
} from "@/lib/feedback-studio/state";
import { instrumentMeta } from "@/lib/assessments/catalog";
import { exampleId } from "@/lib/utils/example-id";

const NOW = "2026-11-30T10:00:00.000Z";
const EMPTY: FeedbackStudioState = { notes: [], asks: [] };
const sbi = {
  situation: "In standup",
  behaviour: "you spoke over Lee",
  impact: "we missed a blocker",
};

const ask = (over: Partial<FeedbackAsk> = {}): FeedbackAsk => ({
  id: "fbask_a",
  about: "me",
  subject: "Alex (Scrum Master)",
  role: "scrum-master",
  instrumentId: "feedback-scrum-master",
  version: 1,
  invited: 7,
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});

describe("notes", () => {
  it("asks for each required part and holds the caps", () => {
    expect(validateNote({ model: "sbi", kind: "change", parts: sbi })).toEqual({});
    expect(validateNote({ model: "sbi", kind: "change", parts: { situation: "x" } })).toEqual({
      behaviour: "Fill in What they did.",
      impact: "Fill in Impact.",
    });
    expect(
      validateNote({ model: "sbi", kind: "change", parts: { ...sbi, impact: "x".repeat(501) } })
        .impact
    ).toBe("Keep it to 500 characters.");
    expect(
      validateNote({ model: "sbi", kind: "change", for: "L".repeat(121), parts: sbi }).for
    ).toBe("Keep the name to 120 characters.");
  });

  it("saves a new note at the top as a draft, its parts trimmed and empty ones left out", () => {
    const p = planNote(
      EMPTY,
      { model: "sbi", kind: "change", for: " Lee ", parts: { ...sbi, next: "   " } },
      "fbn_1",
      NOW,
      { create: true }
    );
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.created).toBe(true);
    expect(p.note).toEqual({
      id: "fbn_1",
      model: "sbi",
      kind: "change",
      for: "Lee",
      parts: sbi,
      status: "draft",
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(p.state.notes).toEqual([p.note]);
  });

  it("keeps an edited note's status, day given and when it was made", () => {
    const given: FeedbackNote = {
      id: "fbn_1",
      model: "sbi",
      kind: "keep",
      parts: sbi,
      status: "given",
      givenOn: "2026-11-20",
      createdAt: "2026-11-19T09:00:00.000Z",
      updatedAt: "2026-11-20T09:00:00.000Z",
    };
    const p = planNote(
      { notes: [given], asks: [] },
      { model: "sbi", kind: "keep", parts: { ...sbi, impact: "we caught the blocker" } },
      "fbn_1",
      NOW,
      { create: false }
    );
    expect(p.ok && p.note).toMatchObject({
      status: "given",
      givenOn: "2026-11-20",
      createdAt: "2026-11-19T09:00:00.000Z",
      updatedAt: NOW,
    });
    expect(p.ok && p.created).toBe(false);
  });

  it("refuses a missing part, a 41st note and an edit of a note that has gone", () => {
    expect(
      planNote(EMPTY, { model: "coin", kind: "change", parts: {} }, "x", NOW, { create: true })
    ).toMatchObject({ ok: false, code: "missing", reason: "Fill in Context." });
    const full: FeedbackStudioState = {
      asks: [],
      notes: Array.from({ length: 40 }, (_, i) => ({
        id: `n${i}`,
        model: "sbi" as const,
        kind: "change" as const,
        parts: sbi,
        status: "draft" as const,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    };
    expect(
      planNote(full, { model: "sbi", kind: "change", parts: sbi }, "n99", NOW, { create: true })
    ).toEqual({ ok: false, code: "full", reason: NOTES_FULL });
    expect(NOTES_FULL).toBe(
      "You have 40 notes, the most this keeps. Remove one you've given to make room."
    );
    expect(
      planNote(EMPTY, { model: "sbi", kind: "change", parts: sbi }, "gone", NOW, { create: false })
    ).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("asks", () => {
  it("needs a subject, the colleague's tick and 5 to 50 people", () => {
    expect(validateAsk({ about: "me", subject: "Alex", role: "lead", invited: 6 }).codes).toEqual(
      []
    );
    expect(
      validateAsk({ about: "me", subject: " ", role: "lead", invited: 6 }).errors.subject
    ).toBe("Say how the room will see you.");
    const colleague = validateAsk({
      about: "colleague",
      subject: "Priya",
      role: "teammate",
      invited: 6,
    });
    expect(colleague.codes).toEqual(["not_asked"]);
    expect(colleague.errors.asked).toBe("Tick that Priya asked for this.");
    expect(
      validateAsk({ about: "me", subject: "Alex", role: "lead", invited: 4 }).errors.invited
    ).toBe("Ask at least 5 people: with fewer, one person's answers could show in the totals.");
    expect(validateAsk({ about: "me", subject: "Alex", role: "lead", invited: 51 }).codes).toEqual([
      "too_many_invited",
    ]);
    expect(
      validateAsk({ about: "me", subject: "Alex", role: "lead", invited: Number.NaN }).codes
    ).toEqual(["too_few_invited"]);
    expect(
      validateAsk({ about: "me", subject: "Alex", role: "toString" as never, invited: 6 }).codes
    ).toEqual(["unknown_role"]);
  });

  it("sets up an ask on the role's statement set, at the top", () => {
    const p = planAsk(
      EMPTY,
      {
        about: "colleague",
        subject: " Priya ",
        subjectMemberId: "m1",
        role: "teammate",
        invited: 6,
        asked: true,
      },
      "fbask_new",
      NOW
    );
    expect(p).toMatchObject({
      ok: true,
      ask: {
        id: "fbask_new",
        about: "colleague",
        subject: "Priya",
        subjectMemberId: "m1",
        role: "teammate",
        instrumentId: "feedback-teammate",
        version: 1,
        asked: true,
        invited: 6,
      },
    });
    const full = { notes: [], asks: Array.from({ length: 30 }, (_, i) => ask({ id: `a${i}` })) };
    expect(
      planAsk(full, { about: "me", subject: "Alex", role: "lead", invited: 6 }, "x", NOW)
    ).toEqual({
      ok: false,
      code: "full",
      reason: ASKS_FULL,
    });
    expect(
      planAsk(EMPTY, { about: "colleague", subject: "Priya", role: "lead", invited: 6 }, "x", NOW)
    ).toEqual({
      ok: false,
      code: "not_asked",
      reason: "Tick that Priya asked for this.",
    });
  });

  it("maps every role to a catalog check of Feedback Studio's", () => {
    for (const r of FEEDBACK_ROLES) {
      expect(instrumentMeta(FEEDBACK_ROLE_INSTRUMENT[r])?.toolId, r).toBe("feedback-studio");
    }
  });

  it("titles the round with how many were asked, cut to 120 characters", () => {
    expect(roundTitle({ subject: "Alex (Scrum Master)", invited: 7 })).toBe(
      "Feedback for Alex (Scrum Master): 7 people asked"
    );
    const long = roundTitle({ subject: "A".repeat(120), invited: 12 });
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith(": 12 people asked")).toBe(true);
  });

  it("names saved rows from the role, never a person, and picks their audience", () => {
    expect(roundNameFor({ about: "me", role: "scrum-master" }, "others")).toBe(
      "Upward feedback (Scrum Master)"
    );
    expect(roundNameFor({ about: "colleague", role: "teammate" }, "others")).toBe(
      "360 feedback (Teammate)"
    );
    expect(roundNameFor({ about: "colleague", role: "general" }, "own")).toBe(
      "Own view (Any role)"
    );
    expect(audienceFor({ about: "me" }, "others")).toBe("team");
    expect(audienceFor({ about: "colleague" }, "others")).toBe("others");
    expect(audienceFor({ about: "me" }, "own")).toBe("self");
  });

  it("offers every way until asked, then only an own view while there is none", () => {
    expect(waysFor({}, false)).toEqual(["room", "device", "self"]);
    expect(waysFor({}, true)).toEqual(["room", "device", "self"]);
    expect(waysFor({ askedAt: NOW }, false)).toEqual(["self"]);
    expect(waysFor({ askedAt: NOW }, true)).toEqual([]);
  });

  it("says where a round stands", () => {
    expect(askStatus({}, false)).toBe("setup");
    expect(askStatus({ askedAt: NOW }, false)).toBe("asked");
    expect(askStatus({ askedAt: NOW }, true)).toBe("saved");
    expect(askStatus({ askedAt: NOW, sharedAt: NOW }, true)).toBe("shared");
  });
});

describe("recentAskFor", () => {
  const today = "2026-11-30";

  it("warns about any round about you asked within 14 days, whatever its subject text", () => {
    const asks = [ask({ id: "a1", subject: "Alex", askedAt: "2026-11-27T10:00:00.000Z" })];
    expect(recentAskFor(asks, { about: "me", subject: "Alex Kim (SM)" }, today)).toMatchObject({
      days: 3,
    });
    expect(recentAskFor(asks, { about: "colleague", subject: "Alex" }, today)).toBeNull();
    const old = [ask({ id: "a1", askedAt: "2026-11-10T10:00:00.000Z" })];
    expect(recentAskFor(old, { about: "me", subject: "Alex" }, today)).toBeNull();
  });

  it("counts days on this browser's own clock, as today is, not by the stored UTC day", () => {
    // Just after local midnight: east of UTC the stored time is still the day before.
    const askedAt = new Date(2026, 10, 27, 0, 30).toISOString();
    expect(
      recentAskFor([ask({ id: "a1", askedAt })], { about: "me", subject: "Alex" }, today)
    ).toMatchObject({ days: 3 });
    // And late in a local evening: west of UTC it is already the day after.
    const late = new Date(2026, 10, 27, 23, 30).toISOString();
    expect(
      recentAskFor([ask({ id: "a1", askedAt: late })], { about: "me", subject: "Alex" }, today)
    ).toMatchObject({ days: 3 });
    // A caller whose today is a UTC day (Amr's verbs over MCP) reads the UTC day.
    const utc = [ask({ id: "a1", askedAt: "2026-11-27T23:30:00.000Z" })];
    expect(
      recentAskFor(utc, { about: "me", subject: "Alex" }, today, undefined, utcDayOf)
    ).toMatchObject({ days: 3 });
  });

  it("matches a colleague by team member, else by name, and never counts an example", () => {
    const asks = [
      ask({
        id: "a1",
        about: "colleague",
        subject: "Priya",
        subjectMemberId: "m1",
        askedAt: "2026-11-29T10:00:00.000Z",
      }),
      ask({
        id: exampleId("x"),
        about: "colleague",
        subject: "Sam",
        askedAt: "2026-11-29T10:00:00.000Z",
      }),
    ];
    expect(
      recentAskFor(asks, { about: "colleague", subject: "P. S.", subjectMemberId: "m1" }, today)
    ).toMatchObject({ days: 1 });
    expect(recentAskFor(asks, { about: "colleague", subject: " priya " }, today)).toMatchObject({
      days: 1,
    });
    expect(recentAskFor(asks, { about: "colleague", subject: "Sam" }, today)).toBeNull();
    expect(recentAskFor(asks, { about: "colleague", subject: "Priya" }, "")).toBeNull();
  });

  it("says it in the approved words, with the plural after 1 and 'today'", () => {
    expect(askedRecentlyText("Alex", 3)).toBe(
      "You asked about Alex 3 days ago. Asking the same people again so soon can show how one person answered."
    );
    expect(askedRecentlyText("Alex", 1)).toContain("You asked about Alex 1 day ago.");
    expect(askedRecentlyText("Alex", 0)).toContain("You asked about Alex today.");
    expect(daysBetween("2026-11-01", "2026-11-30")).toBe(29);
  });
});
