import { describe, expect, it } from "vitest";
import { packJson, unpackJson } from "@/lib/utils/hash-pack";
import { toBase64Url } from "@/lib/realtime/vote-room/crypto";

/**
 * The link packer: UTF-8 JSON as base64url, for a link's fragment. Every
 * string is made well-formed first; every read refuses what it can't trust.
 */

const bytes = (s: string) => toBase64Url(new TextEncoder().encode(s));

describe("packJson / unpackJson", () => {
  it("round-trips objects, arrays, numbers, booleans and any script", () => {
    const value = {
      v: 1,
      t: "Retro — what went well? مرحبا 日本語 😀",
      list: ["a", "b", 3, true, null],
      nested: { ok: false, n: -1.5 },
    };
    const packed = packJson(value, 10_000);
    expect(packed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(unpackJson(packed!, 10_000)).toEqual(value);
  });

  it("writes only base64url characters, unpadded", () => {
    for (const v of [{}, [], "x", 0, { a: "??>>~~" }]) {
      const packed = packJson(v, 1000)!;
      expect(packed).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(packed).not.toContain("=");
    }
  });

  it("refuses to pack past maxChars, and packs exactly at it", () => {
    const value = { t: "x".repeat(100) };
    const packed = packJson(value, 10_000)!;
    expect(packJson(value, packed.length)).toBe(packed);
    expect(packJson(value, packed.length - 1)).toBeNull();
  });

  it("refuses to unpack past maxChars, before reading it", () => {
    const packed = packJson({ t: "hello" }, 1000)!;
    expect(unpackJson(packed, packed.length)).toEqual({ t: "hello" });
    expect(unpackJson(packed, packed.length - 1)).toBeNull();
  });

  it("drops lone surrogates from every string, keys included, before packing", () => {
    const packed = packJson({ ["k\uD800"]: "a\uDC00b😀", list: ["\uD83D"] }, 1000)!;
    expect(unpackJson(packed, 1000)).toEqual({ k: "ab😀", list: [""] });
  });

  it("packs a Date as its ISO text, as JSON does", () => {
    const at = new Date("2026-11-30T09:00:00.000Z");
    expect(unpackJson(packJson({ at }, 1000)!, 1000)).toEqual({ at: "2026-11-30T09:00:00.000Z" });
  });

  it("returns null for what JSON can't write", () => {
    expect(packJson(undefined, 1000)).toBeNull();
    expect(packJson(() => 1, 1000)).toBeNull();
    expect(packJson(BigInt(1), 1000)).toBeNull();
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    expect(packJson(cycle, 1000)).toBeNull();
  });

  it("refuses a character outside base64url, and a non-canonical spelling", () => {
    const packed = packJson({ t: "hi" }, 1000)!;
    expect(unpackJson(`${packed}=`, 1000)).toBeNull();
    expect(unpackJson(packed.replace(/.$/, "+"), 1000)).toBeNull();
    expect(unpackJson(`${packed.slice(0, 4)} ${packed.slice(4)}`, 1000)).toBeNull();
    // One character over a whole group can't be base64url.
    expect(unpackJson("A", 1000)).toBeNull();
    // "eyJ0IjoiaGkifQ" is canonical; "eyJ0IjoiaGkifR" isn't (unused bits set).
    expect(unpackJson(bytes('{"t":"hi"}'), 1000)).toEqual({ t: "hi" });
    expect(unpackJson(`${bytes('{"t":"hi"}').slice(0, -1)}R`, 1000)).toBeNull();
  });

  it("refuses bytes that aren't UTF-8", () => {
    const bad = toBase64Url(new Uint8Array([0x7b, 0x22, 0x74, 0x22, 0x3a, 0x22, 0xff, 0x22, 0x7d]));
    expect(unpackJson(bad, 1000)).toBeNull();
    // An encoded lone surrogate (CESU-style) is refused too.
    const cesu = toBase64Url(new Uint8Array([0x22, 0xed, 0xa0, 0x80, 0x22]));
    expect(unpackJson(cesu, 1000)).toBeNull();
  });

  it("refuses text that isn't JSON", () => {
    expect(unpackJson(bytes("{not json"), 1000)).toBeNull();
    expect(unpackJson(bytes(""), 1000)).toBeNull();
    expect(unpackJson(bytes("{} trailing"), 1000)).toBeNull();
  });

  it("refuses anything that isn't a string", () => {
    expect(unpackJson(42 as unknown as string, 1000)).toBeNull();
    expect(unpackJson(null as unknown as string, 1000)).toBeNull();
  });
});
