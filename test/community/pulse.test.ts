// @vitest-environment node
/**
 * The community pulse (lib/community/pulse): five statements of our own on
 * an agreement scale; the round names the community it was opened on; a
 * revealed round becomes totals only, nothing when a statement was held
 * back; means hold back under 3 answers; a change shows only when both
 * pulses had 3 answers; the cap drops the oldest and Undo brings it back.
 */

import { describe, expect, it } from "vitest";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  COMMUNITY_PULSE_QUESTIONS,
  PULSE_ID_RE,
  PULSE_MIN_N,
  communityFromRoundId,
  orderedPulses,
  pulseFromResult,
  pulseLines,
  pulseMoves,
  pulseRound,
  pulseRoundId,
  withPulse,
  withoutPulse,
} from "@/lib/community/pulse";
import { ID_RE } from "@/lib/realtime/vote-room/wire";
import { questionnaireProblem } from "@/lib/realtime/vote-room/protocol";
import { COMMUNITY_PULSE_LINE } from "@/lib/site/community-disclosure";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  type CommunityPulse,
  type PracticeCommunity,
} from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";
const counts = (c: number[]) =>
  Object.fromEntries(
    COMMUNITY_PULSE_QUESTION_IDS.map((q) => [q, [...c]])
  ) as CommunityPulse["counts"];
const pulse = (id: string, at: string, c: number[], responses = 7): CommunityPulse => ({
  id,
  at,
  source: "room",
  responses,
  counts: counts(c),
});

describe("the round", () => {
  it("asks the five statements, every one, and names its community", () => {
    expect(Object.keys(COMMUNITY_PULSE_QUESTIONS)).toEqual([...COMMUNITY_PULSE_QUESTION_IDS]);
    const round = pulseRound({ id: "cop_ab12", name: "  Testing   guild " });
    expect(round).not.toBeNull();
    if (!round) return;
    expect(round.minN).toBe(MIN_SAMPLE.anonymous);
    expect(round.questionnaire.title).toBe("Community pulse: Testing guild");
    expect(round.questionnaire.questions.map((q) => q.id)).toEqual([
      ...COMMUNITY_PULSE_QUESTION_IDS,
    ]);
    expect(round.questionnaire.questions.every((q) => !q.optional)).toBe(true);
    expect(round.questionnaire.scale.points.map((p) => p.value)).toEqual([1, 2, 3, 4, 5]);
    expect(questionnaireProblem(round.questionnaire)).toBeNull();
    expect(communityFromRoundId(round.questionnaire.id)).toBe("cop_ab12");
    expect(communityFromRoundId("qv:poll")).toBeNull();
    expect(PULSE_ID_RE.source).toBe(ID_RE.source);
  });

  it("cuts a long name to the kit's title cap, and refuses an id it can't carry", () => {
    expect(pulseRound({ id: "cop_1", name: "x".repeat(300) })?.questionnaire.title).toHaveLength(
      120
    );
    expect(pulseRoundId("bad id")).toBeNull();
    expect(pulseRound({ id: "x".repeat(60), name: "G" })).toBeNull();
  });

  it("says it shows from 3 answers", () => {
    expect(PULSE_MIN_N).toBe(3);
    expect(COMMUNITY_PULSE_LINE).toContain("at least 3 people");
  });
});

describe("saving and reading pulses", () => {
  const result = (distribution: number[] | null, source: "live" | "facilitator" = "live") => ({
    ballots: 6,
    source,
    questions: COMMUNITY_PULSE_QUESTION_IDS.map((id) => ({
      id,
      text: "",
      responses: 6,
      distribution,
    })),
  });

  it("keeps the totals of a revealed round, nothing when any statement was held back", () => {
    expect(pulseFromResult(result([0, 1, 2, 2, 1]), "p1", "2026-11-20")).toEqual({
      id: "p1",
      at: "2026-11-20",
      source: "room",
      responses: 6,
      counts: counts([0, 1, 2, 2, 1]),
    });
    expect(pulseFromResult(result([0, 1, 2, 2, 1], "facilitator"), "p", "2026-11-20")?.source).toBe(
      "count"
    );
    expect(pulseFromResult(result(null), "p", "2026-11-20")).toBeNull();
  });

  it("holds a mean back under 3 answers", () => {
    const lines = pulseLines(pulse("p", "2026-11-20", [0, 0, 1, 1, 0]));
    expect(lines.every((l) => l.mean === null && l.answers === 2)).toBe(true);
    expect(pulseLines(pulse("p", "2026-11-20", [0, 1, 2, 2, 2]))[0].mean).toBe(3.7);
  });

  it("compares two pulses only when both had 3 answers", () => {
    const before = { ...pulse("a", "2026-09-01", [0, 1, 2, 2, 2]) };
    const after = { ...pulse("b", "2026-11-01", [0, 2, 3, 1, 1]) };
    const moves = pulseMoves(before, after, 12);
    expect(moves?.[0]).toMatchObject({
      from: 3.7,
      to: 3.1,
      change: -0.6,
      answers: [7, 7],
      clear: false,
    });
    expect(pulseMoves({ ...before, responses: 2 }, after, 12)).toBeNull();
    expect(orderedPulses({ pulses: [before, after] }).map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("calls a move clear, up or down, only past what who answered explains", () => {
    const clear = (a: number[], b: number[], members = 12) =>
      pulseMoves(pulse("a", "2026-09-01", a), pulse("b", "2026-11-01", b), members)![0].clear;
    expect(clear([0, 0, 0, 7, 0], [0, 0, 7, 0, 0])).toBe(true);
    expect(clear([0, 0, 7, 0, 0], [0, 0, 0, 7, 0])).toBe(true);
    expect(clear([0, 0, 0, 3, 0], [0, 0, 3, 0, 0])).toBe(false);
    expect(clear([0, 1, 2, 2, 2], [1, 3, 2, 1, 0])).toBe(true);
    expect(clear([0, 1, 2, 2, 2], [0, 1, 2, 2, 2])).toBe(false);
    // All seven members answered both times: whatever moved, they moved it.
    expect(clear([0, 1, 2, 2, 2], [0, 2, 3, 1, 1])).toBe(false);
    expect(clear([0, 1, 2, 2, 2], [0, 2, 3, 1, 1], 7)).toBe(true);
    // No members listed: nothing says that everyone answered.
    expect(clear([0, 1, 2, 2, 2], [0, 2, 3, 1, 1], 0)).toBe(false);
  });

  it("keeps the cap, dropping the oldest, and Undo brings it back", () => {
    const c = {
      id: "cop_1",
      pulses: [
        pulse("a", "2026-01-01", [1, 1, 1, 1, 1]),
        pulse("b", "2026-02-01", [1, 1, 1, 1, 1]),
      ],
    } as PracticeCommunity;
    const saved = withPulse(c, pulse("c", "2026-03-01", [1, 1, 1, 1, 1]), 2, AT);
    expect(saved.community.pulses?.map((p) => p.id)).toEqual(["b", "c"]);
    expect(saved.dropped.map((p) => p.id)).toEqual(["a"]);
    expect(
      withoutPulse(saved.community, "c", saved.dropped, 2, AT).pulses?.map((p) => p.id)
    ).toEqual(["a", "b"]);
  });
});
