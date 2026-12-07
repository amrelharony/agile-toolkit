// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  GAMES_INITIAL,
  GAMES_TOO_BIG,
  ICEBREAKER_GAMES_STORE_KEY,
  ICEBREAKER_GAME_LIMITS as L,
  LIST_FULL,
  NOTHING_NEW,
  TOO_FEW_BINGO_WORDS,
  escapeLocksOpened,
  icebreakerGamesFit,
  normalizeIcebreakerGames,
  planAddLines,
  planBingoWords,
  withBingoList,
  withEscapeResult,
  withoutBingoList,
  withoutEscapeResult,
  withoutLines,
  type AddLinesPlan,
  type IcebreakerGamesState,
} from "@/lib/icebreaker/games-state";
import { USER_STATE_BLOB_MAX_BYTES } from "@/lib/stores/workspace-types";
import { jsonBytes } from "@/lib/utils/json-bytes";

/**
 * The games store: every list cleaned and cut to its caps on read, an old or
 * junk blob read as empty, a line already in its list left out, and the
 * whole store at its caps, in 3-byte text, still well inside a tool store.
 */

/** A 3-byte character (any CJK one), the dearest a capped string can cost. */
const W = "語";
const wide = (n: number, salt = "") => `${salt}${W.repeat(n - salt.length)}`;
let n = 0;
const makeId = (kind: string) => `${kind}_${++n}`;
const ok = (p: ReturnType<typeof planAddLines>): AddLinesPlan => {
  if ("refused" in p) throw new Error(p.refused);
  return p;
};

describe("normalizeIcebreakerGames", () => {
  it("reads nothing, junk and an old blob as empty lists", () => {
    expect(ICEBREAKER_GAMES_STORE_KEY).toBe("agile-toolkit:icebreaker-games");
    for (const raw of [null, undefined, 3, "x", [], { lineups: "no" }]) {
      expect(normalizeIcebreakerGames(raw)).toEqual(GAMES_INITIAL);
    }
  });

  it("cleans each row, drops bad ids, repeats and same-ended line-ups", () => {
    const s = normalizeIcebreakerGames({
      lineups: [
        { id: "lu_1", a: " Early‮ bird ", b: "Night owl" },
        { id: "lu_2", a: "night OWL", b: "early bird" }, // the same line-up, other way round
        { id: "lu_3", a: "Tea", b: "tea" },
        { id: "bad id!", a: "Call", b: "Message" },
        { id: "lu_1", a: "Big picture", b: "Details" }, // repeated id
        { id: "example-lu", a: "x".repeat(40), b: "Long" },
      ],
      statements: [
        { id: "st_1", text: "Every  meeting needs an agenda." },
        { id: "st_2", text: "" },
      ],
      drawWords: [
        { id: "dw_1", text: "Cloud" },
        { id: "dw_2", text: "cloud" },
      ],
      bingoLists: [
        { id: "bl_1", name: "Too short", words: ["a", "b"] },
        { id: "bl_2", name: "Ok", words: "abcdefghij".split("") },
      ],
    });
    expect(s.lineups).toEqual([
      { id: "lu_1", a: "Early bird", b: "Night owl" },
      { id: "example-lu", a: "x".repeat(30), b: "Long" },
    ]);
    expect(s.statements).toEqual([{ id: "st_1", text: "Every meeting needs an agenda." }]);
    expect(s.drawWords.map((w) => w.text)).toEqual(["Cloud"]);
    expect(s.bingoLists.map((b) => b.id)).toEqual(["bl_2"]);
  });

  it("keeps escape results that add up, newest first, counts only", () => {
    const result = (id: string, at: string, over: object = {}) => ({
      id,
      chainId: "stuck-release",
      mode: "live",
      players: 5,
      seconds: 840,
      hints: 1,
      right: [3, 4, 2, 5],
      answered: [5, 5, 5, 5],
      at,
      ...over,
    });
    const s = normalizeIcebreakerGames({
      escapeResults: [
        result("er_1", "2026-11-01T10:00:00Z"),
        result("er_2", "2026-11-03T10:00:00Z"),
        result("er_3", "2026-11-02T10:00:00Z", { right: [6, 0, 0, 0] }), // more right than answered
        result("er_4", "2026-11-02T10:00:00Z", { players: 1 }),
        result("er_5", "2026-11-02T10:00:00Z", { mode: "phone" }),
      ],
    });
    expect(s.escapeResults.map((r) => r.id)).toEqual(["er_2", "er_1"]);
    const many = Array.from({ length: 30 }, (_, i) =>
      result(`er_${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toISOString())
    );
    expect(normalizeIcebreakerGames({ escapeResults: many }).escapeResults).toHaveLength(
      L.escapeResults
    );
  });

  it("fits a tool store at every cap in 3-byte text (about 80 KB)", () => {
    const full: IcebreakerGamesState = {
      lineups: Array.from({ length: L.lineups }, (_, i) => ({
        id: `lu_${String(i).padStart(8, "0")}`,
        a: wide(L.lineupEnd, `a${i}`),
        b: wide(L.lineupEnd, `b${i}`),
      })),
      statements: Array.from({ length: L.statements }, (_, i) => ({
        id: `st_${String(i).padStart(8, "0")}`,
        text: wide(L.statement, `s${i}`),
      })),
      bingoLists: Array.from({ length: L.bingoLists }, (_, i) => ({
        id: `bl_${String(i).padStart(8, "0")}`,
        name: wide(L.bingoName, `n${i}`),
        words: Array.from({ length: L.bingoWords }, (_, j) => wide(L.bingoWord, `w${i}-${j}`)),
      })),
      drawWords: Array.from({ length: L.drawWords }, (_, i) => ({
        id: `dw_${String(i).padStart(8, "0")}`,
        text: wide(L.drawWord, `d${i}`),
      })),
      escapeResults: Array.from({ length: L.escapeResults }, (_, i) => ({
        id: `er_${String(i).padStart(8, "0")}`,
        chainId: "stuck-release",
        mode: "live" as const,
        players: 8,
        seconds: 86_400,
        hints: 8,
        right: [999, 999, 999, 999],
        answered: [999, 999, 999, 999],
        at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
      })),
    };
    // The reader keeps it whole.
    const read = normalizeIcebreakerGames(full);
    expect(read.lineups).toHaveLength(L.lineups);
    expect(read.bingoLists.every((b) => b.words.length === L.bingoWords)).toBe(true);
    const bytes = jsonBytes(read);
    expect(bytes).toBeGreaterThan(60_000);
    expect(bytes).toBeLessThan(100_000);
    expect(bytes).toBeLessThan(USER_STATE_BLOB_MAX_BYTES);
    expect(icebreakerGamesFit(read)).toBe(true);
  });
});

describe("planAddLines", () => {
  it("adds line-ups, leaving out repeats, same ends, long ends and lines that aren't two ends", () => {
    const start = normalizeIcebreakerGames({ lineups: [{ id: "lu_0", a: "Tea", b: "Coffee" }] });
    const p = ok(
      planAddLines(
        start,
        "lineup",
        [
          { a: "Coffee", b: "tea" },
          { a: "Cats", b: "Dogs" },
          { a: "Cats", b: "Dogs" },
          { a: "Same", b: "same" },
          { a: "x".repeat(31), b: "y" },
          "just text",
        ],
        { makeId }
      )
    );
    expect(p.added).toBe(1);
    expect(p.next.lineups.map((x) => x.a)).toEqual(["Tea", "Cats"]);
    expect(p.skipped.map((s) => s.why)).toEqual([
      "already in the list",
      "already in the list",
      "same ends",
      "too long",
      "empty",
    ]);
    expect(p.ids).toEqual([p.next.lineups[1].id]);
  });

  it("adds statements and drawing words up to the list's cap, and refuses a full list", () => {
    const p = ok(planAddLines(GAMES_INITIAL, "statement", ["One.", "one.", "Two."], { makeId }));
    expect(p.next.statements.map((s) => s.text)).toEqual(["One.", "Two."]);
    const full = normalizeIcebreakerGames({
      drawWords: Array.from({ length: L.drawWords }, (_, i) => ({ id: `dw_${i}`, text: `w${i}` })),
    });
    expect(planAddLines(full, "draw", ["new"], { makeId })).toEqual({ refused: LIST_FULL });
    expect(planAddLines(p.next, "statement", ["two."], { makeId })).toEqual({
      refused: NOTHING_NEW,
    });
  });

  it("starts a named bingo list only with nine words, and adds to the only one without a name", () => {
    const nine = "abcdefghi".split("");
    expect(planAddLines(GAMES_INITIAL, "bingo", nine.slice(0, 5), { listName: "Sprint" })).toEqual({
      refused: TOO_FEW_BINGO_WORDS,
    });
    expect(planAddLines(GAMES_INITIAL, "bingo", nine)).toMatchObject({
      refused: "Give the new bingo list a name. Nothing was added.",
    });
    const made = ok(planAddLines(GAMES_INITIAL, "bingo", nine, { listName: "Sprint", makeId }));
    expect(made.next.bingoLists).toHaveLength(1);
    expect(made.bingoListId).toBe(made.next.bingoLists[0].id);
    const more = ok(planAddLines(made.next, "bingo", ["j", "A"]));
    expect(more.added).toBe(1);
    expect(more.next.bingoLists[0].words).toHaveLength(10);
    const named = ok(planAddLines(made.next, "bingo", ["k"], { listName: "SPRINT" }));
    expect(named.next.bingoLists).toHaveLength(1);
  });

  it("refuses an add that would pass the store's size", () => {
    // A store already at the size limit (the reader never makes one, but a
    // write's check runs on the plan, whatever the store held).
    const big: IcebreakerGamesState = {
      ...GAMES_INITIAL,
      statements: [{ id: "st_pad", text: W.repeat(Math.ceil(USER_STATE_BLOB_MAX_BYTES / 3)) }],
    };
    expect(planAddLines(big, "lineup", [{ a: "Cats", b: "Dogs" }], { makeId })).toEqual({
      refused: GAMES_TOO_BIG,
    });
  });

  it("removes lines by id", () => {
    const p = ok(planAddLines(GAMES_INITIAL, "statement", ["One.", "Two."], { makeId }));
    const next = withoutLines(p.next, "statement", [p.ids[0]]);
    expect(next.statements.map((s) => s.text)).toEqual(["Two."]);
  });
});

describe("the page's bingo list editor (P3.9 B2)", () => {
  const nine = "abcdefghi".split("");

  it("makes a new list of 9 to 40 words, a word once, and refuses a short, long or named-twice list", () => {
    const made = planBingoWords(GAMES_INITIAL, { name: "  Sprint  " }, [...nine, "A", ""], makeId);
    if ("refused" in made) throw new Error(made.refused);
    expect(made.next.bingoLists).toEqual([{ id: made.listId, name: "Sprint", words: nine }]);
    expect(made).toMatchObject({ added: 9, removed: 0 });

    expect(planBingoWords(made.next, { name: "SPRINT" }, nine)).toEqual({
      refused: "There's already a list called SPRINT.",
      field: "name",
    });
    expect(planBingoWords(GAMES_INITIAL, { name: " " }, nine)).toMatchObject({ field: "name" });
    expect(planBingoWords(GAMES_INITIAL, { name: "Short" }, nine.slice(0, 8))).toEqual({
      refused: "A bingo list needs at least 9 words.",
      field: "words",
    });
    const many = Array.from({ length: 41 }, (_, i) => `w${i}`);
    expect(planBingoWords(GAMES_INITIAL, { name: "Long" }, many)).toMatchObject({
      refused: "A bingo list holds at most 40 words.",
    });
    expect(
      planBingoWords(GAMES_INITIAL, { name: "Wide" }, [...nine, "x".repeat(33)])
    ).toMatchObject({
      field: "words",
      refused: expect.stringContaining("Keep each word to 32 characters"),
    });
    const ten = {
      ...GAMES_INITIAL,
      bingoLists: Array.from({ length: 10 }, (_, i) => ({
        id: `bl_${i}`,
        name: `L${i}`,
        words: nine,
      })),
    };
    expect(planBingoWords(ten, { name: "Eleven" }, nine)).toMatchObject({ field: "name" });
  });

  it("edits a list's words, counting what came and went, and puts a list back where it was", () => {
    const state = {
      ...GAMES_INITIAL,
      bingoLists: [
        { id: "bl_1", name: "One", words: nine },
        { id: "bl_2", name: "Two", words: nine },
      ],
    };
    const edit = planBingoWords(state, { id: "bl_1" }, [...nine.slice(2), "j", "k", "l"]);
    if ("refused" in edit) throw new Error(edit.refused);
    expect(edit).toMatchObject({ listId: "bl_1", added: 3, removed: 2 });
    expect(edit.next.bingoLists[0].words).toHaveLength(10);
    expect(planBingoWords(state, { id: "gone" }, nine)).toMatchObject({
      refused: "That list is gone.",
    });

    const without = withoutBingoList(state, "bl_1");
    expect(without.bingoLists.map((l) => l.id)).toEqual(["bl_2"]);
    expect(withBingoList(without, state.bingoLists[0], 0).bingoLists.map((l) => l.id)).toEqual([
      "bl_1",
      "bl_2",
    ]);
    // An edit's Undo replaces the list in its place.
    expect(withBingoList(edit.next, state.bingoLists[0], 0).bingoLists[0].words).toEqual(nine);
  });
});

describe("escape results (P3.9 B2)", () => {
  const result = {
    id: "er_1",
    chainId: "stuck-release",
    mode: "one-screen" as const,
    players: 4,
    seconds: 600,
    hints: 2,
    right: [1, 1, 0, 1],
    answered: [1, 1, 1, 1],
    at: "2026-12-01T10:10:00.000Z",
  };

  it("keeps a result, newest first, and takes it back", () => {
    const one = withEscapeResult(GAMES_INITIAL, result);
    expect(one.escapeResults).toEqual([result]);
    const two = withEscapeResult(one, { ...result, id: "er_2", at: "2026-12-01T11:00:00.000Z" });
    expect(two.escapeResults.map((r) => r.id)).toEqual(["er_2", "er_1"]);
    expect(withoutEscapeResult(two, "er_2").escapeResults.map((r) => r.id)).toEqual(["er_1"]);
    // A result that doesn't add up is never kept.
    expect(
      withEscapeResult(GAMES_INITIAL, { ...result, right: [2, 0, 0, 0] }).escapeResults
    ).toEqual([]);
  });

  it("counts a lock as opened when anyone had it right", () => {
    expect(escapeLocksOpened(result)).toBe(3);
    expect(escapeLocksOpened({ right: [0, 0, 0, 0] })).toBe(0);
  });
});
