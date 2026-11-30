import { describe, expect, it } from "vitest";
import { wellFormed } from "@/lib/utils/well-formed";
import { wellFormed as fromAsyncPack } from "@/lib/estimation/async-pack";

/** One copy of the lone-surrogate filter, shared by the link packers. */

describe("wellFormed", () => {
  it("drops lone high and low surrogates and keeps pairs whole", () => {
    expect(wellFormed("a\uD800b\uDC00c😀")).toBe("abc😀");
    expect(wellFormed("\uD83D")).toBe("");
    expect(wellFormed("x\uDE00")).toBe("x");
    // A high surrogate followed by another high one: the first goes.
    expect(wellFormed("\uD83D😀")).toBe("😀");
  });

  it("leaves plain and well-formed text as it is", () => {
    for (const s of ["", "plain", "مرحبا", "日本語", "👩🏽‍💻 at work", "line\nbreak"]) {
      expect(wellFormed(s)).toBe(s);
    }
  });

  it("makes text UTF-8 can carry: encoding round-trips", () => {
    const out = wellFormed("ok\uD800 then 😀 and \uDFFF end");
    expect(new TextDecoder().decode(new TextEncoder().encode(out))).toBe(out);
  });

  it("is the same function Planning Poker's async pack re-exports", () => {
    expect(fromAsyncPack).toBe(wellFormed);
  });
});
