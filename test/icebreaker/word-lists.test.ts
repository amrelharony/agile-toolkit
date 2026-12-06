// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  BINGO_LISTS,
  BINGO_LIST_IDS,
  BINGO_WORD_MAX,
  bingoListById,
} from "@/lib/icebreaker/bingo-lists";
import { wordsNeeded } from "@/lib/icebreaker/bingo";
import { DRAW_LEVELS, DRAW_WORDS, DRAW_WORD_MAX, drawWordById } from "@/lib/icebreaker/draw-words";
import { ICEBREAKER_GAME_LIMITS as L } from "@/lib/icebreaker/games-state";
import { BINGO_PACK_WORDS } from "@/lib/icebreaker/play-pack";

/**
 * The built-in bingo lists and words to draw (P3.9 B2), in our own words:
 * the caps the games store and the play links hold them to, every word
 * once, enough words for the biggest card, and nothing off limits.
 */

const key = (w: string) => w.replace(/\s+/g, " ").trim().toLowerCase();
const OFF_LIMITS =
  /\b(beer|wine|drunk|alcohol|pub|church|pray|god|vote|election|politics|sick|ill|diet|weight|fat|salary|money|broke)\b/i;

describe("the built-in bingo lists", () => {
  it("are Agile words, Meeting moments and Remote calls, at the games store's caps", () => {
    expect(BINGO_LISTS.map((l) => l.id)).toEqual([...BINGO_LIST_IDS]);
    expect(BINGO_LISTS.map((l) => l.name)).toEqual([
      "Agile words",
      "Meeting moments",
      "Remote calls",
    ]);
    expect(BINGO_WORD_MAX).toBe(L.bingoWord);
    for (const list of BINGO_LISTS) {
      expect(list.words.length, list.id).toBeGreaterThanOrEqual(wordsNeeded(5, false));
      expect(list.words.length, list.id).toBeLessThanOrEqual(BINGO_PACK_WORDS.max);
      expect(new Set(list.words.map(key)).size, list.id).toBe(list.words.length);
      for (const w of list.words) {
        expect(w.length, w).toBeLessThanOrEqual(BINGO_WORD_MAX);
        expect(w, w).toBe(w.trim());
        expect(w, w).not.toMatch(OFF_LIMITS);
      }
    }
    expect(bingoListById("remote")?.name).toBe("Remote calls");
    expect(bingoListById("nope")).toBeUndefined();
  });
});

describe("the built-in words to draw", () => {
  it("hold thirty a level, each once across the levels, at the games store's cap", () => {
    expect(DRAW_WORD_MAX).toBe(L.drawWord);
    for (const lvl of DRAW_LEVELS) {
      expect(
        DRAW_WORDS.filter((w) => w.level === lvl),
        lvl
      ).toHaveLength(30);
    }
    expect(new Set(DRAW_WORDS.map((w) => w.id)).size).toBe(DRAW_WORDS.length);
    expect(new Set(DRAW_WORDS.map((w) => key(w.text))).size).toBe(DRAW_WORDS.length);
    for (const w of DRAW_WORDS) {
      expect(w.id).toMatch(/^ib_dw_[ewa]\d{2}$/);
      expect(w.text.length, w.text).toBeLessThanOrEqual(DRAW_WORD_MAX);
      expect(w.text, w.text).not.toMatch(OFF_LIMITS);
    }
    expect(drawWordById("ib_dw_e01")?.text).toBe("House");
  });
});
