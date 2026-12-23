import { describe, it, expect } from "vitest";
import { leadSentence, leaders } from "@/lib/prioritization/ties";

/**
 * The shared tie helpers (audit V3 R04): the rows tied for first are taken
 * whole, never just the first one stored, and the sentence names them all.
 */

const same = (a: number, b: number) => a === b;

describe("leaders", () => {
  it("takes every row that ties with the first, and the runner-up after them", () => {
    expect(leaders([], same)).toEqual({ lead: [], next: null });
    expect(leaders([5], same)).toEqual({ lead: [5], next: null });
    expect(leaders([5, 3, 3], same)).toEqual({ lead: [5], next: 3 });
    expect(leaders([5, 5, 5, 2], same)).toEqual({ lead: [5, 5, 5], next: 2 });
    expect(leaders([4, 4], same)).toEqual({ lead: [4, 4], next: null });
  });
});

describe("leadSentence", () => {
  const phrase = { one: "leads at RICE", tie: "tie at RICE" };

  it("says one leader leads, and a tie ties, with the runner-up when given", () => {
    expect(leadSentence(["“A”"], "9", phrase, { name: "“B”", at: "7" })).toBe(
      "“A” leads at RICE 9; “B” follows at 7."
    );
    expect(leadSentence(["“A”", "“B”"], "9", phrase, { name: "“C”", at: "7" })).toBe(
      "“A” and “B” tie at RICE 9; “C” follows at 7."
    );
    expect(leadSentence(["“A”", "“B”", "“C”"], "9", phrase, null)).toBe(
      "“A”, “B” and “C” tie at RICE 9."
    );
  });
});
