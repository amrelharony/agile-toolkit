// @vitest-environment node
/**
 * Feedback Studio's stored data (lib/feedback-studio/state): the reader
 * every page, verb and import goes through. Bad, foreign and oversized
 * rows are dropped or cut, `invited` is kept in 5–50, `asked` stays on
 * colleague asks only and `sharedAt` on asks about you only, dates that
 * aren't real go, the newest 40 notes and 30 asks are kept, and the whole
 * store at its caps fits the synced row in 3-byte text.
 */

import { describe, expect, it } from "vitest";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";
import {
  FEEDBACK_FOR_MAX,
  FEEDBACK_MODEL_DEFS,
  FEEDBACK_PART_MAX,
} from "@/lib/feedback-studio/models";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_ROLES,
  FEEDBACK_ROLE_INSTRUMENT,
  FEEDBACK_STUDIO_STORE_KEY,
  feedbackStateFits,
  feedbackStudioOverCap,
  normalizeFeedbackStudioState,
  prependWithin,
  readFeedbackAsk,
  readFeedbackNote,
  roleOfInstrument,
} from "@/lib/feedback-studio/state";

const AT = "2026-11-20T09:00:00.000Z";
const note = (over: Record<string, unknown> = {}) => ({
  id: "fbn_1",
  model: "sbi",
  kind: "change",
  parts: { situation: "In standup", behaviour: "you spoke over Lee", impact: "we lost a blocker" },
  status: "draft",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const ask = (over: Record<string, unknown> = {}) => ({
  id: "fbask_1",
  about: "me",
  subject: "Alex (Scrum Master)",
  role: "scrum-master",
  instrumentId: "feedback-scrum-master",
  version: 1,
  invited: 7,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("the store's key and roles", () => {
  it("lives under agile-toolkit:feedback-studio, with one statement set per role", () => {
    expect(FEEDBACK_STUDIO_STORE_KEY).toBe("agile-toolkit:feedback-studio");
    expect(FEEDBACK_ROLES).toEqual([
      "scrum-master",
      "product-owner",
      "lead",
      "teammate",
      "general",
    ]);
    for (const r of FEEDBACK_ROLES) expect(roleOfInstrument(FEEDBACK_ROLE_INSTRUMENT[r])).toBe(r);
    expect(roleOfInstrument("_sample")).toBeUndefined();
  });
});

describe("readFeedbackNote", () => {
  it("keeps a good note as it is", () => {
    expect(readFeedbackNote(note())).toEqual(note());
  });

  it("drops a note without an id or a known model", () => {
    expect(readFeedbackNote(note({ id: 3 }))).toBeNull();
    expect(readFeedbackNote(note({ model: "praise" }))).toBeNull();
    expect(readFeedbackNote(null)).toBeNull();
    expect(readFeedbackNote([note()])).toBeNull();
  });

  it("drops unknown parts, cuts texts to their caps and keeps a given day only when given", () => {
    const n = readFeedbackNote(
      note({
        parts: { situation: "x".repeat(900), seen: "a Wrap part", impact: 4, behaviour: "  " },
        for: "L".repeat(300),
        status: "given",
        givenOn: "2026-02-30",
      })
    )!;
    expect(Object.keys(n.parts)).toEqual(["situation"]);
    expect(n.parts.situation).toHaveLength(FEEDBACK_PART_MAX);
    expect(n.for).toHaveLength(FEEDBACK_FOR_MAX);
    expect(n.status).toBe("given");
    expect(n.givenOn).toBeUndefined();
    expect(
      readFeedbackNote(note({ status: "draft", givenOn: "2026-11-02" }))!.givenOn
    ).toBeUndefined();
    expect(readFeedbackNote(note({ status: "given", givenOn: "2026-11-02" }))!.givenOn).toBe(
      "2026-11-02"
    );
  });

  it("reads an unknown kind as something to change and a bad time as none", () => {
    const n = readFeedbackNote(note({ kind: "praise", createdAt: "yesterday", updatedAt: 5 }))!;
    expect(n.kind).toBe("change");
    expect(n.createdAt).toBe("");
    expect(n.updatedAt).toBe("");
  });
});

describe("readFeedbackAsk", () => {
  it("keeps a good ask as it is", () => {
    expect(readFeedbackAsk(ask())).toEqual(ask());
  });

  it("drops an ask with an unknown role, another tool's check, no subject or a bad about", () => {
    expect(readFeedbackAsk(ask({ role: "boss" }))).toBeNull();
    expect(readFeedbackAsk(ask({ instrumentId: "_sample" }))).toBeNull();
    expect(readFeedbackAsk(ask({ instrumentId: "nope" }))).toBeNull();
    expect(readFeedbackAsk(ask({ subject: "   " }))).toBeNull();
    expect(readFeedbackAsk(ask({ about: "everyone" }))).toBeNull();
    expect(readFeedbackAsk(ask({ id: "x".repeat(41) }))).toBeNull();
  });

  it("keeps invited in 5–50 and the version within the check's", () => {
    expect(readFeedbackAsk(ask({ invited: 2 }))!.invited).toBe(5);
    expect(readFeedbackAsk(ask({ invited: 400 }))!.invited).toBe(50);
    expect(readFeedbackAsk(ask({ invited: "seven" }))!.invited).toBe(5);
    expect(readFeedbackAsk(ask({ version: 9 }))!.version).toBe(1);
    expect(readFeedbackAsk(ask({ version: 0 }))!.version).toBe(1);
  });

  it("keeps asked on colleague asks only and sharedAt on asks about you only", () => {
    expect(readFeedbackAsk(ask({ about: "me", asked: true }))!.asked).toBeUndefined();
    expect(readFeedbackAsk(ask({ about: "colleague", asked: true }))!.asked).toBe(true);
    expect(readFeedbackAsk(ask({ about: "colleague", asked: "yes" }))!.asked).toBeUndefined();
    expect(readFeedbackAsk(ask({ about: "me", sharedAt: AT }))!.sharedAt).toBe(AT);
    expect(readFeedbackAsk(ask({ about: "colleague", sharedAt: AT }))!.sharedAt).toBeUndefined();
  });

  it("drops dates that aren't real and cuts the plan", () => {
    const a = readFeedbackAsk(ask({ askedAt: "soon", plan: "p".repeat(900) }))!;
    expect(a.askedAt).toBeUndefined();
    expect(a.plan).toHaveLength(FEEDBACK_LIMITS.plan);
  });
});

describe("normalizeFeedbackStudioState", () => {
  it("reads anything as the store's shape", () => {
    expect(normalizeFeedbackStudioState(null)).toEqual({ notes: [], asks: [] });
    expect(normalizeFeedbackStudioState({ notes: "x", asks: {} })).toEqual({ notes: [], asks: [] });
  });

  it("keeps each id once, newest first, and the newest 40 notes and 30 asks", () => {
    const at = (i: number) => new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
    const notes = Array.from({ length: 45 }, (_, i) => note({ id: `n${i}`, createdAt: at(i) }));
    const asks = Array.from({ length: 33 }, (_, i) => ask({ id: `a${i}`, createdAt: at(i) }));
    const s = normalizeFeedbackStudioState({
      notes: [...notes, note({ id: "n44", createdAt: at(99) })],
      asks,
    });
    expect(s.notes).toHaveLength(40);
    expect(s.notes[0].id).toBe("n44");
    expect(s.notes.filter((n) => n.id === "n44")).toHaveLength(1);
    expect(s.notes[39].id).toBe("n5");
    expect(s.asks).toHaveLength(30);
    expect(s.asks[0].id).toBe("a32");
  });

  it("fits the synced row at its caps in 3-byte text", () => {
    const big = "€".repeat(FEEDBACK_PART_MAX);
    const s = normalizeFeedbackStudioState({
      notes: Array.from({ length: 40 }, (_, i) =>
        note({
          id: `fbn_${String(i).padStart(8, "0")}`,
          model: "wrap",
          for: "€".repeat(FEEDBACK_FOR_MAX),
          forMemberId: `member_${"x".repeat(50)}`,
          parts: Object.fromEntries(FEEDBACK_MODEL_DEFS.wrap.parts.map((p) => [p.id, big])),
        })
      ),
      asks: Array.from({ length: 30 }, (_, i) =>
        ask({
          id: `fbask_${String(i).padStart(8, "0")}`,
          about: "colleague",
          asked: true,
          subject: "€".repeat(FEEDBACK_LIMITS.subject),
          subjectMemberId: `member_${"x".repeat(50)}`,
          plan: "€".repeat(FEEDBACK_LIMITS.plan),
          askedAt: AT,
        })
      ),
    });
    expect(s.notes).toHaveLength(40);
    expect(s.asks).toHaveLength(30);
    expect(jsonBytes(s)).toBeLessThanOrEqual(USER_STATE_BLOB_MAX_BYTES);
    expect(feedbackStateFits(s)).toBe(true);
  });
});

describe("the lists' caps on a write", () => {
  it("says when a value holds more readable notes or asks than the store keeps", () => {
    const notes = (n: number) => Array.from({ length: n }, (_, i) => note({ id: `n${i}` }));
    const asks = (n: number) => Array.from({ length: n }, (_, i) => ask({ id: `a${i}` }));
    expect(feedbackStudioOverCap({ notes: notes(40), asks: asks(30) })).toBe(false);
    expect(feedbackStudioOverCap({ notes: notes(41), asks: [] })).toBe(true);
    expect(feedbackStudioOverCap({ notes: [], asks: asks(31) })).toBe(true);
    // Repeated ids and unreadable rows aren't counted.
    expect(
      feedbackStudioOverCap({ notes: [...notes(40), note({ id: "n0" }), { id: "x" }], asks: [] })
    ).toBe(false);
    expect(feedbackStudioOverCap(null)).toBe(false);
  });

  it("puts rows in front only while they fit, each id once", () => {
    const list = [{ id: "a" }, { id: "b" }];
    expect(prependWithin(list, [{ id: "x" }, { id: "a" }], 3)).toEqual([
      { id: "x" },
      { id: "a" },
      { id: "b" },
    ]);
    expect(prependWithin(list, [{ id: "x" }, { id: "y" }], 3)).toBeNull();
    expect(prependWithin(list, [], 2)).toEqual(list);
  });
});
