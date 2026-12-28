import { describe, expect, it } from "vitest";
import {
  agreementBy,
  countText,
  rangeText,
  reviewsWithin,
  validBar,
  verdictText,
} from "@/lib/hitl/agreement";
import type { HitlReview } from "@/lib/stores/workspace-types";

const NOW = Date.parse("2026-12-23T12:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

/** `total` reviews of a feature, the first `agreed` of them agreed. */
const reviews = (
  feature: string | undefined,
  agreed: number,
  total: number,
  over: Partial<HitlReview> = {}
): HitlReview[] =>
  Array.from({ length: total }, (_, i) => ({
    id: `${feature}-${i}`,
    feature,
    rating: 4,
    agreedWithModel: i < agreed,
    loggedAt: daysAgo(1),
    ...over,
  }));

const verdict = (agreed: number, total: number, bar = 80) =>
  agreementBy(reviews("f", agreed, total), "feature", bar)[0].verdict;

describe("agreementBy: each feature on its own, judged by its likely range", () => {
  it("lists the failing feature first, however many easy ones are agreed", () => {
    const rows = agreementBy(
      [...reviews("Reply drafts", 90, 90), ...reviews("Refund decisions", 2, 10)],
      "feature"
    );
    expect(rows.map((r) => [r.name, countText(r), rangeText(r, 80), r.verdict])).toEqual([
      ["Refund decisions", "2 of 10 agreed", "likely 6 to 51%", "below"],
      ["Reply drafts", "90 of 90 agreed", "likely 96 to 100%", "above"],
    ]);
  });

  it("is above the bar only when the low end of the range is", () => {
    for (const [agreed, total] of [
      [1, 1],
      [5, 5],
      [15, 15],
      [48, 54],
      [195, 230],
    ]) {
      expect(verdict(agreed, total), `${agreed} of ${total}`).toBe("unclear");
    }
    for (const [agreed, total] of [
      [16, 16],
      [49, 54],
      [196, 230],
    ]) {
      expect(verdict(agreed, total), `${agreed} of ${total}`).toBe("above");
    }
  });

  it("gives no verdict before a feature has five reviews", () => {
    // The range alone would call the first three "below" 80%, and 1 of 1 "above" 20%.
    for (const [agreed, total] of [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 4],
      [0, 4],
    ]) {
      expect(verdict(agreed, total), `${agreed} of ${total}`).toBe("unclear");
    }
    expect(verdict(1, 1, 20)).toBe("unclear");
    expect(verdict(4, 4, 20)).toBe("unclear");
    expect(verdict(2, 5)).toBe("below");
    expect(verdict(3, 5)).toBe("unclear");
    expect(verdict(5, 5, 20)).toBe("above");
  });

  it("counts spellings that differ in capitals or spaces as one, and shows the last one used", () => {
    const rows = agreementBy(
      [
        ...reviews("Refund decisions", 8, 9, { loggedAt: daysAgo(2) }),
        ...reviews("refund decisions", 8, 8, { loggedAt: daysAgo(1) }),
        ...reviews(" Refund  decisions ", 8, 8, { loggedAt: daysAgo(3) }),
        ...reviews("Refund decision", 1, 1),
      ],
      "feature"
    );
    expect(rows.map((r) => [r.name, countText(r), rangeText(r, 80), r.verdict])).toEqual([
      ["refund decisions", "24 of 25 agreed", "likely 80.5 to 99%", "above"],
      ["Refund decision", "1 of 1 agreed", "likely 21 to 100%", "unclear"],
    ]);
    const people = [
      ...reviews("f", 1, 1, { reviewer: "ana", loggedAt: "soon" }),
      ...reviews("f", 0, 1, { reviewer: "Ana" }),
    ];
    expect(agreementBy(people, "reviewer").map((r) => [r.name, r.total])).toEqual([["Ana", 2]]);
  });

  it("is at the bar when plenty of reviews put it right there", () => {
    expect(verdict(400, 500)).toBe("at");
    expect(verdict(4000, 5000)).toBe("at");
    expect(verdict(8, 10)).toBe("unclear");
  });

  it("follows the team's own bar", () => {
    expect(verdict(49, 54, 95)).toBe("unclear");
    expect(verdict(49, 54, 97)).toBe("below");
    expect(verdict(2, 10, 5)).toBe("above");
  });

  it("puts reviews without a name under words that say so", () => {
    const unnamed = [...reviews(undefined, 1, 2), ...reviews("  ", 0, 1)];
    expect(agreementBy(unnamed, "feature").map((r) => [r.name, r.agreed, r.total])).toEqual([
      ["No feature named", 1, 3],
    ]);
    expect(agreementBy(unnamed, "reviewer")[0].name).toBe("No reviewer named");
  });

  it("leaves out a review that doesn't say whether the reviewer agreed", () => {
    const blank = { ...reviews("f", 0, 1)[0], agreedWithModel: undefined } as unknown as HitlReview;
    expect(agreementBy([blank], "feature")).toEqual([]);
    expect(agreementBy([blank, ...reviews("f", 1, 1)], "feature")[0].total).toBe(1);
    expect(agreementBy([], "feature")).toEqual([]);
  });

  it("breaks a tie by the number of reviews, then by name", () => {
    const rows = agreementBy(
      [...reviews("b", 1, 2), ...reviews("a", 1, 2), ...reviews("c", 5, 10)],
      "feature"
    );
    expect(rows.map((r) => r.name)).toEqual(["c", "a", "b"]);
  });
});

describe("rangeText and verdictText", () => {
  it("shows a decimal when a whole percent would read as the bar itself", () => {
    const [short] = agreementBy(reviews("f", 15, 15), "feature");
    expect(rangeText(short, 80)).toBe("likely 79.6 to 100%");
    const [clear] = agreementBy(reviews("f", 49, 54), "feature");
    expect(rangeText(clear, 80)).toBe("likely 80.1 to 96%");
    expect(rangeText(clear)).toBe("likely 80 to 96%");
  });

  it("names the team's bar", () => {
    expect(verdictText("above", 85)).toBe("Above your 85% bar");
    expect(verdictText("below", 85)).toBe("Below your 85% bar");
    expect(verdictText("at", 85)).toBe("About at your 85% bar");
    expect(verdictText("unclear", 85)).toBe("Too few to judge");
  });
});

describe("reviewsWithin", () => {
  it("keeps the last 90 days, future dates included, and all of them for null", () => {
    const list = [
      ...reviews("old", 1, 1, { loggedAt: daysAgo(91) }),
      ...reviews("edge", 1, 1, { loggedAt: daysAgo(90) }),
      ...reviews("new", 1, 1),
      ...reviews("ahead", 1, 1, { loggedAt: daysAgo(-3) }),
      ...reviews("undated", 1, 1, { loggedAt: "soon" }),
    ];
    expect(reviewsWithin(list, 90, NOW).map((r) => r.feature)).toEqual(["edge", "new", "ahead"]);
    expect(reviewsWithin(list, null, NOW)).toHaveLength(5);
  });
});

describe("validBar", () => {
  it("is a whole percent from 1 to 99", () => {
    expect([1, 80, 99, "85"].map(validBar)).toEqual([1, 80, 99, 85]);
    for (const v of [0, 100, 82.5, -5, "", " ", "high", null, undefined, NaN]) {
      expect(validBar(v), String(v)).toBeNull();
    }
  });
});
