import { describe, expect, it } from "vitest";
import {
  emptyTally,
  foldCounts,
  revealTally,
  toRoundResult,
} from "@/lib/realtime/vote-room/aggregate";
import { toChoiceResult, type ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import { toRankResult } from "@/lib/realtime/vote-room/rank";
import { toNumberResult } from "@/lib/realtime/vote-room/number";
import { draftFromPreset, validateRoundDraft } from "@/lib/quick-vote/draft";
import { presetById, type PresetId } from "@/lib/quick-vote/presets";
import { roundFor } from "@/lib/quick-vote/sheets";
import {
  MAX_RESULTS,
  guessVerdict,
  withUnit,
  latestVerdict,
  normalizeResults,
  normalizeRoundResult,
  resultKind,
  resultSummary,
  savedDay,
  showsAgreement,
  valuePicks,
  type SavedResult,
  type StoredNumberResult,
} from "@/lib/quick-vote/results";
import { normalizeQuickVoteState } from "@/lib/quick-vote/state";
import {
  composerSources,
  handCountResult,
  resultHandoff,
  resultHeadline,
  savedFromRound,
  savedResultMarkdown,
  validateHandCounts,
} from "@/app/(tools)/quick-vote/model";
import { toMarkdown } from "@/app/(tools)/quick-vote/markdown";
import { buildExample } from "@/app/(tools)/quick-vote/example";

/**
 * Quick Vote's saved results (lib/quick-vote/results.ts and the page's
 * model.ts): a kit result is filed as it is, totals only, under the format
 * it ran as; anything read back is rebuilt and capped; the one-line
 * summaries, the guess's verdict, value poker's pick, the agreement cheer,
 * the hand-off and the Markdown all read the same totals.
 */

const META = {
  tool: "quick-vote" as const,
  roundId: "round-abcdefg",
  closedAt: "2026-11-10T10:00:00.000Z",
  minN: 3,
  source: "live" as const,
};

function setupOf(id: PresetId, over: Record<string, unknown> = {}) {
  const check = validateRoundDraft({ ...draftFromPreset(presetById(id)!), ...over });
  if (!check.ok) throw new Error(JSON.stringify(check.errors));
  return roundFor(check.values);
}

/** A scale result from per-point counts, folded by the kit's own counting. */
function scaleResult(id: PresetId, counts: number[]) {
  const round = setupOf(id);
  if (round.kind !== "scale") throw new Error("not a scale");
  const q = round.questionnaire;
  const ballots = counts.reduce((a, b) => a + b, 0);
  const tally = foldCounts(emptyTally("r", q), [counts], ballots);
  if (!tally) throw new Error("bad counts");
  return toRoundResult(q, revealTally(tally, round.minN), { ...META, ballots, minN: round.minN });
}

function choiceResult(
  id: PresetId,
  totals: number[],
  ballots: number,
  over: Record<string, unknown> = {}
) {
  const round = setupOf(id, over);
  if (round.kind !== "choice") throw new Error("not a choice");
  const r = toChoiceResult(
    round.sheet,
    totals.map((total) => ({ total, backers: null })),
    { ...META, ballots, minN: round.minN }
  );
  if (!r) throw new Error("no result");
  return r;
}

const saved = (
  result: unknown,
  presetId: PresetId,
  extra: Partial<SavedResult> = {}
): SavedResult => ({
  id: "qvr-1",
  presetId,
  savedAt: "2026-11-10T10:05:00.000Z",
  result: normalizeRoundResult(result)!,
  ...extra,
});

/** A poll on A, B and C. */
const poll = (totals: number[], ballots: number) =>
  saved(choiceResult("poll", totals, ballots, { optionsText: "A\nB\nC" }), "poll");

describe("filing a kit result", () => {
  it("keeps the kit's totals as they are, under the format the sheet id names", () => {
    const kit = choiceResult("roman", [4, 1, 0], 5);
    const filed = savedFromRound(kit, "poll", new Date("2026-11-10T11:00:00Z"))!;
    expect(filed.presetId).toBe("roman");
    expect(filed.result).toEqual(kit);
    expect(filed.savedAt).toBe("2026-11-10T11:00:00.000Z");
    expect(filed.id).toMatch(/^qvr-/);
  });

  it("carries value poker's backlog item from the sheet id", () => {
    const kit = choiceResult("value-poker", [0, 0, 1, 3, 1, 0, 0], 5, { backlogItemId: "bi_7" });
    expect(savedFromRound(kit, "poll")).toMatchObject({
      presetId: "value-poker",
      backlogItemId: "bi_7",
    });
  });

  it("refuses another tool's result", () => {
    const kit = { ...choiceResult("roman", [3, 0, 0], 3), tool: "health-check" };
    expect(savedFromRound(kit as never, "roman")).toBeNull();
  });
});

describe("reading saved results back", () => {
  it("round-trips every kind the kit hands over", () => {
    const rank = setupOf("ranking", { optionsText: "A\nB\nC" });
    const number = setupOf("guess-number");
    if (rank.kind !== "rank" || number.kind !== "number") throw new Error("kinds");
    const kits = [
      scaleResult("fist-of-five", [0, 0, 1, 2, 1, 1]),
      choiceResult("dots", [5, 3, 1], 3, { optionsText: "A\nB\nC", limit: "3" }),
      toRankResult(rank.sheet, [{ points: 5 }, { points: 3 }, { points: 1 }], {
        ...META,
        ballots: 3,
      })!,
      toNumberResult(
        number.sheet,
        { count: 3, median: 12, spread: null },
        { ...META, ballots: 3 }
      )!,
    ];
    for (const kit of kits)
      expect(normalizeRoundResult(JSON.parse(JSON.stringify(kit)))).toEqual(kit);
  });

  it("drops what isn't a result: another tool's, a wrong shape, a bad count", () => {
    const good = choiceResult("roman", [3, 0, 0], 3);
    expect(normalizeRoundResult({ ...good, tool: "kano-model" })).toBeNull();
    expect(normalizeRoundResult({ ...good, kind: "pair" })).toBeNull();
    expect(normalizeRoundResult({ ...good, ballots: -1 })).toBeNull();
    expect(
      normalizeRoundResult({
        ...good,
        options: [{ id: "o1", text: "x", total: 1.5, backers: null }],
      })
    ).toBeNull();
    expect(normalizeRoundResult(null)).toBeNull();
  });

  it("keeps each id once, newest first, at most 100, with only the extras its kind can have", () => {
    const kit = choiceResult("roman", [3, 0, 0], 3);
    const rows = Array.from({ length: MAX_RESULTS + 5 }, (_, i) => ({
      id: `r${i}`,
      presetId: "roman",
      savedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      result: kit,
      realAnswer: 4,
      valueSaved: 8,
      sentTo: [
        { route: "decision", targetId: "d1", at: "2026-11-10T10:00:00.000Z" },
        { route: "risk", targetId: "x", at: "2026-11-10T10:00:00.000Z" },
      ],
    }));
    const out = normalizeResults([...rows, rows[0]]);
    expect(out).toHaveLength(MAX_RESULTS);
    expect(out[0].id).toBe(`r${MAX_RESULTS + 4}`);
    expect(out[0].realAnswer).toBeUndefined();
    expect(out[0].valueSaved).toBeUndefined();
    expect(out[0].sentTo).toEqual([
      { route: "decision", targetId: "d1", at: "2026-11-10T10:00:00.000Z" },
    ]);
  });

  it("files a result under a format of its own kind only", () => {
    const kit = choiceResult("roman", [3, 0, 0], 3);
    const [row] = normalizeResults([
      { id: "x", presetId: "roti", savedAt: META.closedAt, result: kit },
    ]);
    expect(row.presetId).toBe("poll");
  });

  it("reads the store's state, the synced row or the browser's { state } copy", () => {
    const state = { results: [], customPresets: [], draft: { presetId: "roti" } };
    expect(normalizeQuickVoteState(state).draft?.presetId).toBe("roti");
    expect(normalizeQuickVoteState({ state, version: 0 }).draft?.presetId).toBe("roti");
    expect(normalizeQuickVoteState(null)).toEqual({ results: [], customPresets: [], draft: null });
  });
});

describe("reading a result", () => {
  it("sums up a scale with its average and its most-given answer", () => {
    const s = saved(scaleResult("roti", [0, 1, 2, 3, 1]), "roti");
    // (1×1 + 2×2 + 3×3 + 4×1) / 7 = 2.57.
    expect(resultSummary(s)).toBe(
      "7 people answered. Average 2.6 of 4; most said 3: More than I gave (3)."
    );
  });

  it("names a choice round's leader, or the tie", () => {
    expect(resultSummary(saved(choiceResult("roman", [4, 1, 0], 5), "roman"))).toBe(
      "5 people answered. Top: Thumbs up (4 votes)."
    );
    expect(resultSummary(saved(choiceResult("roman", [2, 2, 0], 4), "roman"))).toBe(
      "4 people answered. Tied at the top: Thumbs up and Sideways (2 votes each)."
    );
  });

  it("compares a guess with the real answer, against the spread from 5 answers", () => {
    const number = setupOf("guess-number");
    if (number.kind !== "number") throw new Error("kind");
    const base = toNumberResult(
      number.sheet,
      {
        count: 6,
        median: 8,
        spread: { min: 3, q1: 5, q3: 12, max: 20, histogram: [3, 2, 1, 0, 0, 0, 0, 0, 0, 0] },
      },
      { ...META, ballots: 6 }
    ) as unknown as StoredNumberResult;
    expect(guessVerdict(base, 11)).toBe(
      "The real answer was 11 days: the median guess was 3 days low (27%). It sits inside the middle half of the guesses."
    );
    // One of a unit is said as one.
    expect(guessVerdict({ ...base, spread: null }, base.median + 1)).toContain(" 1 day low");
    expect([1, 2].map((n) => withUnit(n, "people"))).toEqual(["1 person", "2 people"]);
    expect(["%", "ms", "fps", "s", "stories", "bus"].map((u) => withUnit(1, u))).toEqual([
      "1%",
      "1 ms",
      "1 fps",
      "1 s",
      "1 story",
      "1 bus",
    ]);
    expect(guessVerdict(base, 30)).toMatch(/Nobody guessed that far out\.$/);
    expect(guessVerdict({ ...base, spread: null }, 8)).toBe(
      "The real answer was 8 days: the median guess was spot on."
    );
  });

  it("never says a guess that missed was 0 high or 0 low", () => {
    const guess = (median: number, unit = "days") =>
      ({
        ...toNumberResult(
          (setupOf("guess-number") as { sheet: Parameters<typeof toNumberResult>[0] }).sheet,
          { count: 3, median, spread: null },
          { ...META, ballots: 3 }
        ),
        unit,
      }) as unknown as StoredNumberResult;
    expect(guessVerdict(guess(1.27), 1.25)).toBe(
      "The real answer was 1.25 days: the median guess was 0.02 days high (2%)."
    );
    expect(guessVerdict(guess(12.34, "s"), 12.3)).toBe(
      "The real answer was 12.3 s: the median guess was 0.04 s high (less than 1%)."
    );
    // The real answer may have more decimals than the round.
    expect(guessVerdict(guess(12, "s"), 12.04)).toContain("0.04 s low");
    expect(guessVerdict(guess(1.25), 1.254)).toContain("less than 0.01 days low");
    // A median of two guesses can miss by a floating point error: that is no miss.
    expect(guessVerdict(guess(0.1 + 0.2), 0.3)).toContain("spot on");
  });

  it("gives value poker's most-picked value, or every tied one", () => {
    expect(valuePicks(choiceResult("value-poker", [0, 0, 1, 3, 1, 0, 0], 5))).toEqual([5]);
    expect(valuePicks(choiceResult("value-poker", [0, 0, 0, 2, 2, 0, 0], 4))).toEqual([5, 8]);
  });

  it("cheers only for agreement: fist of five all 3 and up, consent with no concerns, most thumbs up", () => {
    expect(
      showsAgreement(saved(scaleResult("fist-of-five", [0, 0, 0, 2, 2, 1]), "fist-of-five"))
    ).toBe(true);
    expect(
      showsAgreement(saved(scaleResult("fist-of-five", [0, 0, 1, 2, 2, 1]), "fist-of-five"))
    ).toBe(false);
    expect(
      showsAgreement(saved(choiceResult("consent", [2, 1, 1, 1, 0, 0, 0, 0], 5), "consent"))
    ).toBe(true);
    expect(
      showsAgreement(saved(choiceResult("consent", [2, 1, 1, 0, 0, 0, 0, 1], 5), "consent"))
    ).toBe(false);
    expect(showsAgreement(saved(choiceResult("roman", [3, 1, 0], 4), "roman"))).toBe(true);
    expect(showsAgreement(saved(choiceResult("roman", [3, 0, 1], 4), "roman"))).toBe(false);
    expect(showsAgreement(saved(scaleResult("roti", [0, 0, 0, 3, 3]), "roti"))).toBe(false);
  });

  it("says a fist of five's blocks and votes under 3 first, never only its support (T121)", () => {
    const fist = (counts: number[]) => saved(scaleResult("fist-of-five", counts), "fist-of-five");
    // One fist and two fives: the average and the most-given answer alone read as support.
    const blocked = fist([1, 0, 0, 0, 0, 2]);
    expect(resultSummary(blocked)).toBe(
      "3 people answered: 1 block · 2 full support. Average 3.3 of 5; most said 5: Full support (2)."
    );
    expect(latestVerdict([blocked])).toBe(
      "Latest, Fist of five: “How much do you support this plan?”. 3 people answered: 1 block · 2 full support. Average 3.3 of 5; most said 5: Full support (2)."
    );
    expect(resultSummary(fist([2, 0, 0, 1, 0, 1]))).toMatch(
      /^4 people answered: 2 blocks · 1 full support\. Average 2 of 5;/
    );
    // A 1 or a 2 is under 3 too; "more" when it comes after the blocks.
    expect(resultSummary(fist([1, 1, 2, 0, 1, 0]))).toMatch(
      /^5 people answered: 1 block · 3 more votes under 3\. Average/
    );
    expect(resultSummary(fist([0, 1, 0, 2, 0, 0]))).toMatch(
      /^3 people answered: 1 vote under 3\. Average/
    );
    // The line and the cheer agree: nobody under 3 is the agreement, summed up as before.
    expect(showsAgreement(blocked)).toBe(false);
    const agreed = fist([0, 0, 0, 2, 2, 1]);
    expect(showsAgreement(agreed)).toBe(true);
    expect(resultSummary(agreed)).toBe(
      "5 people answered. Average 3.8 of 5; most said 3: I can go with it and 4: I like it (2)."
    );
    // Another scale's lowest answer is no block.
    expect(resultSummary(saved(scaleResult("roti", [1, 0, 0, 0, 2]), "roti"))).toMatch(
      /^3 people answered\. Average/
    );
  });

  it("says a confidence vote's votes under 3 before its average (RU-18)", () => {
    const vote = (counts: number[]) => saved(scaleResult("confidence", counts), "confidence");
    // Two people at 1 of 5 disappeared behind "Average 3.6 of 5; most said 5".
    const split = vote([2, 0, 0, 2, 3]);
    const sentence =
      "7 people answered: 2 votes under 3, hear them before you commit. Average 3.6 of 5; most said 5: Completely (3).";
    expect(resultSummary(split)).toBe(sentence);
    expect(latestVerdict([split])).toContain(sentence);
    expect(resultHeadline(split)).toBe(
      "2 votes under 3, hear them before you commit · average 3.6 of 5"
    );
    expect(resultHandoff(split).title).toContain("2 votes under 3, hear them before you commit");
    expect(resultHandoff(split).description).toContain(sentence);
    expect(resultSummary(vote([0, 1, 0, 2, 3]))).toMatch(
      /^6 people answered: 1 vote under 3, hear it before you commit\. Average/
    );
    // Nobody under 3: as before. A 3 is a yes.
    expect(resultSummary(vote([0, 0, 1, 2, 3]))).toBe(
      "6 people answered. Average 4.3 of 5; most said 5: Completely (3)."
    );
    expect(resultHeadline(vote([0, 0, 1, 2, 3]))).toBe("Average 4.3 of 5");
    // Other scales don't change, whatever their lowest answers.
    expect(resultSummary(saved(scaleResult("roti", [2, 0, 0, 2, 3]), "roti"))).toMatch(
      /^7 people answered\. Average/
    );
    expect(resultSummary(saved(scaleResult("custom-scale", [2, 0, 3]), "custom-scale"))).toMatch(
      /^5 people answered\. Average/
    );
  });

  it("says gradients of agreement's blocks and votes below “I can live with it” first (T121)", () => {
    const consent = (totals: number[]) =>
      saved(
        choiceResult(
          "consent",
          totals,
          totals.reduce((a, b) => a + b, 0)
        ),
        "consent"
      );
    // The steps the line counts from: "I can live with it" is the 4th of 8, "I block this" the last.
    const steps = presetById("consent")!.options!.map((o) => o.text);
    expect(steps).toHaveLength(8);
    expect(steps[3]).toBe("I can live with it");
    expect(steps[7]).toBe("I block this");
    // One block and two fully in favour: the top answer alone reads as support.
    const blocked = consent([2, 0, 0, 0, 0, 0, 0, 1]);
    expect(resultSummary(blocked)).toBe(
      "3 people answered: 1 block. Top: Fully in favour (2 votes)."
    );
    expect(latestVerdict([blocked])).toBe(
      "Latest, Gradients of agreement: “Where do you stand on this proposal?”. 3 people answered: 1 block. Top: Fully in favour (2 votes)."
    );
    expect(resultSummary(consent([2, 0, 0, 0, 1, 0, 1, 1]))).toBe(
      "5 people answered: 1 block · 2 more votes below “I can live with it”. Top: Fully in favour (2 votes)."
    );
    expect(resultSummary(consent([1, 2, 0, 0, 0, 1, 0, 0]))).toBe(
      "4 people answered: 1 vote below “I can live with it”. Top: In favour (2 votes)."
    );
    expect(resultSummary(consent([2, 0, 0, 0, 0, 0, 0, 2]))).toBe(
      "4 people answered: 2 blocks. Tied at the top: Fully in favour and I block this (2 votes each)."
    );
    // The line and the cheer agree: nobody below "I can live with it" sums up as before.
    expect(showsAgreement(blocked)).toBe(false);
    const agreed = consent([2, 1, 1, 1, 0, 0, 0, 0]);
    expect(showsAgreement(agreed)).toBe(true);
    expect(resultSummary(agreed)).toBe("5 people answered. Top: Fully in favour (2 votes).");
    // A Roman vote's thumbs down is no block.
    expect(resultSummary(saved(choiceResult("roman", [2, 0, 1], 3), "roman"))).toBe(
      "3 people answered. Top: Thumbs up (2 votes)."
    );
  });

  it("says the latest result on the page, or how to start", () => {
    expect(latestVerdict([])).toMatch(/^No rounds saved yet/);
    expect(latestVerdict([saved(choiceResult("roman", [4, 1, 0], 5), "roman")])).toBe(
      "Latest, Roman vote: “Do we go ahead with this?”. 5 people answered. Top: Thumbs up (4 votes)."
    );
  });
});

describe("sending and exporting", () => {
  it("hands over the question with its headline, the options in order and the leader", () => {
    const src = resultHandoff(poll([1, 3, 0], 4));
    expect(src).toEqual({
      title: "Which do you prefer? Most picked: B (3)",
      tone: "question",
      sourceRef: { tool: "quick-vote", id: "qvr-1" },
      description: "Poll. 4 people answered. Top: B (3 votes).",
      decision: { options: ["B", "A", "C"], recommendation: "B" },
    });
  });

  it("hands a fist of five on with its blocks in the title and the description (T121)", () => {
    const src = resultHandoff(
      saved(scaleResult("fist-of-five", [1, 0, 0, 0, 0, 2]), "fist-of-five")
    );
    expect(src.title).toBe(
      "How much do you support this plan? 1 block · 2 full support · average 3.3 of 5"
    );
    expect(src.description).toBe(
      "Fist of five. 3 people answered: 1 block · 2 full support. Average 3.3 of 5; most said 5: Full support (2). All answers: Fist: I block this (1); 5: Full support (2). Not agreed: 1 person blocked it. Change the proposal and ask again."
    );
    // Nobody under 3: the average alone, as before.
    expect(
      resultHandoff(saved(scaleResult("fist-of-five", [0, 0, 0, 2, 2, 1]), "fist-of-five")).title
    ).toBe("How much do you support this plan? Average 3.8 of 5");
  });

  it("hands gradients of agreement on with its blocks in the title and the description (T121)", () => {
    const consent = (totals: number[]) =>
      resultHandoff(
        saved(
          choiceResult(
            "consent",
            totals,
            totals.reduce((a, b) => a + b, 0)
          ),
          "consent"
        )
      );
    const src = consent([2, 0, 0, 0, 0, 0, 0, 1]);
    expect(src.title).toBe(
      "Where do you stand on this proposal? 1 block · most picked: Fully in favour (2)"
    );
    expect(src.description).toBe(
      "Gradients of agreement. 3 people answered: 1 block. Top: Fully in favour (2 votes). All answers: Fully in favour (2); I block this (1). Not agreed: 1 person blocked it. Change the proposal and ask again."
    );
    expect(consent([2, 0, 0, 0, 0, 0, 0, 2]).title).toBe(
      "Where do you stand on this proposal? 2 blocks · tied: Fully in favour, I block this (2 each)"
    );
    expect(consent([1, 2, 0, 0, 1, 0, 0, 0]).title).toBe(
      "Where do you stand on this proposal? 1 vote below “I can live with it” · most picked: In favour (2)"
    );
    // Nobody below "I can live with it": the top answer alone, as before.
    expect(consent([2, 1, 1, 1, 0, 0, 0, 0]).title).toBe(
      "Where do you stand on this proposal? Most picked: Fully in favour (2)"
    );
  });

  it("ends a question with no mark of its own before the headline", () => {
    const r = saved(scaleResult("roti", [0, 1, 2, 3, 1]), "roti");
    r.result = { ...r.result, title: "Thursday demos" };
    expect(resultHandoff(r).title).toMatch(/^Thursday demos\. Average \d(\.\d)? of 4$/);
  });

  it("dates an export by the local day it was saved, not the UTC one", () => {
    // 01:00 local time: in Cairo the UTC day is the day before.
    expect(savedDay(new Date(2026, 10, 12, 1, 0).toISOString())).toBe("2026-11-12");
    expect(savedDay("junk")).toBe("junk");
  });

  it("leaves the recommendation out of a tie, and decisions out of a scale", () => {
    expect(resultHandoff(poll([2, 2, 0], 4)).decision).toEqual({ options: ["A", "B", "C"] });
    expect(
      resultHandoff(saved(scaleResult("roti", [0, 1, 2, 3, 1]), "roti")).decision
    ).toBeUndefined();
  });

  it("sends no options for a round about one question: its answers are how people feel", () => {
    // 3 fully in favour, 2 in favour, 2 with serious concerns, 2 blocks: the
    // record used to weigh the eight steps and recommend "Fully in favour".
    const consent = resultHandoff(
      saved(choiceResult("consent", [3, 2, 0, 0, 0, 0, 2, 2], 9), "consent")
    );
    expect(consent.decision).toBeUndefined();
    expect(consent.description).toContain(
      "All answers: Fully in favour (3); In favour (2); Serious concerns: change it first (2); I block this (2)."
    );
    expect(consent.description).toMatch(
      /Not agreed: 2 people blocked it\. Change the proposal and ask again\.$/
    );
    const roman = resultHandoff(saved(choiceResult("roman", [4, 0, 3], 7), "roman"));
    expect(roman.decision).toBeUndefined();
    expect(roman.description).toBe(
      "Roman vote. 7 people answered. Top: Thumbs up (4 votes). All answers: Thumbs up (4); Thumbs down (3)."
    );
    const fist = resultHandoff(
      saved(scaleResult("fist-of-five", [1, 0, 0, 0, 0, 2]), "fist-of-five")
    );
    expect(fist.description).toMatch(/Not agreed: 1 person blocked it\./);
    // Nobody blocked: nothing is claimed about agreement.
    const agreed = resultHandoff(
      saved(scaleResult("fist-of-five", [0, 0, 0, 2, 2, 1]), "fist-of-five")
    );
    expect(agreed.description).not.toMatch(/Not agreed/);
    for (const id of ["elmo", "feelings"] as const) {
      const options = presetById(id)!.options ?? [];
      if (options.length === 0) continue;
      const round = choiceResult(id, [3, ...options.slice(1).map(() => 0)], 3);
      expect(resultHandoff(saved(round, id)).decision, id).toBeUndefined();
    }
  });

  it("names a poll's leader with its count when most people picked something else", () => {
    const five = { optionsText: "A\nB\nC\nD\nE" };
    const split = resultHandoff(saved(choiceResult("poll", [3, 2, 2, 2, 1], 10, five), "poll"));
    expect(split.decision).toEqual({
      options: ["A", "B", "C", "D", "E"],
      recommendation: "A (3 of 10 people, no majority)",
    });
    const most = resultHandoff(saved(choiceResult("poll", [7, 2, 1, 0, 0], 10, five), "poll"));
    expect(most.decision?.recommendation).toBe("A");
    // Exactly half isn't more than half.
    expect(resultHandoff(poll([5, 3, 2], 10)).decision?.recommendation).toBe(
      "A (5 of 10 people, no majority)"
    );
    // Dots are spread, so the leader by dots is the answer however many people that is.
    const dots = saved(
      choiceResult("dots", [6, 5, 1], 6, { optionsText: "A\nB\nC", limit: "3" }),
      "dots"
    );
    expect(resultHandoff(dots).decision?.recommendation).toBe("A");
  });

  it("names every option a ranking put level at the top, and recommends none", () => {
    const ranking = (points: number[]) => {
      const round = setupOf("ranking", {
        optionsText: "Slow build\nUnclear stories\nLate reviews",
      });
      if (round.kind !== "rank") throw new Error("not a ranking");
      return resultHandoff(
        saved(
          toRankResult(
            round.sheet,
            points.map((p) => ({ points: p })),
            { ...META, ballots: 6 }
          ),
          "ranking"
        )
      );
    };
    // It used to read "First: Slow build" and recommend it, being typed first.
    const level = ranking([8, 8, 2]);
    expect(level.title).toMatch(/ Tied first: Slow build and Unclear stories$/);
    expect(level.description).toContain("Tied first: Slow build and Unclear stories.");
    expect(level.decision).toEqual({ options: ["Slow build", "Unclear stories", "Late reviews"] });
    const clear = ranking([5, 9, 4]);
    expect(clear.title).toMatch(/ First: Unclear stories$/);
    expect(clear.decision).toEqual({
      options: ["Unclear stories", "Slow build", "Late reviews"],
      recommendation: "Unclear stories",
    });
  });

  it("says a tied ranking is a tie: the headline, the hand-off and the export", () => {
    const ranked = (points: number[], source: "live" | "facilitator" = "live") => {
      const round = setupOf("ranking", { optionsText: "Search\nExport\nDark mode" });
      if (round.kind !== "rank") throw new Error("kind");
      const result = toRankResult(
        round.sheet,
        points.map((p) => ({ points: p })),
        { ...META, ballots: 4, source }
      )!;
      return saved({ ...result, title: "What next?" }, "ranking");
    };
    for (const source of ["live", "facilitator"] as const) {
      const tie = ranked([6, 6, 0], source);
      expect(resultSummary(tie)).toBe("4 people answered. Tied first: Search and Export.");
      expect(resultHeadline(tie)).toBe("Tied first: Search and Export");
      const src = resultHandoff(tie);
      expect(src.title).toBe("What next? Tied first: Search and Export");
      expect(src.decision).toEqual({ options: ["Search", "Export", "Dark mode"] });
      // Level options share a place, and the next one is third.
      const md = savedResultMarkdown(tie);
      expect(md).toContain("| 1 | Search | 6 |");
      expect(md).toContain("| 1 | Export | 6 |");
      expect(md).toContain("| 3 | Dark mode | 0 |");
    }
    const clear = resultHandoff(ranked([5, 7, 0]));
    expect(clear.title).toBe("What next? First: Export");
    expect(clear.decision?.recommendation).toBe("Export");
  });

  it("exports the kit's own tables under the format's name, with what the host added", () => {
    const ex = buildExample(new Date("2026-11-12T12:00:00Z"));
    const md = toMarkdown(ex.results, ex.customPresets);
    expect(md).toMatch(
      /^# Quick Vote results\n\n4 saved rounds, newest first\. Only the totals are kept/
    );
    // The example has a guess-the-number round: its statistics are answers.
    expect(md).toContain(
      "Only the totals are kept, never names: a number round's median, lowest and highest are each someone's exact answer."
    );
    expect(md).not.toContain("nobody's answers");
    const noNumbers = ex.results.filter((r) => resultKind(r.result) !== "number");
    expect(noNumbers.length).toBeGreaterThan(0);
    expect(toMarkdown(noNumbers)).toContain("Only the totals are kept: nobody's answers or names.");
    expect(md).toContain("## Fist of five: How much do you support moving the demo to Thursdays?");
    expect(md).toContain("Real answer: 11 days.");
    expect(md).toContain("| Flaky end-to-end tests | 7 |");
    expect(md).toContain("## Saved formats\n\n- Sprint Review ROTI (ROTI):");
    expect(savedResultMarkdown(ex.results[0])).not.toMatch(/^# /m);
    expect(toMarkdown([])).toBe("# Quick Vote results\n\nNo rounds saved yet.\n");
  });

  it("has an example the store would keep as it is", () => {
    const ex = buildExample(new Date("2026-11-12T12:00:00Z"));
    expect(normalizeResults(ex.results)).toEqual(ex.results);
    expect(
      normalizeQuickVoteState({ results: ex.results, customPresets: ex.customPresets })
        .customPresets
    ).toHaveLength(1);
  });
});

describe("counting hands for a choice round", () => {
  const sheet = (mode: "single" | "multi" | "dots", limit = 1): ChoiceSheet => ({
    id: "qv:poll",
    title: "Where?",
    mode,
    limit,
    options: [
      { id: "o1", text: "Room" },
      { id: "o2", text: "Cafe" },
    ],
  });

  it("asks for every count, whole numbers, and at least the round's minimum", () => {
    const s = sheet("single");
    expect(validateHandCounts(s, { counts: { o1: "2" }, people: "" }, 3)).toEqual({
      ok: false,
      errors: { counts: "Give a count for “Cafe”, 0 if nobody." },
    });
    expect(validateHandCounts(s, { counts: { o1: "2", o2: "x" }, people: "" }, 3)).toEqual({
      ok: false,
      errors: { counts: "“Cafe” needs a whole number from 0." },
    });
    expect(validateHandCounts(s, { counts: { o1: "1", o2: "1" }, people: "" }, 3)).toEqual({
      ok: false,
      errors: { counts: "Totals show from 3 people, so nobody's answer stands out." },
    });
    expect(validateHandCounts(s, { counts: { o1: "2", o2: "1" }, people: "" }, 3)).toEqual({
      ok: true,
      values: { totals: [2, 1], ballots: 3 },
    });
  });

  it("checks several picks and dots against the people who answered", () => {
    const dots = sheet("dots", 3);
    const res = validateHandCounts(dots, { counts: { o1: "2", o2: "1" }, people: "3" }, 3);
    expect(res.ok).toBe(true);
    const over = validateHandCounts(dots, { counts: { o1: "9", o2: "3" }, people: "3" }, 3);
    expect(!over.ok && over.errors.counts).toBe(
      "3 people with 3 dots each give between 3 and 9 dots in all; these add up to 12."
    );
    const noPeople = validateHandCounts(
      sheet("multi", 2),
      { counts: { o1: "2", o2: "2" }, people: "" },
      3
    );
    expect(!noPeople.ok && noPeople.errors.people).toBe("Say how many people answered.");
  });

  it("makes the kit's result, counted by hand, with no spread", () => {
    const r = handCountResult(
      sheet("single"),
      { totals: [2, 1], ballots: 3 },
      3,
      new Date("2026-11-10T10:00:00Z")
    );
    expect(r).toMatchObject({
      kind: "choice",
      tool: "quick-vote",
      source: "facilitator",
      ballots: 3,
      closedAt: "2026-11-10T10:00:00.000Z",
      options: [
        { id: "o1", text: "Room", total: 2, backers: null },
        { id: "o2", text: "Cafe", total: 1, backers: null },
      ],
    });
  });
});

describe("lists from the workspace", () => {
  it("reads the backlog, then backlog stories, and the current retro's cards, most voted first", () => {
    const out = composerSources(
      [{ id: "b1", name: "Search" } as never, { id: "example-b2", name: "Example item" } as never],
      [
        { id: "s1", title: "Login", status: "todo" } as never,
        { id: "s2", title: "In a sprint", status: "todo", sprintId: "sp" } as never,
        { id: "s3", title: "search", status: "todo" } as never,
      ],
      [
        {
          id: "retro:current",
          cards: [
            { id: "c1", text: "Flaky tests", votes: 1, isActionItem: false, groupedWith: null },
            { id: "c2", text: "On-call", votes: 4, isActionItem: false, groupedWith: null },
            { id: "c3", text: "Fix it", votes: 9, isActionItem: true, groupedWith: null },
            { id: "c4", text: "Grouped", votes: 9, isActionItem: false, groupedWith: "c1" },
          ],
        } as never,
      ]
    );
    expect(out.backlog).toEqual(["Search", "Login"]);
    expect(out.retro).toEqual(["On-call", "Flaky tests"]);
    expect(out.items).toEqual([{ id: "b1", name: "Search" }]);
  });
});
