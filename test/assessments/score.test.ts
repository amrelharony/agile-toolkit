// @vitest-environment node
/**
 * Scoring a round from its counts (lib/assessments/score): reverse
 * scoring, the half-items rule, bands at their edges, profile ties, both
 * ladder modes, the overall score, compare and notable changes, the
 * trend, self rounds, and retired counts left out.
 */

import { describe, expect, it } from "vitest";
import { CHANGE_NOTABLE, compareScores, scoreRound, trendOf } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentCounts } from "@/lib/assessments/counts";
import { SAMPLE, countsFrom, round, sampleCopy, sheetAll } from "./fixtures";

/** `n` people who all gave point index `i` on every statement of `inst`. */
const allAt = (inst: AssessmentInstrument, n: number, i: number) =>
  countsFrom(
    inst,
    Array.from({ length: n }, () => sheetAll(inst, i))
  );

/** Counts where each named statement got `n` answers at one point index. */
function at(n: number, picks: Record<string, number>): AssessmentCounts {
  return Object.fromEntries(
    Object.entries(picks).map(([id, i]) => {
      const row = [0, 0, 0, 0, 0];
      row[i] = n;
      return [id, row];
    })
  );
}

const scoreOf = (
  inst: AssessmentInstrument,
  counts: AssessmentCounts,
  o: { responses?: number; minN?: number; version?: number } = {}
) =>
  scoreRound(inst, {
    instrumentId: inst.id,
    version: o.version ?? inst.version,
    responses: o.responses ?? 5,
    minN: o.minN ?? 3,
    counts,
  });

describe("scoreRound", () => {
  it("turns reversed statements round and scores each dimension as the mean of its items", () => {
    const s = scoreOf(SAMPLE, allAt(SAMPLE, 5, 3)); // everyone "Mostly" (4)
    const item = (id: string) => s.items.find((i) => i.id === id)!;
    expect(item("focus-goal").mean).toBe(4);
    expect(item("focus-split").mean).toBe(2); // reversed: 1 + 5 − 4
    expect(item("focus-goal").distribution).toEqual([0, 0, 0, 5, 0]);
    const dim = (id: string) => s.dimensions.find((d) => d.id === id)!;
    expect(dim("focus").score).toBe(3);
    expect(dim("help").score).toBe(4);
    expect(dim("pace").score).toBe(3);
    expect(dim("focus").pct).toBe(50);
    expect(s.shown).toBe(true);
    expect(s.range).toEqual({ min: 1, max: 5 });
    expect(s.versionDiffers).toBe(false);
  });

  it("reads each dimension's band, its own first, as text", () => {
    const s = scoreOf(SAMPLE, allAt(SAMPLE, 5, 3));
    expect(s.dimensions.find((d) => d.id === "focus")!.band?.label).toBe("Finding it");
    expect(s.dimensions.find((d) => d.id === "help")!.band?.label).toBe("Strong");
    expect(s.dimensions.find((d) => d.id === "pace")!.band?.label).toBe("Mixed");
  });

  it("scores the overall mean once half the dimensions score", () => {
    const s = scoreOf(SAMPLE, allAt(SAMPLE, 5, 3));
    expect(s.overall?.score).toBeCloseTo(10 / 3, 10);
    expect(s.overall?.band?.label).toBe("Mixed");
    const one = scoreOf(SAMPLE, at(5, { "help-ask": 3, "help-offer": 3 }));
    expect(one.dimensions.filter((d) => d.score !== null).map((d) => d.id)).toEqual(["help"]);
    expect(one.overall).toBeNull();
    const plain = sampleCopy();
    plain.overall = false;
    expect(scoreOf(plain, allAt(plain, 5, 3)).overall).toBeNull();
  });

  it("shows a statement from minN answers and scores a dimension from half its statements", () => {
    const three = sampleCopy();
    three.items = [
      ...three.items,
      { id: "help-third", text: "We share what we learn.", dimension: "help" },
    ];
    // help-ask shown (5), help-offer thin (2), help-third missing: 1 of 3 shows.
    const thin = { ...at(5, { "help-ask": 4 }), ...at(2, { "help-offer": 4 }) };
    const s = scoreOf(three, thin);
    const help = s.dimensions.find((d) => d.id === "help")!;
    expect(s.items.find((i) => i.id === "help-offer")).toMatchObject({
      responses: 2,
      shown: false,
      mean: null,
      distribution: null,
    });
    expect(help).toMatchObject({ score: null, shownItems: 1, items: 3, band: null, pct: null });
    // Two of three show: it scores on those two.
    const more = scoreOf(three, { ...thin, ...at(5, { "help-third": 2 }) });
    expect(more.dimensions.find((d) => d.id === "help")!.score).toBe(4);
    // One of two shows: half rounds up to one, so it scores.
    const focus = scoreOf(SAMPLE, at(5, { "focus-goal": 4 })).dimensions.find(
      (d) => d.id === "focus"
    )!;
    expect(focus).toMatchObject({ score: 5, shownItems: 1, items: 2 });
  });

  it("shows nothing for a round under its minN", () => {
    const s = scoreOf(SAMPLE, allAt(SAMPLE, 2, 3), { responses: 2, minN: 3 });
    expect(s.shown).toBe(false);
    expect(s.items.every((i) => i.mean === null && i.distribution === null)).toBe(true);
    expect(s.dimensions.every((d) => d.score === null)).toBe(true);
    expect(s.overall).toBeNull();
    expect(s.leading).toEqual([]);
  });

  it("scores a self round from its one answer", () => {
    const self = sampleCopy();
    self.respondent = "self";
    self.minResponses = 1;
    const s = scoreOf(self, allAt(self, 1, 4), { responses: 1, minN: 1 });
    expect(s.shown).toBe(true);
    expect(s.dimensions.find((d) => d.id === "help")!.score).toBe(5);
    expect(s.dimensions.find((d) => d.id === "focus")!.score).toBe(3); // 5 and the reversed 1
  });

  it("leaves retired counts out, and says when the round's version differs", () => {
    const counts = { ...allAt(SAMPLE, 5, 3), "pace-late": [5, 0, 0, 0, 0] };
    const s = scoreOf(SAMPLE, counts, { version: 1 });
    expect(s.items.map((i) => i.id)).not.toContain("pace-late");
    expect(s.dimensions.find((d) => d.id === "pace")!.score).toBe(3);
    expect(s.versionDiffers).toBe(true);
  });

  it("names every highest dimension under profile scoring", () => {
    const profile = sampleCopy();
    profile.scoring = { kind: "profile" };
    const counts = at(5, {
      "focus-goal": 3,
      "focus-split": 1,
      "help-ask": 3,
      "help-offer": 3,
      "pace-steady": 2,
      "pace-rush": 2,
    });
    // focus (4 + 4) / 2 = 4, help 4, pace (3 + 3) / 2 = 3.
    expect(scoreOf(profile, counts).leading).toEqual(["focus", "help"]);
    expect(scoreOf(SAMPLE, counts).leading).toEqual([]);
  });

  it("reads a ladder unbroken from the first dimension, or at its highest reached", () => {
    const ladder = (mode: "unbroken" | "highest") => {
      const i = sampleCopy();
      i.scoring = { kind: "ladder", at: 3.5, mode };
      return i;
    };
    // focus 4, help 2, pace 4.
    const counts = at(5, {
      "focus-goal": 3,
      "focus-split": 1,
      "help-ask": 1,
      "help-offer": 1,
      "pace-steady": 3,
      "pace-rush": 1,
    });
    expect(scoreOf(ladder("unbroken"), counts).leading).toEqual(["focus"]);
    expect(scoreOf(ladder("highest"), counts).leading).toEqual(["pace"]);
    // The first rung missed: nothing reached unbroken, the highest still counts.
    const low = at(5, {
      "focus-goal": 1,
      "focus-split": 3,
      "help-ask": 3,
      "help-offer": 3,
      "pace-steady": 3,
      "pace-rush": 1,
    });
    expect(scoreOf(ladder("unbroken"), low).leading).toEqual([]);
    expect(scoreOf(ladder("highest"), low).leading).toEqual(["pace"]);
    // Exactly at the mark is reached.
    const edge = at(5, {
      "focus-goal": 2,
      "focus-split": 1,
      "help-ask": 2,
      "help-offer": 3,
      "pace-steady": 2,
      "pace-rush": 2,
    });
    // focus (3 + 4) / 2 = 3.5, help 3.5, pace 3.
    expect(scoreOf(ladder("unbroken"), edge).leading).toEqual(["help"]);
  });
});

describe("compareScores", () => {
  it("gives each dimension's change, and marks a notable one at an eighth of the range", () => {
    expect(CHANGE_NOTABLE).toBe(0.125);
    const a = scoreOf(SAMPLE, allAt(SAMPLE, 5, 2)); // everyone 3
    const b = scoreOf(SAMPLE, {
      ...allAt(SAMPLE, 5, 2),
      ...at(5, { "help-ask": 3 }), // help (4 + 3) / 2 = 3.5: up 0.5
      "focus-goal": [0, 0, 3, 2, 0], // focus (3.4 + 3) / 2 = 3.2: up 0.2
    });
    const changes = compareScores(a, b);
    expect(changes.map((c) => c.id)).toEqual(["focus", "help", "pace"]);
    const by = (id: string) => changes.find((c) => c.id === id)!;
    expect(by("help")).toMatchObject({ from: 3, to: 3.5, notable: true });
    expect(by("help").delta).toBeCloseTo(0.5, 10);
    expect(by("focus").notable).toBe(false);
    expect(by("focus").delta).toBeCloseTo(0.2, 10);
    expect(by("pace")).toMatchObject({ delta: 0, notable: false });
  });

  it("gives no change where either side has no score", () => {
    const a = scoreOf(SAMPLE, at(5, { "help-ask": 2, "help-offer": 2 }));
    const b = scoreOf(SAMPLE, allAt(SAMPLE, 5, 2));
    const focus = compareScores(a, b).find((c) => c.id === "focus")!;
    expect(focus).toEqual({ id: "focus", from: null, to: 3, delta: null, notable: false });
  });
});

describe("trendOf", () => {
  it("scores each round of the check, oldest first, skipping other checks", () => {
    const rounds = [
      round({ id: "r2", date: "2026-11-09", counts: allAt(SAMPLE, 5, 4) }),
      round({ id: "r1", date: "2026-11-02", counts: allAt(SAMPLE, 5, 2) }),
      round({ id: "r0", date: "2026-11-02", createdAt: "2026-11-02T09:00:00.000Z" }),
      round({ id: "x", instrumentId: "other" }),
    ];
    const trend = trendOf(SAMPLE, rounds);
    expect(trend.map((p) => p.roundId)).toEqual(["r0", "r1", "r2"]);
    expect(trend[1]).toEqual({
      roundId: "r1",
      date: "2026-11-02",
      dims: { focus: 3, help: 3, pace: 3 },
    });
    expect(trend[2].dims.help).toBe(5);
  });
});
