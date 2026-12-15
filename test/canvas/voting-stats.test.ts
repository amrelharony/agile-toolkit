/**
 * A vote's results (Canvas round 2, PR 11, lib/vote-stats): each option's
 * count, a tie listed rather than settled, the average and median for a
 * numeric scale, a consensus when every vote agrees; options typed as a
 * comma list.
 */
import { describe, expect, it } from "vitest";
import {
  VOTE_OPTIONS_MAX,
  VOTE_OPTION_MAX_LEN,
  formatResult,
  isNumericScale,
  newRoundPatch,
  optionNumber,
  parseVoteOptions,
  sameOptions,
  voteResults,
} from "@/app/(tools)/canvas/lib/vote-stats";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { votingFixture } from "./object-fixtures";

const FIB = ["1", "2", "3", "5", "8", "13", "?", "☕"];

describe("voteResults", () => {
  it("counts each option in the scale's order; a ballot for no option isn't one", () => {
    const r = voteResults({ options: FIB, votes: { a: "3", b: "5", c: "3", d: "gone" } });
    expect(r.total).toBe(3);
    expect(r.counts.filter((c) => c.count > 0)).toEqual([
      { option: "3", count: 2 },
      { option: "5", count: 1 },
    ]);
    expect(r.top).toEqual(["3"]);
    expect(r.consensus).toBe(false);
  });

  it("lists a tie instead of picking the first", () => {
    const r = voteResults({ options: FIB, votes: { a: "3", b: "13", c: "?", d: "13", e: "3" } });
    expect(r.top).toEqual(["3", "13"]);
  });

  it("averages and takes the median of the numbers on a numeric scale, leaving ? and ☕ out", () => {
    const r = voteResults({ options: FIB, votes: { a: "3", b: "5", c: "8", d: "?", e: "☕" } });
    expect(r.average).toBeCloseTo(16 / 3);
    expect(r.median).toBe(5);
    const even = voteResults({ options: FIB, votes: { a: "3", b: "5", c: "8", d: "13" } });
    expect(even.median).toBe(6.5);
  });

  it("gives no numbers for a scale that isn't numeric", () => {
    const r = voteResults({ options: ["XS", "S", "M", "L"], votes: { a: "S", b: "M" } });
    expect(r.average).toBeNull();
    expect(r.median).toBeNull();
  });

  it("calls two or more agreeing votes a consensus, and nothing with no votes", () => {
    expect(voteResults({ options: FIB, votes: { a: "5", b: "5", c: "5" } }).consensus).toBe(true);
    expect(voteResults({ options: FIB, votes: { a: "5" } }).consensus).toBe(false);
    const none = voteResults({ options: FIB, votes: {} });
    expect(none).toMatchObject({ total: 0, top: [], consensus: false, average: null });
  });

  it("formats a result to one decimal at most", () => {
    expect(formatResult(16 / 3)).toBe("5.3");
    expect(formatResult(5)).toBe("5");
  });
});

describe("numbers on a scale", () => {
  it("reads whole numbers, decimals, halves and fractions", () => {
    expect(optionNumber("13")).toBe(13);
    expect(optionNumber("0.5")).toBe(0.5);
    expect(optionNumber("0,5")).toBe(0.5);
    expect(optionNumber("½")).toBe(0.5);
    expect(optionNumber("1/2")).toBe(0.5);
    expect(optionNumber("+2")).toBe(2);
    for (const word of ["?", "☕", "XL", "", "1/0"]) expect(optionNumber(word)).toBeNull();
  });

  it("is numeric when two or more, and most, of its options are numbers", () => {
    expect(isNumericScale(FIB)).toBe(true);
    expect(isNumericScale(["XS", "S", "M"])).toBe(false);
    expect(isNumericScale(["1", "?", "☕", "XL"])).toBe(false);
  });
});

describe("custom options, a comma list", () => {
  it("trims, drops blanks and repeats, and keeps the order", () => {
    expect(parseVoteOptions(" 0, ½ ,1,, 2, 1, 3 ")).toEqual(["0", "½", "1", "2", "3"]);
    expect(parseVoteOptions(" , ,")).toEqual([]);
  });

  it("keeps to the validator's caps, so the vote still syncs", () => {
    const many = Array.from({ length: 80 }, (_, i) => `o${i}`).join(",");
    expect(parseVoteOptions(many)).toHaveLength(VOTE_OPTIONS_MAX);
    const long = parseVoteOptions("x".repeat(300));
    expect(long[0]).toHaveLength(VOTE_OPTION_MAX_LEN);
    const v = votingFixture({ ...newRoundPatch(votingFixture()), options: parseVoteOptions(many) });
    expect(isValidObject(v)).toBe(true);
  });

  it("compares lists in order", () => {
    expect(sameOptions(["1", "2"], ["1", "2"])).toBe(true);
    expect(sameOptions(["1", "2"], ["2", "1"])).toBe(false);
  });
});
