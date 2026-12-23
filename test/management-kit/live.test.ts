// @vitest-environment node
/**
 * lib/management-kit/live.ts — the delegation round on the kit's vote room:
 * the batch (unagreed areas first, 20 by default), the questionnaire the
 * room's own check accepts at its caps, fitted to one message (hints from
 * the last area back, then areas from the end, the rest reported), and the
 * save, which writes totals only and leaves a withheld area's round alone,
 * counting any answered area no longer on the board.
 */

import { describe, expect, it } from "vitest";
import {
  DELEGATION_ROUND_TITLE,
  DELEGATION_SHEET_CHARS,
  LIVE_BATCH_DEFAULT,
  LIVE_BATCH_MAX,
  applyDelegationResult,
  defaultBatch,
  delegationQuestionnaire,
  goneAreas,
} from "@/lib/management-kit/live";
import { delegationMarkdown } from "@/app/(tools)/management-kit/delegation-markdown";
import { DELEGATION_LEVELS } from "@/lib/management-kit/decks";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import {
  VOTE_LIMITS,
  questionnaireProblem,
  toWireQuestionnaire,
  type VoteStateBody,
} from "@/lib/realtime/vote-room/protocol";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { isWithinJsonSize } from "@/lib/realtime/sanitize";
import type { DelegationArea, DelegationBoard } from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";
const LATER = "2026-11-25T09:00:00.000Z";

const area = (id: string, text: string, over: Partial<DelegationArea> = {}): DelegationArea => ({
  id,
  text,
  ...over,
});
const board = (areas: DelegationArea[], id = "dlg_abcdefgh"): DelegationBoard => ({
  id,
  title: "Checkout",
  leader: "Manager",
  team: "Team",
  areas,
  createdAt: AT,
  updatedAt: AT,
});

/** A state as the host sends it, at its largest: every key, acks or results, and the signature. */
function fullState(
  questionnaire: NonNullable<ReturnType<typeof toWireQuestionnaire>>,
  phase: "open" | "revealed"
) {
  const n = questionnaire.questions.length;
  const body: VoteStateBody = {
    v: 1,
    by: "host_00000000000",
    seq: 999_999,
    tool: "management-kit",
    roundId: "round_000001",
    endsAt: Date.parse(AT) + 3 * 3600_000,
    minN: 3,
    questionnaire,
    keys: { sig: "k".repeat(87), ecdh: "e".repeat(87) },
    phase,
    ballots: VOTE_LIMITS.maxBallotsPerRound,
    acks:
      phase === "open"
        ? Array.from({ length: VOTE_LIMITS.maxAcks }, (_, i) => `bid_${String(i).padStart(8, "0")}`)
        : [],
    revealed:
      phase === "revealed"
        ? Array.from({ length: n }, () => ({ responses: 60, distribution: Array(7).fill(60) }))
        : null,
  };
  return { ...body, sig: "x".repeat(86) };
}

describe("the batch", () => {
  it("asks the areas with no level first, then the agreed ones, 20 by default", () => {
    const areas = Array.from({ length: 40 }, (_, i) =>
      area(`a${i}`, `Area ${i}`, i < 5 ? { level: 4 } : {})
    );
    const batch = defaultBatch(board(areas));
    expect(batch).toHaveLength(LIVE_BATCH_DEFAULT);
    expect(batch[0]).toBe("a5");
    expect(batch).not.toContain("a0");
    const few = board([area("a1", "A", { level: 2 }), area("a2", "B")]);
    expect(defaultBatch(few)).toEqual(["a2", "a1"]);
    expect(defaultBatch(board(areas), 99)).toHaveLength(LIVE_BATCH_MAX);
  });
});

describe("the questionnaire", () => {
  it("asks each area on the seven levels, situations as hints, skippable by default", () => {
    const b = board([
      area("area_1", "The release date", { situation: "Marketing wants a date" }),
      area("area_2", "Who joins the team"),
    ]);
    const { questionnaire, left } = delegationQuestionnaire(b, ["area_2", "area_1"]);
    expect(left).toEqual([]);
    expect(questionnaire).toMatchObject({
      id: "dlg:dlg_abcdefgh",
      title: DELEGATION_ROUND_TITLE,
      scale: {
        id: "levels",
        points: DELEGATION_LEVELS.map((l) => ({ value: l.value, label: l.label })),
      },
      questions: [
        { id: "area_1", text: "The release date", hint: "Marketing wants a date", optional: true },
        { id: "area_2", text: "Who joins the team", optional: true },
      ],
    });
    expect(questionnaireProblem(questionnaire!)).toBeNull();
    const strict = delegationQuestionnaire(b, ["area_1"], { optional: false }).questionnaire!;
    expect(strict.questions[0].optional).toBeUndefined();
    expect(delegationQuestionnaire(b, ["missing"]).questionnaire).toBeNull();
    expect(DELEGATION_ROUND_TITLE.length).toBeLessThanOrEqual(VOTE_LIMITS.maxTitleChars);
    for (const l of DELEGATION_LEVELS) {
      expect(l.label.length).toBeLessThanOrEqual(VOTE_LIMITS.maxPointLabelChars);
    }
  });

  it("passes the room's own check at 32 areas, and leaves the rest of a 40-area board for later", () => {
    const areas = Array.from({ length: 40 }, (_, i) => area(`area_${i}`, `Decision area ${i}`));
    const { questionnaire, left } = delegationQuestionnaire(
      board(areas),
      areas.map((a) => a.id)
    );
    expect(questionnaire!.questions).toHaveLength(LIVE_BATCH_MAX);
    expect(left).toEqual(areas.slice(LIVE_BATCH_MAX).map((a) => a.id));
    expect(questionnaireProblem(questionnaire!)).toBeNull();
    for (const q of questionnaire!.questions) expect(q.id).toMatch(ID_RE);
    expect(questionnaire!.id).toMatch(ID_RE);
  });

  it("fits a quote-heavy 32-area board, with 200-character hints, into one full state", () => {
    const quotes = '"'.repeat(200);
    const areas = Array.from({ length: 32 }, (_, i) =>
      area(`area_${String(i).padStart(8, "0")}`, quotes, {
        situation: `${i} ${quotes}`.slice(0, 200),
      })
    );
    const { questionnaire, left } = delegationQuestionnaire(
      board(areas),
      areas.map((a) => a.id)
    );
    const q = questionnaire!;
    expect(JSON.stringify(q).length).toBeLessThanOrEqual(DELEGATION_SHEET_CHARS);
    // Hints went first, from the last area back.
    expect(q.questions.at(-1)!.hint).toBeUndefined();
    expect(q.questions.length + left.length).toBe(32);
    expect(left).toEqual(areas.slice(q.questions.length).map((a) => a.id));
    const wire = toWireQuestionnaire(q);
    expect(wire).not.toBeNull();
    for (const phase of ["open", "revealed"] as const) {
      expect(isWithinJsonSize(fullState(wire!, phase), VOTE_LIMITS.maxPayloadChars)).toBe(true);
    }
  });

  it("drops areas from the end once every hint is gone, and reports them in order", () => {
    // Ids at the reader's 64 characters (an imported board): too big even without hints.
    const quotes = '"'.repeat(200);
    const areas = Array.from({ length: 32 }, (_, i) =>
      area(`a${String(i).padStart(63, "0")}`, quotes, { situation: quotes })
    );
    const { questionnaire, left } = delegationQuestionnaire(
      board(areas),
      areas.map((a) => a.id)
    );
    const q = questionnaire!;
    expect(q.questions.every((x) => x.hint === undefined)).toBe(true);
    expect(left.length).toBeGreaterThan(0);
    expect(left).toEqual(areas.slice(q.questions.length).map((a) => a.id));
    expect(JSON.stringify(q).length).toBeLessThanOrEqual(DELEGATION_SHEET_CHARS);
    for (const phase of ["open", "revealed"] as const) {
      expect(
        isWithinJsonSize(fullState(toWireQuestionnaire(q)!, phase), VOTE_LIMITS.maxPayloadChars)
      ).toBe(true);
    }
  });

  it("drops hints from the last area back before dropping any area", () => {
    const long = "x".repeat(200);
    const areas = Array.from({ length: 32 }, (_, i) =>
      area(`area_${i}`, `${i} ${long}`.slice(0, 200), { situation: `${i} ${'"'.repeat(150)}` })
    );
    const { questionnaire, left } = delegationQuestionnaire(
      board(areas),
      areas.map((a) => a.id)
    );
    expect(left).toEqual([]);
    const hints = questionnaire!.questions.map((x) => x.hint !== undefined);
    // The first areas keep theirs; once one is dropped, every later one is too.
    expect(hints[0]).toBe(true);
    expect(hints.at(-1)).toBe(false);
    expect(hints.indexOf(false)).toBeGreaterThan(0);
    expect(hints.slice(hints.indexOf(false)).every((h) => !h)).toBe(true);
  });
});

describe("saving a round", () => {
  const result = (over: Partial<VoteRoundResult> = {}): VoteRoundResult => ({
    roundId: "round_000001",
    tool: "management-kit",
    questionnaireId: "dlg:dlg_abcdefgh",
    title: DELEGATION_ROUND_TITLE,
    scale: {
      id: "levels",
      points: DELEGATION_LEVELS.map((l) => ({ value: l.value, label: l.label })),
    },
    closedAt: LATER,
    minN: 3,
    ballots: 5,
    source: "live",
    questions: [
      { id: "a1", text: "A", responses: 5, distribution: [0, 0, 1, 3, 1, 0, 0] },
      { id: "a2", text: "B", responses: 2, distribution: null },
    ],
    ...over,
  });
  const old = {
    at: AT,
    source: "facilitator" as const,
    responses: 4,
    counts: [0, 0, 0, 4, 0, 0, 0],
  };

  it("writes each area's totals as its last round, and keeps a withheld area's", () => {
    const b = board([area("a1", "A"), area("a2", "B", { lastRound: old }), area("a3", "C")]);
    const r = applyDelegationResult(b, result(), LATER)!;
    expect(r.applied).toBe(1);
    expect(r.withheld).toBe(1);
    expect(r.board.updatedAt).toBe(LATER);
    expect(r.board.areas[0].lastRound).toEqual({
      at: LATER,
      source: "room",
      responses: 5,
      counts: [0, 0, 1, 3, 1, 0, 0],
    });
    expect(r.board.areas[1].lastRound).toBe(old);
    expect(r.board.areas[2].lastRound).toBeUndefined();
    // Totals only: nothing per person, no names, no member ids.
    expect(Object.keys(r.board.areas[0].lastRound!).sort()).toEqual(
      ["at", "counts", "responses", "source"].sort()
    );
  });

  // T160: a new round wrote over the last one's totals, so a split the team
  // had agreed a level on was gone once the next round came in.
  it("keeps the round it replaces as the round before", () => {
    const b = board([area("a1", "A", { lastRound: old }), area("a2", "B")]);
    const r = applyDelegationResult(b, result(), LATER)!;
    expect(r.board.areas[0].lastRound?.counts).toEqual([0, 0, 1, 3, 1, 0, 0]);
    expect(r.board.areas[0].previousRound).toBe(old);
    expect(r.board.areas[1]).not.toHaveProperty("previousRound");
    // The same round saved again keeps the round before it, not a copy of itself.
    const again = applyDelegationResult(r.board, result(), LATER)!;
    expect(again.board.areas[0].previousRound).toBe(old);
    // The Markdown gives it beside the last round.
    expect(delegationMarkdown(r.board, { today: "2026-11-26" })).toContain(
      "- A: 1:0 2:0 3:1 4:3 5:1 6:0 7:0 (5 answered, 25 Nov 2026); round before: 1:0 2:0 3:0 4:4 5:0 6:0 7:0 (4 answered, 20 Nov 2026)"
    );
  });

  it("stores counted hands as the facilitator's", () => {
    const b = board([area("a1", "A")]);
    const r = applyDelegationResult(b, result({ source: "facilitator" }), LATER)!;
    expect(r.board.areas[0].lastRound?.source).toBe("facilitator");
  });

  it("writes nothing when every area was withheld, or the round was another board's", () => {
    const b = board([area("a1", "A")]);
    const withheld = result({
      questions: [{ id: "a1", text: "A", responses: 2, distribution: null }],
    });
    expect(applyDelegationResult(b, withheld, LATER)).toBeNull();
    expect(applyDelegationResult(b, result({ questionnaireId: "dlg:other" }), LATER)).toBeNull();
    const fiveLevels = result({
      scale: { id: "x", points: [1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) })) },
    });
    expect(applyDelegationResult(b, fiveLevels, LATER)).toBeNull();
  });

  it("counts answered areas that left the board while the room was open", () => {
    // a1 was deleted by Amr or a sync; a2 was withheld anyway.
    const b = board([area("a3", "C")]);
    const r = result({
      questions: [
        { id: "a1", text: "A", responses: 5, distribution: [0, 0, 1, 3, 1, 0, 0] },
        { id: "a2", text: "B", responses: 2, distribution: null },
        { id: "a3", text: "C", responses: 4, distribution: [0, 0, 0, 4, 0, 0, 0] },
      ],
    });
    expect(goneAreas(b, r)).toBe(1);
    expect(applyDelegationResult(b, r, LATER)).toMatchObject({ applied: 1, withheld: 1, gone: 1 });
    // Every answered area gone: nothing to write, and the count says why.
    const none = board([area("a9", "Z")]);
    expect(applyDelegationResult(none, r, LATER)).toBeNull();
    expect(goneAreas(none, r)).toBe(2);
    expect(goneAreas(board([area("a1", "A"), area("a3", "C")]), r)).toBe(0);
  });
});
