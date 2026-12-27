import { describe, expect, it } from "vitest";
import { storableJson, wellFormed } from "@/lib/utils/well-formed";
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

describe("storableJson", () => {
  it("is the very same value when a jsonb can hold it", () => {
    const value = { a: "😀 \t \u0001", b: [1, null, { c: "a \\ typed" }] };
    expect(storableJson(value)).toBe(value);
    expect(storableJson(undefined)).toBeUndefined();
  });

  it("drops halves of a pair and NULs, wherever they are, and nothing else", () => {
    const value = {
      "k\u0000": ["\ud83d", "a\ude00b", "\ud83d\u0000\ude00"],
      typed: "\\u0000 \\",
      n: 1.5,
      deep: { text: 'line\n"quoted" 😀 \ud83d' },
    };
    const before = JSON.stringify(value);
    expect(storableJson(value)).toEqual({
      k: ["", "ab", ""],
      typed: "\\u0000 \\",
      n: 1.5,
      deep: { text: 'line\n"quoted" 😀 ' },
    });
    expect(JSON.stringify(value)).toBe(before);
  });
});
