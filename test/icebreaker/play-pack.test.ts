// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BINGO_LISTS } from "@/lib/icebreaker/bingo-lists";
import { cleanGameLine } from "@/lib/icebreaker/games-state";
import {
  BINGO_TITLE_MAX,
  PLAY_PACK_MAX_CHARS,
  bingoLink,
  cardHash,
  cluesLink,
  packBingo,
  packClues,
  readBingoPack,
  readCardLink,
  readCluesPack,
  readPlayHash,
  type BingoPackSource,
} from "@/lib/icebreaker/play-pack";
import { packJson } from "@/lib/utils/hash-pack";

/**
 * The play links (P3.9 B2): a bingo round and an escape chain's clues,
 * packed after the `#`. Every read is hostile: size first, a strict shape,
 * cleaned text, words unique ignoring case, enough words for the size.
 */

const W = "語"; // a 3-byte character
const WORDS = Array.from({ length: 12 }, (_, i) => `Word ${i + 1}`);
const ROUND: BingoPackSource = {
  roundId: "ABCD2345",
  title: "Sprint",
  words: WORDS,
  size: 3,
  free: false,
};
const raw = (value: unknown) => packJson(value, 100_000)!;

describe("bingo packs", () => {
  it("round-trips a round of its own words", () => {
    const packed = packBingo(ROUND)!;
    expect(readBingoPack(packed)).toEqual({
      r: "ABCD2345",
      title: "Sprint",
      words: WORDS,
      size: 3,
      free: false,
    });
  });

  it("names a built-in list instead of carrying it, so the link fits a QR code", () => {
    const agile = BINGO_LISTS[0];
    const src = { ...ROUND, words: agile.words, list: agile.id, size: 5 as const, free: true };
    const packed = packBingo(src)!;
    expect(packed.length).toBeLessThan(120);
    expect(readBingoPack(packed)).toMatchObject({ words: agile.words, list: "agile", free: true });
    // Words that differ from the list's go in full.
    const edited = packBingo({ ...src, words: [...agile.words.slice(1)] })!;
    expect(edited.length).toBeGreaterThan(packed.length);
    expect(readBingoPack(edited)?.list).toBeUndefined();
  });

  it("fits its caps in 3-byte text: 40 words of 32 characters and a 60-character title", () => {
    const src: BingoPackSource = {
      roundId: "ABCD2345",
      title: W.repeat(BINGO_TITLE_MAX),
      words: Array.from({ length: 40 }, (_, i) => `${i}`.padEnd(32, W)),
      size: 5,
      free: true,
    };
    const packed = packBingo(src)!;
    expect(packed).not.toBeNull();
    expect(packed.length).toBeGreaterThan(5_000);
    expect(packed.length).toBeLessThanOrEqual(PLAY_PACK_MAX_CHARS);
    expect(readBingoPack(packed)?.words).toHaveLength(40);
  });

  it("refuses junk, unknown keys, repeats, too few words and words over the cap", () => {
    const ok = { v: 1, r: "ABCD2345", w: WORDS, s: 3 };
    expect(readBingoPack(raw(ok))).not.toBeNull();
    expect(readBingoPack(raw({ ...ok, x: 1 }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, v: 2 }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, r: "ABCD234O" }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, s: 6 }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, f: true }))).toBeNull(); // a free centre on 3×3
    expect(readBingoPack(raw({ ...ok, w: [...WORDS, "WORD 1"] }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, w: WORDS.slice(0, 8) }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, s: 5, w: WORDS }))).toBeNull(); // 12 < 25
    expect(readBingoPack(raw({ ...ok, w: [...WORDS.slice(1), "x".repeat(33)] }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, b: "agile" }))).toBeNull(); // both words and a list
    expect(readBingoPack(raw({ v: 1, r: "ABCD2345", b: "nope", s: 3 }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, t: 7 }))).toBeNull();
    expect(readBingoPack(raw({ ...ok, t: "x".repeat(61) }))).toBeNull();
    expect(readBingoPack(raw([1, 2]))).toBeNull();
    expect(readBingoPack("not base64!")).toBeNull();
    expect(readBingoPack("A".repeat(PLAY_PACK_MAX_CHARS + 1))).toBeNull();
  });

  it("refuses a planted bidi control, which the host's own text never carries", () => {
    const planted = [...WORDS.slice(1), "Ship‮it"];
    expect(readBingoPack(raw({ v: 1, r: "ABCD2345", w: planted, s: 3 }))).toBeNull();
    // The host's words are cleaned before a round is frozen.
    expect(cleanGameLine("Ship‮it", 32)).toBe("Shipit");
  });
});

describe("clue packs", () => {
  it("round-trips the chain and how many play, 2 to 8", () => {
    expect(readCluesPack(packClues("stuck-release", 5)!)).toEqual({
      chain: "stuck-release",
      players: 5,
    });
    expect(packClues("stuck-release", 9)).toBeNull();
    expect(readCluesPack(raw({ v: 1, c: "stuck-release", p: 1 }))).toBeNull();
    expect(readCluesPack(raw({ v: 1, c: "other", p: 3 }))).toBeNull();
    expect(readCluesPack(raw({ v: 1, c: "stuck-release", p: 3, x: 1 }))).toBeNull();
  });
});

describe("links and fragments", () => {
  it("builds the play links under /icebreaker/play, after the #", () => {
    expect(bingoLink("https://x.test", ROUND)).toMatch(
      /^https:\/\/x\.test\/icebreaker\/play#bingo=[\w-]+$/
    );
    expect(cluesLink("https://x.test", "stuck-release", 4)).toMatch(
      /^https:\/\/x\.test\/icebreaker\/play#clues=[\w-]+$/
    );
  });

  it("reads a card's code and marks, dropping either when it isn't the card's", () => {
    const packed = packBingo(ROUND)!;
    expect(readPlayHash(cardHash(packed, "7KQ2MX", "7"))).toMatchObject({
      kind: "bingo",
      packed,
      code: "7KQ2MX",
      marks: "7",
    });
    expect(readPlayHash(cardHash(packed, "7KQ2M0", "7"))).toMatchObject({
      code: null,
      marks: null,
    });
    expect(readPlayHash(cardHash(packed, "7KQ2MX", "zzzz"))).toMatchObject({
      code: "7KQ2MX",
      marks: null,
    });
    expect(readPlayHash(`#bingo=${packed}`)).toMatchObject({ code: null, marks: null });
    expect(readPlayHash(`#clues=${packClues("stuck-release", 3)}`)).toEqual({
      kind: "clues",
      play: { chain: "stuck-release", players: 3 },
    });
    expect(readPlayHash(`#bingo=${packed}&clues=${packClues("stuck-release", 3)}`)).toBeNull();
    expect(readPlayHash("#nothing")).toBeNull();
    expect(readPlayHash("")).toBeNull();
  });

  it("takes a player's card from a pasted link, once it holds a card", () => {
    const link = bingoLink("https://x.test", ROUND)!;
    expect(readCardLink(link)).toBeNull();
    const withCard = `Here: ${link}&c=7KQ2MX&m=0 `;
    expect(readCardLink(withCard)).toMatchObject({ code: "7KQ2MX", play: { r: "ABCD2345" } });
    expect(readCardLink("7KQ2MX")).toBeNull();
  });
});
