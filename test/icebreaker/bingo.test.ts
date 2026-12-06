// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  BINGO_PRINT_MAX,
  bingoCard,
  bingoLines,
  bingoStanding,
  calledSquares,
  checkCard,
  freeSquare,
  isCardCode,
  isRoundId,
  marksFrom,
  marksText,
  newCardCode,
  newRoundId,
  printCardCodes,
  printedCardsMarkdown,
  readCardCode,
  standingText,
  wordsNeeded,
  type BingoSource,
} from "@/lib/icebreaker/bingo";
import { VISITOR_CODE_ALPHABET } from "@/lib/realtime/visitor-rooms";

/**
 * Bingo cards (the tools plan's phase 3, P3.9 B2): a card is laid out from
 * the round and the card's code alone, so a phone and the host's page make
 * the same card; lines run every way and the free centre counts; a card is
 * checked against the words called; a phone's marks round-trip through
 * their base-36 bitmask; printed cards carry codes the check takes.
 */

const WORDS = Array.from({ length: 30 }, (_, i) => `word ${i + 1}`);
const SRC: BingoSource = { r: "ABCD2345", words: WORDS, size: 5, free: true };

describe("ids and codes", () => {
  it("makes round ids and card codes from the visitor codes' alphabet", () => {
    for (let i = 0; i < 50; i++) {
      const r = newRoundId();
      const c = newCardCode();
      expect(isRoundId(r)).toBe(true);
      expect(isCardCode(c)).toBe(true);
      expect((r + c).split("").every((ch) => VISITOR_CODE_ALPHABET.includes(ch))).toBe(true);
    }
    expect(isCardCode("ABC12O")).toBe(false); // 1 and O are never in a code
    expect(isRoundId("ABCD234")).toBe(false);
  });

  it("reads a typed code forgivingly", () => {
    expect(readCardCode(" 7kq-2mx ")).toBe("7KQ2MX");
    expect(readCardCode("7KQ 2MX")).toBe("7KQ2MX");
    expect(readCardCode("7KQ2M")).toBeNull();
    expect(readCardCode("7KQ2M0")).toBeNull();
  });
});

describe("a card", () => {
  it("is the same for the same round and code, and another for another code", () => {
    const a = bingoCard(SRC, "7KQ2MX");
    expect(bingoCard(SRC, "7KQ2MX")).toEqual(a);
    expect(bingoCard(SRC, "7KQ2MY")).not.toEqual(a);
    expect(bingoCard({ ...SRC, r: "ABCD2346" }, "7KQ2MX")).not.toEqual(a);
  });

  it("holds size² squares, each word once, with the free centre on 5×5 only", () => {
    const five = bingoCard(SRC, "7KQ2MX");
    expect(five).toHaveLength(25);
    expect(five[12]).toBeNull();
    expect(freeSquare(5, true)).toBe(12);
    const words = five.filter((w): w is string => w !== null);
    expect(new Set(words).size).toBe(24);
    expect(words.every((w) => WORDS.includes(w))).toBe(true);

    const three = bingoCard({ ...SRC, size: 3, free: true }, "7KQ2MX");
    expect(three).toHaveLength(9);
    expect(three.every((w) => w !== null)).toBe(true);
    expect(wordsNeeded(5, true)).toBe(24);
    expect(wordsNeeded(5, false)).toBe(25);
    expect(wordsNeeded(4, true)).toBe(16);
    expect(freeSquare(4, true)).toBe(-1);
  });
});

describe("lines and standing", () => {
  it("runs rows, columns and both diagonals", () => {
    const lines = bingoLines(3);
    expect(lines).toHaveLength(8);
    expect(lines.map((l) => l.name)).toEqual([
      "row 1",
      "row 2",
      "row 3",
      "column 1",
      "column 2",
      "column 3",
      "the diagonal from the top left",
      "the diagonal from the top right",
    ]);
    expect(lines[7].squares).toEqual([2, 4, 6]);
  });

  it("finds a full line in every direction, and counts what's left on the closest", () => {
    const marked = (idx: number[], n = 9) => Array.from({ length: n }, (_, i) => idx.includes(i));
    expect(standingText(bingoStanding(3, marked([3, 4, 5])))).toBe("Bingo on row 2.");
    expect(standingText(bingoStanding(3, marked([2, 5, 8])))).toBe("Bingo on column 3.");
    expect(standingText(bingoStanding(3, marked([0, 4, 8])))).toBe(
      "Bingo on the diagonal from the top left."
    );
    expect(standingText(bingoStanding(3, marked([0, 4])))).toBe(
      "1 square left on the closest line."
    );
    expect(standingText(bingoStanding(3, marked([])))).toBe("3 squares left on the closest line.");
  });

  it("counts the free centre as marked", () => {
    const marks = Array.from({ length: 25 }, (_, i) => [10, 11, 13, 14].includes(i));
    expect(bingoStanding(5, marks, 12).line).toBe("row 3");
    expect(bingoStanding(5, marks).line).toBeNull();
  });

  it("checks a card against the words called, ignoring case and spaces", () => {
    const card = bingoCard(SRC, "7KQ2MX");
    const row1 = card.slice(0, 5) as string[];
    expect(
      calledSquares(
        card,
        row1.map((w) => `  ${w.toUpperCase()} `)
      ).slice(0, 5)
    ).toEqual([true, true, true, true, true]);
    expect(checkCard(SRC, "7KQ2MX", row1)).toMatchObject({ line: "row 1", left: 0 });
    expect(checkCard(SRC, "7KQ2MX", row1.slice(0, 3))).toMatchObject({ line: null });
    // The free centre's row needs only four words.
    const middle = card.slice(10, 15).filter((w): w is string => w !== null);
    expect(middle).toHaveLength(4);
    expect(checkCard(SRC, "7KQ2MX", middle).line).toBe("row 3");
  });
});

describe("a phone's marks", () => {
  it("round-trips through base 36, never marking the free centre", () => {
    const marks = Array.from({ length: 25 }, (_, i) => i % 3 === 0);
    const text = marksText(marks, 12);
    expect(text).toMatch(/^[0-9a-z]+$/);
    const back = marksFrom(text, 25, 12);
    expect(back).toEqual(marks.map((m, i) => (i === 12 ? false : m)));
    expect(marksText(Array(9).fill(false))).toBe("0");
  });

  it("refuses marks that aren't a card's", () => {
    expect(marksFrom("ZZ", 9)).toBeNull();
    expect(marksFrom("", 9)).toBeNull();
    expect(marksFrom("zzzz", 9)).toBeNull(); // past a 3×3 card's squares
    expect(marksFrom("7", 9)).toEqual([true, true, true, false, false, false, false, false, false]);
  });
});

describe("printed cards", () => {
  it("makes the same different codes every time, 1 to 40", () => {
    const codes = printCardCodes("ABCD2345", 12);
    expect(codes).toHaveLength(12);
    expect(new Set(codes).size).toBe(12);
    expect(codes.every(isCardCode)).toBe(true);
    expect(printCardCodes("ABCD2345", 12)).toEqual(codes);
    expect(printCardCodes("ABCD2346", 12)).not.toEqual(codes);
    expect(printCardCodes("ABCD2345", 999)).toHaveLength(BINGO_PRINT_MAX);
    expect(printCardCodes("ABCD2345", 0)).toHaveLength(1);
  });

  it("prints each card as a table headed by its code, laid out as the phone's", () => {
    const [code] = printCardCodes("ABCD2345", 1);
    const md = printedCardsMarkdown({ ...SRC, title: "Sprint | review" }, [code]);
    expect(md).toContain(`## Sprint \\| review: card ${code}`);
    expect(md).toContain("| Free |");
    const card = bingoCard(SRC, code);
    expect(md).toContain(`| ${(card.slice(0, 5) as string[]).join(" | ")} |`);
  });
});
