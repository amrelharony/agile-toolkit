// @vitest-environment node
/**
 * A round's counts (lib/assessments/counts): from a vote room's result by
 * point value, withheld questions left out, another version refused;
 * sheets folded in; typed-in counts checked; thin statements withheld.
 */

import { describe, expect, it } from "vitest";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import { instrumentMeta } from "@/lib/assessments/catalog";
import {
  addSheet,
  checkCounts,
  countsFromVoteResult,
  countsTotal,
  emptyCounts,
  questionnaireIdOf,
  withheldBelow,
} from "@/lib/assessments/counts";
import type { InstrumentMeta } from "@/lib/assessments/types";
import { SAMPLE, sampleCopy } from "./fixtures";

const META = instrumentMeta("_sample") as InstrumentMeta;

function result(o: Partial<VoteRoundResult> = {}): VoteRoundResult {
  return {
    roundId: "round_000001",
    tool: "team-assessments",
    questionnaireId: "_sample:v2",
    title: "Sample check",
    scale: SAMPLE.scale,
    closedAt: "2026-11-02T10:00:00.000Z",
    minN: 3,
    ballots: 4,
    source: "live",
    questions: [
      { id: "focus-goal", text: "", responses: 4, distribution: [0, 1, 1, 2, 0] },
      { id: "help-ask", text: "", responses: 1, distribution: null },
    ],
    ...o,
  };
}

describe("questionnaireIdOf and emptyCounts", () => {
  it("names a version and zeroes every current statement", () => {
    expect(questionnaireIdOf({ id: "team-stage", version: 3 })).toBe("team-stage:v3");
    const c = emptyCounts(SAMPLE);
    expect(Object.keys(c)).toEqual(SAMPLE.items.map((i) => i.id));
    expect(c["focus-goal"]).toEqual([0, 0, 0, 0, 0]);
    expect(c).not.toHaveProperty("pace-late");
    expect(emptyCounts(META)).toEqual(c);
  });

  it("counts whole answers only", () => {
    expect(countsTotal([1, 2, 0, 3, 0])).toBe(6);
    expect(countsTotal([1, -2, 1.5, Number.NaN, 2])).toBe(3);
    expect(countsTotal(null)).toBe(0);
  });
});

describe("countsFromVoteResult", () => {
  it("maps each count by its point value, and leaves withheld questions out", () => {
    const c = countsFromVoteResult(META, SAMPLE.scale, result());
    expect(c).toEqual({ "focus-goal": [0, 1, 1, 2, 0] });
    expect(c).not.toHaveProperty("help-ask");
  });

  it("maps a result whose scale lists the points in another order", () => {
    const reversed = { id: "agree-5", points: [...SAMPLE.scale.points].reverse() };
    const c = countsFromVoteResult(
      SAMPLE,
      SAMPLE.scale,
      result({
        scale: reversed,
        questions: [{ id: "focus-goal", text: "", responses: 3, distribution: [3, 0, 0, 0, 0] }],
      })
    );
    // Index 0 of the reversed scale is "Completely" (5), the last point.
    expect(c).toEqual({ "focus-goal": [0, 0, 0, 0, 3] });
  });

  it("refuses another version or check, and a value off the scale", () => {
    expect(
      countsFromVoteResult(META, SAMPLE.scale, result({ questionnaireId: "_sample:v1" }))
    ).toBeNull();
    expect(
      countsFromVoteResult(META, SAMPLE.scale, result({ questionnaireId: "other:v2" }))
    ).toBeNull();
    const odd = {
      id: "agree-5",
      points: [...SAMPLE.scale.points.slice(0, 4), { value: 9, label: "Nine" }],
    };
    expect(countsFromVoteResult(META, SAMPLE.scale, result({ scale: odd }))).toBeNull();
  });

  it("ignores questions that aren't current statements", () => {
    const c = countsFromVoteResult(
      META,
      SAMPLE.scale,
      result({
        questions: [{ id: "pace-late", text: "", responses: 3, distribution: [3, 0, 0, 0, 0] }],
      })
    );
    expect(c).toEqual({});
  });
});

describe("addSheet", () => {
  it("folds one sheet in without changing the counts it was given", () => {
    const before = emptyCounts(SAMPLE);
    const after = addSheet(before, SAMPLE, { "focus-goal": 4, "help-ask": 0, "pace-rush": null });
    expect(after["focus-goal"]).toEqual([0, 0, 0, 0, 1]);
    expect(after["help-ask"]).toEqual([1, 0, 0, 0, 0]);
    expect(after["pace-rush"]).toEqual([0, 0, 0, 0, 0]);
    expect(before["focus-goal"]).toEqual([0, 0, 0, 0, 0]);
  });

  it("ignores unknown statements and indexes off the scale, and starts a missing row", () => {
    const after = addSheet({}, META, {
      nope: 1,
      "focus-goal": 5,
      "help-ask": -1,
      "help-offer": 1.5,
      "pace-steady": 2,
    });
    expect(after).toEqual({ "pace-steady": [0, 0, 1, 0, 0] });
  });
});

describe("checkCounts", () => {
  const ok = { "focus-goal": [0, 1, 1, 1, 0], "pace-late": [1, 1, 1, 0, 0] };

  it("accepts whole counts for current and retired statements", () => {
    const c = checkCounts(META, ok, 3, 3);
    expect(c).toEqual({ ok: true, counts: ok, responses: 3 });
    if (c.ok) expect(c.counts["focus-goal"]).not.toBe(ok["focus-goal"]);
  });

  it.each<[string, unknown, unknown, number, RegExp]>([
    ["no object", null, 3, 3, /statement id/],
    ["a list", [1, 2], 3, 3, /statement id/],
    ["an unknown statement", { nope: [0, 0, 0, 0, 0] }, 3, 3, /"nope" isn't a statement/],
    ["the wrong length", { "focus-goal": [1, 1, 1] }, 3, 3, /needs 5 counts/],
    ["a negative count", { "focus-goal": [1, -1, 1, 1, 1] }, 3, 3, /whole number/],
    ["a fraction", { "focus-goal": [1, 0.5, 1, 1, 0] }, 3, 3, /whole number/],
    ["nothing", {}, 3, 3, /at least one statement/],
    ["responses that aren't whole", ok, 3.5, 3, /responses is a whole number/],
    ["no responses", ok, 0, 3, /responses is a whole number/],
    ["over the cap", ok, 1000, 3, /from 1 to 999/],
    ["fewer people than the minimum", { "focus-goal": [1, 1, 0, 0, 0] }, 2, 3, /at least 3 people/],
    [
      "more answers than people",
      { "focus-goal": [2, 2, 0, 0, 0] },
      3,
      3,
      /more answers than the 3 people/,
    ],
  ])("refuses %s", (_label, counts, responses, minN, reason) => {
    const c = checkCounts(META, counts, responses, minN);
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toMatch(reason);
  });

  it("never goes below the instrument's own minimum, and holds a self check to one response", () => {
    const strict = { ...META, minResponses: 5 };
    const c = checkCounts(strict, { "focus-goal": [1, 1, 1, 1, 0] }, 4, 3);
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toMatch(/at least 5 people/);
    const self = sampleCopy();
    self.respondent = "self";
    self.minResponses = 1;
    expect(checkCounts(self, { "focus-goal": [0, 0, 1, 0, 0] }, 1, 1).ok).toBe(true);
    const two = checkCounts(self, { "focus-goal": [0, 0, 1, 1, 0] }, 2, 1);
    expect(two.ok).toBe(false);
    if (!two.ok) expect(two.reason).toMatch(/exactly one response/);
  });
});

describe("withheldBelow", () => {
  it("drops statements fewer than minN answered, and empty ones", () => {
    const c = withheldBelow({ a: [1, 1, 1, 0, 0], b: [1, 1, 0, 0, 0], c: [0, 0, 0, 0, 0] }, 3);
    expect(c).toEqual({ a: [1, 1, 1, 0, 0] });
    expect(withheldBelow({ c: [0, 0, 0, 0, 0] }, 0)).toEqual({});
  });
});
