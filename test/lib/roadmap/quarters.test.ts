/**
 * quarterIndex reads "Qn YYYY" as well as "YYYY Qn" (the OKR intent wrote
 * the quarter-first form before Phase 8, and people type it), and still
 * refuses what isn't a quarter. isQuarterText, which checks a write, takes
 * only a whole value that is one quarter.
 */

import { describe, expect, it } from "vitest";
import { isQuarterText, quarterIndex, quarterLabel } from "@/lib/roadmap/quarters";

describe("quarterIndex", () => {
  it('reads "Qn YYYY" as the same quarter as "YYYY Qn"', () => {
    expect(quarterIndex("Q2 2026")).toBe(quarterIndex("2026 Q2"));
    expect(quarterIndex("Q2 2026")).not.toBe(0);
    expect(quarterIndex("q4-2026")).toBe(quarterIndex("2026-Q4"));
    expect(quarterLabel(quarterIndex("Q1 2027"))).toBe("2027 Q1");
  });

  it("keeps refusing what isn't a quarter", () => {
    expect(quarterIndex("Q5 2026")).toBe(0);
    expect(quarterIndex("Q1 1800")).toBe(0);
    expect(quarterIndex("Q1 20261")).toBe(0);
    expect(quarterIndex("Spring 2026")).toBe(0);
    expect(quarterIndex("")).toBe(0);
    expect(quarterIndex(null)).toBe(0);
  });

  it("refuses a quarter or year with extra digits instead of reading part of it", () => {
    // These read as 2026 Q1, Q2 and Q3, so the agent's add_epic stored a typo as another quarter.
    for (const q of ["2026 Q14", "2026 Q20", "2026-Q10", "12026 Q3", "Q3 12026"]) {
      expect(quarterIndex(q), q).toBe(0);
    }
    // A quarter beside other text still reads.
    expect(quarterLabel(quarterIndex("FY2026 Q1"))).toBe("2026 Q1");
    expect(quarterLabel(quarterIndex("2026 Q1-Q2"))).toBe("2026 Q1");
    expect(quarterLabel(quarterIndex("2026q4"))).toBe("2026 Q4");
  });

  it("reads the year-first form first when a string holds both", () => {
    expect(quarterIndex("2026 Q3 (was Q1 2027)")).toBe(quarterIndex("2026 Q3"));
  });
});

describe("isQuarterText", () => {
  it("takes a whole value that is one quarter, in each spelling", () => {
    for (const q of ["2026 Q3", "2026-Q3", "2026q3", "Q3 2026", "q4-2026", " 2026 Q1 "]) {
      expect(isQuarterText(q), q).toBe(true);
    }
  });

  it("refuses a quarter inside other text, which quarterIndex would read as another", () => {
    for (const q of ["2026 Q14", "12026 Q3", "2026 Q3 (was Q1 2027)", "Q5 2026", "1800 Q1"]) {
      expect(isQuarterText(q), q).toBe(false);
    }
    for (const q of ["", "next spring", null, undefined, 20263])
      expect(isQuarterText(q)).toBe(false);
  });
});
