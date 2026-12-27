// @vitest-environment node
/**
 * The dot game: its three rules in our words, the round labels, notes a
 * minute and the takeaway, and the round form's checks.
 */

import { describe, expect, it } from "vitest";
import {
  dotRoundLabel,
  dotRoundLine,
  dotRuleText,
  dotsTakeaway,
  emptyDotDraft,
  notesAMinute,
  validateDotRound,
} from "@/lib/flow-games/dots";
import type { DotRound } from "@/lib/flow-games/state";

const round = (over: Partial<DotRound> = {}): DotRound => ({
  n: 1,
  rule: "push",
  batch: 5,
  minutes: 3,
  done: 5,
  inProgress: 12,
  rejected: 2,
  ...over,
});

describe("the rules", () => {
  it("says each rule with its batch or limit", () => {
    expect(dotRuleText({ rule: "push", batch: 4 })).toBe(
      "Push in batches: each station finishes a batch of 4 notes, then passes them on"
    );
    expect(dotRuleText({ rule: "single" })).toBe(
      "One at a time: pass each note on as soon as it's done"
    );
    expect(dotRuleText({ rule: "pull", wip: 1 })).toBe(
      "Pull with a limit: start a note only when the next station has room, at most 1 waiting"
    );
  });

  it("labels a round by its fixed rule name, never typed words", () => {
    expect(dotRoundLabel(round({ n: 2, rule: "single" }))).toBe("Round 2: one at a time");
    expect(dotRoundLabel(round({ rule: "pull" }))).toBe("Round 1: pull with a limit");
  });
});

describe("what a round shows", () => {
  it("counts notes a minute and the rest", () => {
    expect(notesAMinute(round())).toBe(1.7);
    expect(dotRoundLine(round())).toBe("1.7 notes a minute, 12 left in progress, 2 rejected");
    expect(dotRoundLine(round({ done: 3 }))).toBe(
      "1 note a minute, 12 left in progress, 2 rejected"
    );
  });

  it("compares the best round with round 1", () => {
    const rounds = [
      round(),
      round({ n: 2, rule: "single", done: 9, inProgress: 6, rejected: 1 }),
      round({ n: 3, rule: "pull", wip: 2, done: 13, inProgress: 3, rejected: 0 }),
    ];
    expect(dotsTakeaway(rounds)).toBe(
      "Round 3 (pull with a limit) finished 4.3 notes a minute against 1.7 in round 1, and left 3 in progress instead of 12."
    );
    expect(dotsTakeaway([round()])).toBe("");
    expect(dotsTakeaway([round({ done: 9 }), round({ n: 2, done: 3 })])).toMatch(
      /^Round 1 \(push in batches\) still finished the most/
    );
  });

  it("names every round that ties for the most, and none when no note was finished", () => {
    const tie = [round({ done: 6 }), round({ n: 2, done: 6 }), round({ n: 3, done: 3 })];
    expect(dotsTakeaway(tie)).toBe("Rounds 1 and 2 finished the most: 2 notes a minute each.");
    expect(dotsTakeaway([round({ done: 3 }), ...[2, 3].map((n) => round({ n, done: 6 }))])).toBe(
      "Rounds 2 and 3 finished the most: 2 notes a minute each, against 1 in round 1."
    );
    expect(dotsTakeaway([round({ done: 0 }), round({ n: 2, done: 0 })])).toBe(
      "No round has finished a note yet."
    );
  });
});

describe("validateDotRound", () => {
  const filled = { ...emptyDotDraft("pull"), done: "7", inProgress: "4", rejected: "0" };

  it("keeps the rule's own setting and the counts", () => {
    expect(validateDotRound({ ...filled, note: "  Station 3   waited " })).toEqual({
      ok: true,
      values: {
        rule: "pull",
        wip: 2,
        minutes: 3,
        done: 7,
        inProgress: 4,
        rejected: 0,
        note: "Station 3 waited",
      },
    });
    expect(validateDotRound({ ...filled, rule: "push", batch: "4" })).toMatchObject({
      ok: true,
      values: { rule: "push", batch: 4 },
    });
  });

  it("refuses blank counts, settings out of range and a long note", () => {
    const v = validateDotRound({
      ...emptyDotDraft("push"),
      batch: "30",
      minutes: "0",
      note: "x".repeat(141),
    });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(Object.keys(v.errors).sort()).toEqual(
      ["batch", "done", "inProgress", "minutes", "note", "rejected"].sort()
    );
    expect(validateDotRound({ ...filled, wip: "11" })).toMatchObject({ ok: false });
    expect(validateDotRound({ ...filled, done: "1000" })).toMatchObject({ ok: false });
  });
});
